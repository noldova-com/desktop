/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

#define WIN32_LEAN_AND_MEAN
#include <stdint.h>
#include <stdio.h>
#include <stddef.h>
#include <stdlib.h>
#include <winsock2.h>
#include <windows.h>
#include <iphlpapi.h>
#include <winternl.h>
#include <wincrypt.h>
#include <softpub.h>
#include <tlhelp32.h>
#include <wchar.h>
#include <node_api.h>

#pragma comment(lib, "crypt32.lib")
#pragma comment(lib, "wintrust.lib")
#pragma comment(lib, "iphlpapi.lib")

#define IMAGE_PATH_LENGTH 32768
#define MESSAGE_LENGTH 160
#define TERMINATED_EXIT_CODE 0xFFFFFFFF
#define JOB_LIST_CAPACITY 64
#define SUBJECT_FORMAT (CERT_X500_NAME_STR | CERT_NAME_STR_REVERSE_FLAG)
#define LOOPBACK_ADDRESS 0x0100007FUL
#define MACHINE_ENVIRONMENT_KEY L"SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment"
#define PERSON_ENVIRONMENT_KEY L"Environment"
#define REGISTRY_NAME_LENGTH 16384
#define REGISTRY_VALUE_SIZE 4096
#define PARAMETERS_ENVIRONMENT_OFFSET 0x80
#define PARAMETERS_ENVIRONMENT_SIZE_OFFSET 0x3F0
#define ENVIRONMENT_LIMIT (16 * 1024 * 1024)
#define PARAMETERS_FOLDER_OFFSET 0x38
#define PEB32_PARAMETERS_OFFSET 0x10
#define PARAMETERS32_FOLDER_OFFSET 0x24
#define FOLDER_LENGTH 4096
#define DRIVE_TARGET_LENGTH 32768
#define PROCESS_LIST_SIZE (1024 * 1024)
#define PROCESS_LIST_MARGIN (64 * 1024)
#define PROCESS_LIST_ATTEMPTS 8
#define CONSOLE_HOST_INFORMATION ((PROCESSINFOCLASS)49)
#define CONSOLE_HOST_FLAGS ((ULONG_PTR)3)
#define IMAGE_INFORMATION ((PROCESSINFOCLASS)37)
#define LIST_TOO_SMALL ((NTSTATUS)0xC0000004L)
#define COMMAND_LINE_INFORMATION ((PROCESSINFOCLASS)60)
#define COMMAND_LINE_SIZE (sizeof(UNICODE_STRING) + (32768 * sizeof(WCHAR)))

#if !defined(_WIN64)
#error "The Windows process addon reads another process's environment only in 64-bit builds."
#endif

typedef NTSTATUS (NTAPI *query_information_process)(HANDLE, PROCESSINFOCLASS, PVOID, ULONG, PULONG);
typedef NTSTATUS (NTAPI *query_system_information)(SYSTEM_INFORMATION_CLASS, PVOID, ULONG, PULONG);

typedef struct {
  ULONG next_offset;
  ULONG thread_count;
  LARGE_INTEGER private_size;
  ULONG fault_count;
  ULONG thread_peak;
  ULONGLONG cycles;
  LARGE_INTEGER created;
  LARGE_INTEGER user_time;
  LARGE_INTEGER kernel_time;
  UNICODE_STRING name;
  LONG priority;
  HANDLE process_id;
  HANDLE parent_id;
} listed_process;

typedef struct {
  PVOID entry;
  ULONG zero_bits;
  SIZE_T stack_reserve;
  SIZE_T stack_commit;
  ULONG subsystem;
  ULONG subsystem_version;
  ULONG system_version;
  USHORT characteristics;
  USHORT dll_characteristics;
  USHORT machine;
  BYTE contains_code;
  BYTE flags;
  ULONG loader_flags;
  ULONG file_size;
  ULONG checksum;
} image_information;

typedef struct {
  USHORT Length;
  USHORT MaximumLength;
  ULONG Buffer;
} unicode_string_32;

typedef struct {
  napi_async_work work;
  napi_deferred deferred;
  WCHAR *path;
  LONG status;
  WCHAR *message;
  WCHAR *subject;
} signature_check;

typedef struct {
  HKEY key;
  WCHAR *name;
  BYTE *value;
  DWORD capacity;
} registry_reading;

static napi_value fail(napi_env env) {
  bool is_pending = false;
  if (napi_is_exception_pending(env, &is_pending) == napi_ok && !is_pending)
    napi_throw_error(env, NULL, "A Node-API call in the Windows process addon failed.");
  return NULL;
}

static napi_value fail_windows(napi_env env, const char *function, DWORD error) {
  char message[MESSAGE_LENGTH];
  snprintf(message, sizeof(message), "%s failed with Windows error %lu.", function, (unsigned long)error);
  napi_throw_error(env, NULL, message);
  return NULL;
}

static bool read_arguments(napi_env env, napi_callback_info info, size_t count, napi_value *values) {
  size_t given = count;
  if (napi_get_cb_info(env, info, &given, values, NULL, NULL) != napi_ok) {
    fail(env);
    return false;
  }
  if (given < count) {
    napi_throw_type_error(env, NULL, "The Windows process addon was called with too few arguments.");
    return false;
  }
  return true;
}

static bool to_handle(napi_env env, napi_value value, HANDLE *handle) {
  uint64_t number = 0;
  bool is_lossless = false;
  if (napi_get_value_bigint_uint64(env, value, &number, &is_lossless) != napi_ok || !is_lossless || number == 0) {
    napi_throw_type_error(env, NULL, "The Windows process addon expects a handle from openProcess, openFileForReading or createJob.");
    return false;
  }
  *handle = (HANDLE)(uintptr_t)number;
  return true;
}

static bool read_handle(napi_env env, napi_callback_info info, HANDLE *handle) {
  napi_value value;
  return read_arguments(env, info, 1, &value) && to_handle(env, value, handle);
}

static bool read_number(napi_env env, napi_value value, uint32_t *number) {
  if (napi_get_value_uint32(env, value, number) != napi_ok) {
    napi_throw_type_error(env, NULL, "The Windows process addon expects a process id and access rights as numbers.");
    return false;
  }
  return true;
}

static napi_value to_boolean(napi_env env, bool value) {
  napi_value result;
  return napi_get_boolean(env, value, &result) == napi_ok ? result : fail(env);
}

static napi_value to_null(napi_env env) {
  napi_value result;
  return napi_get_null(env, &result) == napi_ok ? result : fail(env);
}

static napi_value append_process(napi_env env, napi_value list, uint32_t index, const PROCESSENTRY32W *entry) {
  napi_value pair;
  napi_value process_id;
  napi_value parent_id;
  if (napi_create_array_with_length(env, 2, &pair) != napi_ok
      || napi_create_uint32(env, entry->th32ProcessID, &process_id) != napi_ok
      || napi_create_uint32(env, entry->th32ParentProcessID, &parent_id) != napi_ok
      || napi_set_element(env, pair, 0, process_id) != napi_ok
      || napi_set_element(env, pair, 1, parent_id) != napi_ok
      || napi_set_element(env, list, index, pair) != napi_ok)
    return fail(env);
  return pair;
}

static napi_value list_processes(napi_env env, napi_callback_info info) {
  napi_value list;
  PROCESSENTRY32W entry;
  uint32_t index = 0;
  DWORD error;
  BOOL is_found;
  HANDLE snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  (void)info;
  if (snapshot == INVALID_HANDLE_VALUE)
    return fail_windows(env, "CreateToolhelp32Snapshot", GetLastError());
  if (napi_create_array(env, &list) != napi_ok) {
    CloseHandle(snapshot);
    return fail(env);
  }
  entry.dwSize = sizeof(entry);
  for (is_found = Process32FirstW(snapshot, &entry); is_found; is_found = Process32NextW(snapshot, &entry))
    if (append_process(env, list, index++, &entry) == NULL) {
      CloseHandle(snapshot);
      return NULL;
    }
  error = GetLastError();
  CloseHandle(snapshot);
  return error == ERROR_NO_MORE_FILES ? list : fail_windows(env, "Process32NextW", error);
}

static BYTE *read_process_list(void) {
  ULONG size = PROCESS_LIST_SIZE;
  int attempt;
  query_system_information query = (query_system_information)(void *)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQuerySystemInformation");
  for (attempt = 0; query != NULL && attempt < PROCESS_LIST_ATTEMPTS; attempt++) {
    ULONG needed = 0;
    NTSTATUS status;
    BYTE *list = (BYTE *)malloc(size);
    if (list == NULL)
      return NULL;
    status = query(SystemProcessInformation, list, size, &needed);
    if (status >= 0)
      return list;
    free(list);
    if (status != LIST_TOO_SMALL)
      return NULL;
    size = (needed > size ? needed : size) + PROCESS_LIST_MARGIN;
  }
  return NULL;
}

static bool append_process_time(napi_env env, napi_value list, uint32_t index, const listed_process *entry) {
  napi_value row;
  napi_value process_id;
  napi_value parent_id;
  napi_value created;
  return napi_create_array_with_length(env, 3, &row) == napi_ok
    && napi_create_uint32(env, (uint32_t)(uintptr_t)entry->process_id, &process_id) == napi_ok
    && napi_create_uint32(env, (uint32_t)(uintptr_t)entry->parent_id, &parent_id) == napi_ok
    && napi_create_bigint_uint64(env, (uint64_t)entry->created.QuadPart, &created) == napi_ok
    && napi_set_element(env, row, 0, process_id) == napi_ok
    && napi_set_element(env, row, 1, parent_id) == napi_ok
    && napi_set_element(env, row, 2, created) == napi_ok
    && napi_set_element(env, list, index, row) == napi_ok;
}

static napi_value list_process_times(napi_env env, napi_callback_info info) {
  napi_value result;
  uint32_t index = 0;
  const listed_process *entry;
  BYTE *list;
  (void)info;
  if (napi_create_array(env, &result) != napi_ok)
    return fail(env);
  list = read_process_list();
  if (list == NULL) {
    napi_throw_error(env, NULL, "The Windows process addon could not list the processes with their start times.");
    return NULL;
  }
  for (entry = (const listed_process *)list; ; entry = (const listed_process *)((const BYTE *)entry + entry->next_offset)) {
    if (!append_process_time(env, result, index++, entry)) {
      free(list);
      return fail(env);
    }
    if (entry->next_offset == 0)
      break;
  }
  free(list);
  return result;
}

static napi_value open_process(napi_env env, napi_callback_info info) {
  napi_value values[2];
  napi_value result;
  uint32_t process_id;
  uint32_t access;
  HANDLE handle;
  if (!read_arguments(env, info, 2, values) || !read_number(env, values[0], &process_id) || !read_number(env, values[1], &access))
    return NULL;
  handle = OpenProcess(access, FALSE, process_id);
  if (handle == NULL)
    return napi_create_uint32(env, GetLastError(), &result) == napi_ok ? result : fail(env);
  if (napi_create_bigint_uint64(env, (uint64_t)(uintptr_t)handle, &result) != napi_ok) {
    CloseHandle(handle);
    return fail(env);
  }
  return result;
}

static napi_value read_creation_time(napi_env env, napi_callback_info info) {
  HANDLE handle;
  FILETIME created;
  FILETIME exited;
  FILETIME kernel;
  FILETIME user;
  napi_value result;
  if (!read_handle(env, info, &handle))
    return NULL;
  if (!GetProcessTimes(handle, &created, &exited, &kernel, &user))
    return to_null(env);
  return napi_create_bigint_uint64(env, ((uint64_t)created.dwHighDateTime << 32) | created.dwLowDateTime, &result) == napi_ok ? result : fail(env);
}

static napi_value read_console_host(napi_env env, napi_callback_info info) {
  HANDLE handle;
  ULONG_PTR host = 0;
  napi_value result;
  query_information_process query = (query_information_process)(void *)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQueryInformationProcess");
  if (!read_handle(env, info, &handle))
    return NULL;
  if (query == NULL || query(handle, CONSOLE_HOST_INFORMATION, &host, sizeof(host), NULL) < 0 || (host & ~CONSOLE_HOST_FLAGS) == 0)
    return to_null(env);
  return napi_create_uint32(env, (uint32_t)(host & ~CONSOLE_HOST_FLAGS), &result) == napi_ok ? result : fail(env);
}

static napi_value read_subsystem(napi_env env, napi_callback_info info) {
  HANDLE handle;
  image_information image = { 0 };
  napi_value result;
  query_information_process query = (query_information_process)(void *)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQueryInformationProcess");
  if (!read_handle(env, info, &handle))
    return NULL;
  if (query == NULL || query(handle, IMAGE_INFORMATION, &image, sizeof(image), NULL) < 0)
    return to_null(env);
  return napi_create_uint32(env, image.subsystem, &result) == napi_ok ? result : fail(env);
}

static TOKEN_USER *read_token_user(HANDLE process) {
  HANDLE token;
  DWORD length = 0;
  TOKEN_USER *user = NULL;
  if (!OpenProcessToken(process, TOKEN_QUERY, &token))
    return NULL;
  if (!GetTokenInformation(token, TokenUser, NULL, 0, &length) && GetLastError() == ERROR_INSUFFICIENT_BUFFER) {
    user = (TOKEN_USER *)malloc(length);
    if (user != NULL && !GetTokenInformation(token, TokenUser, user, length, &length)) {
      free(user);
      user = NULL;
    }
  }
  CloseHandle(token);
  return user;
}

static napi_value is_same_user(napi_env env, napi_callback_info info) {
  HANDLE handle;
  TOKEN_USER *own;
  TOKEN_USER *peer;
  bool is_same;
  if (!read_handle(env, info, &handle))
    return NULL;
  own = read_token_user(GetCurrentProcess());
  if (own == NULL)
    return fail_windows(env, "GetTokenInformation", GetLastError());
  peer = read_token_user(handle);
  is_same = peer != NULL && EqualSid(own->User.Sid, peer->User.Sid);
  free(own);
  free(peer);
  return to_boolean(env, is_same);
}

static napi_value is_elevated(napi_env env, napi_callback_info info) {
  HANDLE token;
  TOKEN_ELEVATION_TYPE elevation;
  DWORD length = 0;
  DWORD error;
  BOOL is_read;
  (void)info;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token))
    return fail_windows(env, "OpenProcessToken", GetLastError());
  is_read = GetTokenInformation(token, TokenElevationType, &elevation, sizeof(elevation), &length);
  error = GetLastError();
  CloseHandle(token);
  if (!is_read)
    return fail_windows(env, "GetTokenInformation", error);
  return to_boolean(env, elevation == TokenElevationTypeFull);
}

static napi_value read_image_path(napi_env env, napi_callback_info info) {
  HANDLE handle;
  WCHAR *path;
  DWORD length = IMAGE_PATH_LENGTH;
  napi_value result = NULL;
  if (!read_handle(env, info, &handle))
    return NULL;
  path = malloc(IMAGE_PATH_LENGTH * sizeof(WCHAR));
  if (path == NULL) {
    napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for an executable's path.");
    return NULL;
  }
  if (!QueryFullProcessImageNameW(handle, 0, path, &length))
    result = to_null(env);
  else if (napi_create_string_utf16(env, (const char16_t *)path, length, &result) != napi_ok)
    result = fail(env);
  free(path);
  return result;
}

static napi_value read_command_line(napi_env env, napi_callback_info info) {
  HANDLE handle;
  UNICODE_STRING *line;
  napi_value result = NULL;
  query_information_process query = (query_information_process)(void *)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQueryInformationProcess");
  if (!read_handle(env, info, &handle))
    return NULL;
  line = malloc(COMMAND_LINE_SIZE);
  if (line == NULL) {
    napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for a command line.");
    return NULL;
  }
  if (query == NULL || query(handle, COMMAND_LINE_INFORMATION, line, (ULONG)COMMAND_LINE_SIZE, NULL) < 0 || line->Buffer == NULL)
    result = to_null(env);
  else if (napi_create_string_utf16(env, (const char16_t *)line->Buffer, line->Length / sizeof(WCHAR), &result) != napi_ok)
    result = fail(env);
  free(line);
  return result;
}

static bool append_variable(napi_env env, napi_value list, uint32_t index, const registry_reading *reading, DWORD name_length, DWORD size, bool is_expandable) {
  const WCHAR *text = (const WCHAR *)reading->value;
  size_t length = wcsnlen(text, size / sizeof(WCHAR));
  napi_value row;
  napi_value item;
  return napi_create_array_with_length(env, 3, &row) == napi_ok
    && napi_create_string_utf16(env, (const char16_t *)reading->name, name_length, &item) == napi_ok && napi_set_element(env, row, 0, item) == napi_ok
    && napi_create_string_utf16(env, (const char16_t *)text, length, &item) == napi_ok && napi_set_element(env, row, 1, item) == napi_ok
    && napi_get_boolean(env, is_expandable, &item) == napi_ok && napi_set_element(env, row, 2, item) == napi_ok
    && napi_set_element(env, list, index, row) == napi_ok;
}

static napi_value to_variables(napi_env env, registry_reading *reading) {
  napi_value list;
  BYTE *grown;
  uint32_t count = 0;
  DWORD index = 0;
  DWORD name_length;
  DWORD size;
  DWORD type;
  LSTATUS status;
  if (napi_create_array(env, &list) != napi_ok)
    return fail(env);
  for (;;) {
    name_length = REGISTRY_NAME_LENGTH;
    size = reading->capacity;
    status = RegEnumValueW(reading->key, index, reading->name, &name_length, NULL, &type, reading->value, &size);
    if (status == ERROR_NO_MORE_ITEMS)
      return list;
    if (status == ERROR_MORE_DATA) {
      size = size > reading->capacity ? size : reading->capacity * 2;
      grown = realloc(reading->value, size);
      if (grown == NULL) {
        napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for a variable's value.");
        return NULL;
      }
      reading->value = grown;
      reading->capacity = size;
      continue;
    }
    if (status != ERROR_SUCCESS)
      return fail_windows(env, "RegEnumValueW", (DWORD)status);
    if (name_length > 0 && (type == REG_SZ || type == REG_EXPAND_SZ) && !append_variable(env, list, count++, reading, name_length, size, type == REG_EXPAND_SZ))
      return fail(env);
    index++;
  }
}

static napi_value read_environment_key(napi_env env, napi_callback_info info) {
  registry_reading reading = { NULL, NULL, NULL, REGISTRY_VALUE_SIZE };
  napi_value argument;
  napi_value result = NULL;
  bool is_machine;
  LSTATUS status;
  if (!read_arguments(env, info, 1, &argument))
    return NULL;
  if (napi_get_value_bool(env, argument, &is_machine) != napi_ok) {
    napi_throw_type_error(env, NULL, "The Windows process addon expects a boolean that says whether to read the machine's variables.");
    return NULL;
  }
  status = RegOpenKeyExW(is_machine ? HKEY_LOCAL_MACHINE : HKEY_CURRENT_USER, is_machine ? MACHINE_ENVIRONMENT_KEY : PERSON_ENVIRONMENT_KEY, 0, KEY_QUERY_VALUE, &reading.key);
  if (status == ERROR_FILE_NOT_FOUND)
    return napi_create_array(env, &result) == napi_ok ? result : fail(env);
  if (status != ERROR_SUCCESS)
    return fail_windows(env, "RegOpenKeyExW", (DWORD)status);
  reading.name = malloc(REGISTRY_NAME_LENGTH * sizeof(WCHAR));
  reading.value = malloc(reading.capacity);
  if (reading.name == NULL || reading.value == NULL)
    napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for the saved variables.");
  else
    result = to_variables(env, &reading);
  free(reading.name);
  free(reading.value);
  RegCloseKey(reading.key);
  return result;
}

static uint32_t to_port(DWORD value) {
  return ((value & 0xFF) << 8) | ((value >> 8) & 0xFF);
}

static bool to_owner(napi_env env, const MIB_TCPROW_OWNER_MODULE *row, napi_value *result) {
  napi_value item;
  return napi_create_array_with_length(env, 2, result) == napi_ok
    && napi_create_uint32(env, row->dwOwningPid, &item) == napi_ok && napi_set_element(env, *result, 0, item) == napi_ok
    && napi_create_bigint_uint64(env, (uint64_t)row->liCreateTimestamp.QuadPart, &item) == napi_ok && napi_set_element(env, *result, 1, item) == napi_ok;
}

static napi_value find_tcp_owner(napi_env env, napi_callback_info info) {
  napi_value values[2];
  napi_value result = NULL;
  uint32_t local_port;
  uint32_t remote_port;
  MIB_TCPTABLE_OWNER_MODULE *table = NULL;
  MIB_TCPTABLE_OWNER_MODULE *grown;
  MIB_TCPROW_OWNER_MODULE *row;
  DWORD size = 0;
  DWORD status;
  DWORD index;
  if (!read_arguments(env, info, 2, values) || !read_number(env, values[0], &local_port) || !read_number(env, values[1], &remote_port))
    return NULL;
  while ((status = GetExtendedTcpTable(table, &size, FALSE, AF_INET, TCP_TABLE_OWNER_MODULE_CONNECTIONS, 0)) == ERROR_INSUFFICIENT_BUFFER) {
    grown = realloc(table, size);
    if (grown == NULL) {
      free(table);
      napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for the TCP table.");
      return NULL;
    }
    table = grown;
  }
  if (status != NO_ERROR) {
    free(table);
    return fail_windows(env, "GetExtendedTcpTable", status);
  }
  for (index = 0; table != NULL && index < table->dwNumEntries && result == NULL; index++) {
    row = &table->table[index];
    if (row->dwLocalAddr == LOOPBACK_ADDRESS && row->dwRemoteAddr == LOOPBACK_ADDRESS && to_port(row->dwLocalPort) == local_port && to_port(row->dwRemotePort) == remote_port
        && !to_owner(env, row, &result)) {
      free(table);
      return fail(env);
    }
  }
  free(table);
  return result == NULL ? to_null(env) : result;
}

static bool read_memory(HANDLE handle, const BYTE *address, void *buffer, SIZE_T size) {
  SIZE_T read = 0;
  return ReadProcessMemory(handle, address, buffer, size, &read) && read == size;
}

static napi_value to_environment(napi_env env, const WCHAR *block, SIZE_T length) {
  napi_value list;
  napi_value item;
  SIZE_T offset = 0;
  SIZE_T end;
  uint32_t index = 0;
  if (napi_create_array(env, &list) != napi_ok)
    return fail(env);
  while (offset < length && block[offset] != L'\0') {
    for (end = offset; end < length && block[end] != L'\0'; end++)
      ;
    if (napi_create_string_utf16(env, (const char16_t *)(block + offset), end - offset, &item) != napi_ok || napi_set_element(env, list, index++, item) != napi_ok)
      return fail(env);
    offset = end + 1;
  }
  return list;
}

static napi_value read_environment(napi_env env, napi_callback_info info) {
  HANDLE handle;
  PROCESS_BASIC_INFORMATION basic;
  BYTE *parameters;
  BYTE *environment;
  SIZE_T size;
  WCHAR *block;
  napi_value result;
  query_information_process query = (query_information_process)(void *)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQueryInformationProcess");
  if (!read_handle(env, info, &handle))
    return NULL;
  if (query == NULL || query(handle, ProcessBasicInformation, &basic, sizeof(basic), NULL) < 0 || basic.PebBaseAddress == NULL
      || !read_memory(handle, (const BYTE *)basic.PebBaseAddress + offsetof(PEB, ProcessParameters), &parameters, sizeof(parameters))
      || !read_memory(handle, parameters + PARAMETERS_ENVIRONMENT_OFFSET, &environment, sizeof(environment))
      || !read_memory(handle, parameters + PARAMETERS_ENVIRONMENT_SIZE_OFFSET, &size, sizeof(size))
      || size == 0 || size > ENVIRONMENT_LIMIT)
    return to_null(env);
  block = malloc(size);
  if (block == NULL) {
    napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for an environment.");
    return NULL;
  }
  result = read_memory(handle, environment, block, size) ? to_environment(env, block, size / sizeof(WCHAR)) : to_null(env);
  free(block);
  return result;
}

static const BYTE *find_current_folder(HANDLE handle, query_information_process query, bool *is_32_bit) {
  PROCESS_BASIC_INFORMATION basic;
  ULONG_PTR peb32 = 0;
  ULONG parameters32;
  BYTE *parameters;
  if (query(handle, ProcessWow64Information, &peb32, sizeof(peb32), NULL) < 0)
    return NULL;
  *is_32_bit = peb32 != 0;
  if (*is_32_bit)
    return read_memory(handle, (const BYTE *)peb32 + PEB32_PARAMETERS_OFFSET, &parameters32, sizeof(parameters32)) && parameters32 != 0
      ? (const BYTE *)(ULONG_PTR)parameters32 + PARAMETERS32_FOLDER_OFFSET : NULL;
  return query(handle, ProcessBasicInformation, &basic, sizeof(basic), NULL) >= 0 && basic.PebBaseAddress != NULL
      && read_memory(handle, (const BYTE *)basic.PebBaseAddress + offsetof(PEB, ProcessParameters), &parameters, sizeof(parameters)) && parameters != NULL
    ? parameters + PARAMETERS_FOLDER_OFFSET : NULL;
}

static bool read_folder_text(HANDLE handle, const BYTE *address, bool is_32_bit, USHORT *length, const BYTE **text) {
  UNICODE_STRING folder;
  unicode_string_32 folder32;
  if (is_32_bit) {
    if (!read_memory(handle, address, &folder32, sizeof(folder32)))
      return false;
    *length = folder32.Length;
    *text = (const BYTE *)(ULONG_PTR)folder32.Buffer;
    return true;
  }
  if (!read_memory(handle, address, &folder, sizeof(folder)))
    return false;
  *length = folder.Length;
  *text = (const BYTE *)folder.Buffer;
  return true;
}

static napi_value read_current_folder(napi_env env, napi_callback_info info) {
  HANDLE handle;
  const BYTE *address;
  const BYTE *text;
  const BYTE *text_after;
  USHORT length;
  USHORT length_after;
  bool is_32_bit = false;
  WCHAR folder[FOLDER_LENGTH];
  napi_value result;
  query_information_process query = (query_information_process)(void *)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtQueryInformationProcess");
  if (!read_handle(env, info, &handle))
    return NULL;
  if (query == NULL)
    return to_null(env);
  address = find_current_folder(handle, query, &is_32_bit);
  if (address == NULL || !read_folder_text(handle, address, is_32_bit, &length, &text)
      || length == 0 || length % sizeof(WCHAR) != 0 || length > sizeof(folder) || text == NULL
      || !read_memory(handle, text, folder, length)
      || !read_folder_text(handle, address, is_32_bit, &length_after, &text_after)
      || length_after != length || text_after != text)
    return to_null(env);
  return napi_create_string_utf16(env, (const char16_t *)folder, length / sizeof(WCHAR), &result) == napi_ok ? result : fail(env);
}

static napi_value terminate_process(napi_env env, napi_callback_info info) {
  HANDLE handle;
  if (!read_handle(env, info, &handle))
    return NULL;
  return to_boolean(env, TerminateProcess(handle, TERMINATED_EXIT_CODE) != 0);
}

static napi_value has_exited(napi_env env, napi_callback_info info) {
  HANDLE handle;
  if (!read_handle(env, info, &handle))
    return NULL;
  return to_boolean(env, WaitForSingleObject(handle, 0) == WAIT_OBJECT_0);
}

static napi_value read_exit_code(napi_env env, napi_callback_info info) {
  HANDLE handle;
  DWORD code;
  napi_value result;
  if (!read_handle(env, info, &handle))
    return NULL;
  if (!GetExitCodeProcess(handle, &code))
    return to_null(env);
  return napi_create_int32(env, (int32_t)code, &result) == napi_ok ? result : fail(env);
}

static napi_value create_job(napi_env env, napi_callback_info info) {
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits;
  napi_value value;
  napi_value result;
  bool holds_descendants = true;
  DWORD error;
  HANDLE job;
  if (!read_arguments(env, info, 1, &value))
    return NULL;
  if (napi_get_value_bool(env, value, &holds_descendants) != napi_ok) {
    napi_throw_type_error(env, NULL, "The Windows process addon expects whether a job holds what its processes start as a boolean.");
    return NULL;
  }
  job = CreateJobObjectW(NULL, NULL);
  if (job == NULL)
    return fail_windows(env, "CreateJobObjectW", GetLastError());
  ZeroMemory(&limits, sizeof(limits));
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE |
    (holds_descendants ? 0 : JOB_OBJECT_LIMIT_BREAKAWAY_OK | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK);
  if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) {
    error = GetLastError();
    CloseHandle(job);
    return fail_windows(env, "SetInformationJobObject", error);
  }
  if (napi_create_bigint_uint64(env, (uint64_t)(uintptr_t)job, &result) != napi_ok) {
    CloseHandle(job);
    return fail(env);
  }
  return result;
}

static napi_value assign_process_to_job(napi_env env, napi_callback_info info) {
  napi_value values[2];
  napi_value result;
  HANDLE job;
  HANDLE process;
  if (!read_arguments(env, info, 2, values) || !to_handle(env, values[0], &job) || !to_handle(env, values[1], &process))
    return NULL;
  return napi_create_uint32(env, AssignProcessToJobObject(job, process) ? 0 : GetLastError(), &result) == napi_ok ? result : fail(env);
}

static napi_value list_job_processes(napi_env env, napi_callback_info info) {
  JOBOBJECT_BASIC_PROCESS_ID_LIST *list = NULL;
  napi_value result;
  napi_value process_id;
  HANDLE job;
  DWORD capacity = JOB_LIST_CAPACITY;
  DWORD error;
  DWORD index;
  BOOL is_read;
  if (!read_handle(env, info, &job))
    return NULL;
  for (;;) {
    JOBOBJECT_BASIC_PROCESS_ID_LIST *grown = realloc(list, sizeof(*list) + capacity * sizeof(ULONG_PTR));
    if (grown == NULL) {
      free(list);
      napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for a job's processes.");
      return NULL;
    }
    list = grown;
    is_read = QueryInformationJobObject(job, JobObjectBasicProcessIdList, list, (DWORD)(sizeof(*list) + capacity * sizeof(ULONG_PTR)), NULL);
    if (is_read)
      break;
    error = GetLastError();
    if (error != ERROR_MORE_DATA) {
      free(list);
      return fail_windows(env, "QueryInformationJobObject", error);
    }
    capacity = list->NumberOfAssignedProcesses + JOB_LIST_CAPACITY;
  }
  if (napi_create_array_with_length(env, list->NumberOfProcessIdsInList, &result) != napi_ok) {
    free(list);
    return fail(env);
  }
  for (index = 0; index < list->NumberOfProcessIdsInList; index++)
    if (napi_create_uint32(env, (uint32_t)list->ProcessIdList[index], &process_id) != napi_ok || napi_set_element(env, result, index, process_id) != napi_ok) {
      free(list);
      return fail(env);
    }
  free(list);
  return result;
}

static WCHAR *read_path(napi_env env, napi_callback_info info) {
  napi_value value;
  size_t length = 0;
  WCHAR *path;
  if (!read_arguments(env, info, 1, &value))
    return NULL;
  if (napi_get_value_string_utf16(env, value, NULL, 0, &length) != napi_ok) {
    napi_throw_type_error(env, NULL, "The Windows process addon expects a file's path as a string.");
    return NULL;
  }
  path = malloc((length + 1) * sizeof(WCHAR));
  if (path == NULL) {
    napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for a file's path.");
    return NULL;
  }
  if (napi_get_value_string_utf16(env, value, (char16_t *)path, length + 1, &length) != napi_ok) {
    free(path);
    fail(env);
    return NULL;
  }
  if (wcslen(path) != length) {
    free(path);
    napi_throw_type_error(env, NULL, "The Windows process addon expects a file's path without a null character.");
    return NULL;
  }
  return path;
}

static napi_value read_drive_target(napi_env env, napi_callback_info info) {
  napi_value result;
  WCHAR *target;
  DWORD length;
  WCHAR *drive = read_path(env, info);
  if (drive == NULL)
    return NULL;
  target = malloc(DRIVE_TARGET_LENGTH * sizeof(WCHAR));
  if (target == NULL) {
    free(drive);
    napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for a drive's target.");
    return NULL;
  }
  length = QueryDosDeviceW(drive, target, DRIVE_TARGET_LENGTH);
  free(drive);
  if (length == 0)
    result = to_null(env);
  else if (napi_create_string_utf16(env, (const char16_t *)target, NAPI_AUTO_LENGTH, &result) != napi_ok)
    result = fail(env);
  free(target);
  return result;
}

static napi_value open_file_for_reading(napi_env env, napi_callback_info info) {
  napi_value result;
  HANDLE handle;
  DWORD error;
  WCHAR *path = read_path(env, info);
  if (path == NULL)
    return NULL;
  handle = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  error = GetLastError();
  free(path);
  if (handle == INVALID_HANDLE_VALUE)
    return napi_create_uint32(env, error, &result) == napi_ok ? result : fail(env);
  if (napi_create_bigint_uint64(env, (uint64_t)(uintptr_t)handle, &result) != napi_ok) {
    CloseHandle(handle);
    return fail(env);
  }
  return result;
}

static napi_value close_handle(napi_env env, napi_callback_info info) {
  HANDLE handle;
  if (read_handle(env, info, &handle))
    CloseHandle(handle);
  return NULL;
}

static WCHAR *read_signer(HANDLE state) {
  CRYPT_PROVIDER_DATA *provider;
  CRYPT_PROVIDER_SGNR *signer;
  CRYPT_PROVIDER_CERT *certificate;
  DWORD length;
  WCHAR *subject;
  if (state == NULL)
    return NULL;
  provider = WTHelperProvDataFromStateData(state);
  signer = provider == NULL ? NULL : WTHelperGetProvSignerFromChain(provider, 0, FALSE, 0);
  certificate = signer == NULL ? NULL : WTHelperGetProvCertFromChain(signer, 0);
  if (certificate == NULL || certificate->pCert == NULL)
    return NULL;
  length = CertNameToStrW(X509_ASN_ENCODING, &certificate->pCert->pCertInfo->Subject, SUBJECT_FORMAT, NULL, 0);
  subject = malloc(length * sizeof(WCHAR));
  if (subject != NULL)
    CertNameToStrW(X509_ASN_ENCODING, &certificate->pCert->pCertInfo->Subject, SUBJECT_FORMAT, subject, length);
  return subject;
}

static void verify_signature_execute(napi_env env, void *data) {
  signature_check *check = data;
  GUID action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
  WINTRUST_FILE_INFO file;
  WINTRUST_DATA trust;
  (void)env;
  ZeroMemory(&file, sizeof(file));
  ZeroMemory(&trust, sizeof(trust));
  file.cbStruct = sizeof(file);
  file.pcwszFilePath = check->path;
  trust.cbStruct = sizeof(trust);
  trust.dwUIChoice = WTD_UI_NONE;
  trust.fdwRevocationChecks = WTD_REVOKE_NONE;
  trust.dwProvFlags = WTD_REVOCATION_CHECK_NONE;
  trust.dwUnionChoice = WTD_CHOICE_FILE;
  trust.pFile = &file;
  trust.dwStateAction = WTD_STATEACTION_VERIFY;
  check->status = WinVerifyTrust((HWND)INVALID_HANDLE_VALUE, &action, &trust);
  check->subject = read_signer(trust.hWVTStateData);
  trust.dwStateAction = WTD_STATEACTION_CLOSE;
  WinVerifyTrust((HWND)INVALID_HANDLE_VALUE, &action, &trust);
  FormatMessageW(FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS, NULL, (DWORD)check->status, 0,
    (LPWSTR)&check->message, 0, NULL);
}

static napi_value to_signature(napi_env env, const signature_check *check) {
  napi_value signature;
  napi_value status;
  napi_value message;
  napi_value subject;
  if (napi_create_object(env, &signature) != napi_ok
      || napi_create_uint32(env, (uint32_t)check->status, &status) != napi_ok
      || napi_create_string_utf16(env, (const char16_t *)(check->message == NULL ? L"" : check->message), NAPI_AUTO_LENGTH, &message) != napi_ok
      || (check->subject == NULL ? napi_get_null(env, &subject)
        : napi_create_string_utf16(env, (const char16_t *)check->subject, NAPI_AUTO_LENGTH, &subject)) != napi_ok
      || napi_set_named_property(env, signature, "status", status) != napi_ok
      || napi_set_named_property(env, signature, "message", message) != napi_ok
      || napi_set_named_property(env, signature, "subject", subject) != napi_ok)
    return fail(env);
  return signature;
}

static void reject(napi_env env, napi_deferred deferred) {
  napi_value error = NULL;
  napi_value message;
  bool is_pending = false;
  if (napi_is_exception_pending(env, &is_pending) == napi_ok && is_pending)
    napi_get_and_clear_last_exception(env, &error);
  else if (napi_create_string_utf8(env, "The Windows process addon could not read a file's signature.", NAPI_AUTO_LENGTH, &message) == napi_ok)
    napi_create_error(env, NULL, message, &error);
  if (error != NULL)
    napi_reject_deferred(env, deferred, error);
}

static void free_check(signature_check *check) {
  free(check->path);
  free(check->subject);
  LocalFree(check->message);
  free(check);
}

static void verify_signature_complete(napi_env env, napi_status status, void *data) {
  signature_check *check = data;
  napi_value signature = status == napi_ok ? to_signature(env, check) : NULL;
  if (signature == NULL)
    reject(env, check->deferred);
  else
    napi_resolve_deferred(env, check->deferred, signature);
  napi_delete_async_work(env, check->work);
  free_check(check);
}

static napi_value verify_signature(napi_env env, napi_callback_info info) {
  napi_value name;
  napi_value promise;
  signature_check *check;
  WCHAR *path = read_path(env, info);
  if (path == NULL)
    return NULL;
  check = calloc(1, sizeof(*check));
  if (check == NULL) {
    free(path);
    napi_throw_error(env, NULL, "The Windows process addon could not allocate memory for a signature check.");
    return NULL;
  }
  check->path = path;
  if (napi_create_string_utf8(env, "verifySignatureAsync", NAPI_AUTO_LENGTH, &name) != napi_ok
      || napi_create_promise(env, &check->deferred, &promise) != napi_ok) {
    free_check(check);
    return fail(env);
  }
  if (napi_create_async_work(env, NULL, name, verify_signature_execute, verify_signature_complete, check, &check->work) != napi_ok) {
    reject(env, check->deferred);
    free_check(check);
  }
  else if (napi_queue_async_work(env, check->work) != napi_ok) {
    napi_delete_async_work(env, check->work);
    reject(env, check->deferred);
    free_check(check);
  }
  return promise;
}

NAPI_MODULE_INIT() {
  napi_property_descriptor functions[] = {
    { "listProcesses", NULL, list_processes, NULL, NULL, NULL, napi_enumerable, NULL },
    { "listProcessTimes", NULL, list_process_times, NULL, NULL, NULL, napi_enumerable, NULL },
    { "openProcess", NULL, open_process, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readCreationTime", NULL, read_creation_time, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readConsoleHost", NULL, read_console_host, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readSubsystem", NULL, read_subsystem, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readImagePath", NULL, read_image_path, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readCommandLine", NULL, read_command_line, NULL, NULL, NULL, napi_enumerable, NULL },
    { "isSameUser", NULL, is_same_user, NULL, NULL, NULL, napi_enumerable, NULL },
    { "isElevated", NULL, is_elevated, NULL, NULL, NULL, napi_enumerable, NULL },
    { "terminateProcess", NULL, terminate_process, NULL, NULL, NULL, napi_enumerable, NULL },
    { "hasExited", NULL, has_exited, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readExitCode", NULL, read_exit_code, NULL, NULL, NULL, napi_enumerable, NULL },
    { "openFileForReading", NULL, open_file_for_reading, NULL, NULL, NULL, napi_enumerable, NULL },
    { "closeHandle", NULL, close_handle, NULL, NULL, NULL, napi_enumerable, NULL },
    { "createJob", NULL, create_job, NULL, NULL, NULL, napi_enumerable, NULL },
    { "assignProcessToJob", NULL, assign_process_to_job, NULL, NULL, NULL, napi_enumerable, NULL },
    { "listJobProcesses", NULL, list_job_processes, NULL, NULL, NULL, napi_enumerable, NULL },
    { "verifySignatureAsync", NULL, verify_signature, NULL, NULL, NULL, napi_enumerable, NULL },
    { "findTcpOwner", NULL, find_tcp_owner, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readEnvironment", NULL, read_environment, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readCurrentFolder", NULL, read_current_folder, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readDriveTarget", NULL, read_drive_target, NULL, NULL, NULL, napi_enumerable, NULL },
    { "readEnvironmentKey", NULL, read_environment_key, NULL, NULL, NULL, napi_enumerable, NULL }
  };
  return napi_define_properties(env, exports, sizeof(functions) / sizeof(functions[0]), functions) == napi_ok ? exports : fail(env);
}
