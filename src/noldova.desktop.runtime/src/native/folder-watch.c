/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

#include <node_api.h>
#if defined(__APPLE__)
#include <CoreServices/CoreServices.h>
#include <dispatch/dispatch.h>
#include <dlfcn.h>
#include <errno.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define EVENT_DELAY_SECONDS 0.05
#define WATCH_ARGUMENTS 3
#define EVENT_ARGUMENTS 2
#define MESSAGE_LENGTH 256
#define LOST_EVENTS (kFSEventStreamEventFlagMustScanSubDirs | kFSEventStreamEventFlagUserDropped | kFSEventStreamEventFlagKernelDropped)
#define SYSTEM_EVENTS (kFSEventStreamEventFlagEventIdsWrapped | kFSEventStreamEventFlagHistoryDone | kFSEventStreamEventFlagRootChanged \
  | kFSEventStreamEventFlagMount | kFSEventStreamEventFlagUnmount)

__asm__(".linker_option \"-framework\", \"CoreServices\"");

typedef enum { EVENT_STARTED = 0, EVENT_FAILED = 1, EVENT_CHANGED = 2 } event_kind;

typedef struct {
  event_kind kind;
  bool has_lost;
  size_t count;
  char names[];
} watch_event;

typedef struct folder_watch {
  pthread_mutex_t lock;
  napi_threadsafe_function function;
  int references;
  dispatch_queue_t queue;
  FSEventStreamRef stream;
  bool is_started;
  bool is_recursive;
  char *folder;
  size_t folder_length;
  struct folder_watch *next_closed;
} folder_watch;

static watch_event started_event = { EVENT_STARTED, false, 0 };
static watch_event failed_event = { EVENT_FAILED, false, 0 };
static watch_event lost_event = { EVENT_CHANGED, true, 0 };
static pthread_mutex_t closed_lock = PTHREAD_MUTEX_INITIALIZER;
static folder_watch *first_closed = NULL;
static folder_watch *last_closed = NULL;
static bool is_stopping = false;

static napi_value fail(napi_env env) {
  bool is_pending = false;
  if (napi_is_exception_pending(env, &is_pending) == napi_ok && !is_pending)
    napi_throw_error(env, NULL, "The folder watch addon could not use Node-API.");
  return NULL;
}

static const char *name_error(int code) {
  switch (code) {
    case EACCES: return "EACCES";
    case EIO: return "EIO";
    case ELOOP: return "ELOOP";
    case ENAMETOOLONG: return "ENAMETOOLONG";
    case ENOENT: return "ENOENT";
    case ENOTDIR: return "ENOTDIR";
    case EPERM: return "EPERM";
    case ETIMEDOUT: return "ETIMEDOUT";
    default: return "UNKNOWN";
  }
}

static napi_value fail_system(napi_env env, const char *call, int code) {
  char message[MESSAGE_LENGTH];
  snprintf(message, sizeof(message), "%s: %s", call, strerror(code));
  napi_throw_error(env, name_error(code), message);
  return NULL;
}

static void free_event(watch_event *event) {
  if (event != &started_event && event != &failed_event && event != &lost_event)
    free(event);
}

static void release_watch(folder_watch *watch) {
  int references;
  pthread_mutex_lock(&watch->lock);
  references = --watch->references;
  pthread_mutex_unlock(&watch->lock);
  if (references > 0)
    return;
  if (watch->queue != NULL)
    dispatch_release(watch->queue);
  pthread_mutex_destroy(&watch->lock);
  free(watch->folder);
  free(watch);
}

static void send_event(folder_watch *watch, watch_event *event) {
  napi_status status = napi_closing;
  pthread_mutex_lock(&watch->lock);
  if (watch->function != NULL)
    status = napi_call_threadsafe_function(watch->function, event, napi_tsfn_nonblocking);
  pthread_mutex_unlock(&watch->lock);
  if (status != napi_ok)
    free_event(event);
}

static bool is_open(folder_watch *watch) {
  bool result;
  pthread_mutex_lock(&watch->lock);
  result = watch->function != NULL;
  pthread_mutex_unlock(&watch->lock);
  return result;
}

static const char *find_name(const folder_watch *watch, const char *path) {
  const char *name;
  if (strncmp(path, watch->folder, watch->folder_length) != 0)
    return NULL;
  name = path + watch->folder_length;
  if (*name == '\0' || strcmp(name, "/") == 0) {
    name = strrchr(watch->folder, '/');
    return name == NULL ? NULL : name + 1;
  }
  if (*name != '/')
    return NULL;
  name++;
  return watch->is_recursive || strchr(name, '/') == NULL ? name : NULL;
}

static void receive_events(ConstFSEventStreamRef stream, void *info, size_t count, void *paths, const FSEventStreamEventFlags *flags, const FSEventStreamEventId *ids) {
  folder_watch *watch = info;
  char **files = paths;
  watch_event *event;
  char *end;
  size_t length = 0;
  (void)stream;
  (void)ids;
  if (!is_open(watch))
    return;
  for (size_t i = 0; i < count; i++)
    length += strlen(files[i]) + watch->folder_length + 1;
  event = malloc(sizeof(watch_event) + length);
  if (event == NULL) {
    send_event(watch, &lost_event);
    return;
  }
  event->kind = EVENT_CHANGED;
  event->has_lost = false;
  event->count = 0;
  end = event->names;
  for (size_t i = 0; i < count; i++) {
    const char *name;
    size_t size;
    if ((flags[i] & LOST_EVENTS) != 0) {
      event->has_lost = true;
      continue;
    }
    if ((flags[i] & SYSTEM_EVENTS) != 0 || (name = find_name(watch, files[i])) == NULL)
      continue;
    size = strlen(name) + 1;
    memcpy(end, name, size);
    end += size;
    event->count++;
  }
  if (event->count > 0 || event->has_lost)
    send_event(watch, event);
  else
    free(event);
}

static bool create_stream(folder_watch *watch) {
  FSEventStreamContext context = { 0, watch, NULL, NULL, NULL };
  CFArrayRef folders;
  CFStringRef folder = CFStringCreateWithFileSystemRepresentation(NULL, watch->folder);
  if (folder == NULL)
    return false;
  folders = CFArrayCreate(NULL, (const void **)&folder, 1, &kCFTypeArrayCallBacks);
  CFRelease(folder);
  if (folders == NULL)
    return false;
  watch->stream = FSEventStreamCreate(NULL, receive_events, &context, folders, kFSEventStreamEventIdSinceNow, EVENT_DELAY_SECONDS,
    kFSEventStreamCreateFlagNoDefer | kFSEventStreamCreateFlagFileEvents);
  CFRelease(folders);
  return watch->stream != NULL;
}

static void start_stream(void *data) {
  folder_watch *watch = data;
  if (!is_open(watch))
    return;
  if (create_stream(watch)) {
    FSEventStreamSetDispatchQueue(watch->stream, watch->queue);
    watch->is_started = FSEventStreamStart(watch->stream);
  }
  send_event(watch, watch->is_started ? &started_event : &failed_event);
}

static void stop_stream(void *data) {
  folder_watch *watch = data;
  folder_watch *next;
  if (watch->stream != NULL) {
    if (watch->is_started)
      FSEventStreamStop(watch->stream);
    FSEventStreamInvalidate(watch->stream);
    FSEventStreamRelease(watch->stream);
    watch->stream = NULL;
  }
  pthread_mutex_lock(&closed_lock);
  next = first_closed;
  if (next == NULL)
    is_stopping = false;
  else {
    first_closed = next->next_closed;
    if (first_closed == NULL)
      last_closed = NULL;
  }
  pthread_mutex_unlock(&closed_lock);
  if (next != NULL)
    dispatch_async_f(next->queue, next, stop_stream);
  release_watch(watch);
}

static void stop_in_turn(folder_watch *watch) {
  bool is_first;
  pthread_mutex_lock(&closed_lock);
  is_first = !is_stopping;
  is_stopping = true;
  if (!is_first) {
    watch->next_closed = NULL;
    if (last_closed == NULL)
      first_closed = watch;
    else
      last_closed->next_closed = watch;
    last_closed = watch;
  }
  pthread_mutex_unlock(&closed_lock);
  if (is_first)
    dispatch_async_f(watch->queue, watch, stop_stream);
}

static napi_threadsafe_function detach(folder_watch *watch) {
  napi_threadsafe_function function;
  pthread_mutex_lock(&watch->lock);
  function = watch->function;
  watch->function = NULL;
  pthread_mutex_unlock(&watch->lock);
  return function;
}

static void end_environment(void *data) {
  folder_watch *watch = data;
  if (detach(watch) != NULL)
    stop_in_turn(watch);
}

static void finalize_watch(napi_env env, void *data, void *hint) {
  (void)env;
  (void)hint;
  release_watch(data);
}

static void call_listener(napi_env env, napi_value listener, void *context, void *data) {
  watch_event *event = data;
  napi_value arguments[EVENT_ARGUMENTS];
  napi_value receiver;
  napi_value value;
  const char *name = event->names;
  uint32_t index = 0;
  bool is_built;
  (void)context;
  if (env == NULL || listener == NULL) {
    free_event(event);
    return;
  }
  is_built = napi_create_uint32(env, event->kind, &arguments[0]) == napi_ok && napi_create_array(env, &arguments[1]) == napi_ok
    && napi_get_undefined(env, &receiver) == napi_ok;
  for (; is_built && index < event->count; index++) {
    is_built = napi_create_string_utf8(env, name, NAPI_AUTO_LENGTH, &value) == napi_ok && napi_set_element(env, arguments[1], index, value) == napi_ok;
    name += strlen(name) + 1;
  }
  if (is_built && event->has_lost)
    is_built = napi_get_null(env, &value) == napi_ok && napi_set_element(env, arguments[1], index, value) == napi_ok;
  free_event(event);
  if (is_built)
    napi_call_function(env, receiver, listener, EVENT_ARGUMENTS, arguments, NULL);
  else
    fail(env);
}

static char *read_folder(napi_env env, napi_value value) {
  size_t length;
  char *folder;
  char *real;
  int code;
  if (napi_get_value_string_utf8(env, value, NULL, 0, &length) != napi_ok) {
    napi_throw_type_error(env, NULL, "The folder watch addon needs the folder as a string.");
    return NULL;
  }
  folder = malloc(length + 1);
  if (folder == NULL) {
    fail_system(env, "malloc", ENOMEM);
    return NULL;
  }
  if (napi_get_value_string_utf8(env, value, folder, length + 1, &length) != napi_ok) {
    free(folder);
    fail(env);
    return NULL;
  }
  real = realpath(folder, NULL);
  code = errno;
  free(folder);
  if (real == NULL)
    fail_system(env, "realpath", code);
  return real;
}

static folder_watch *create_watch(napi_env env, char *folder, bool is_recursive) {
  folder_watch *watch = calloc(1, sizeof(folder_watch));
  if (watch == NULL) {
    free(folder);
    fail_system(env, "calloc", ENOMEM);
    return NULL;
  }
  pthread_mutex_init(&watch->lock, NULL);
  watch->references = 1;
  watch->folder = folder;
  watch->folder_length = strcmp(folder, "/") == 0 ? 0 : strlen(folder);
  watch->is_recursive = is_recursive;
  watch->queue = dispatch_queue_create("com.noldova.desktop.folder-watch", DISPATCH_QUEUE_SERIAL);
  if (watch->queue != NULL)
    return watch;
  release_watch(watch);
  fail_system(env, "dispatch_queue_create", ENOMEM);
  return NULL;
}

static napi_value watch_folder(napi_env env, napi_callback_info info) {
  napi_value arguments[WATCH_ARGUMENTS];
  napi_value name;
  napi_value result;
  napi_valuetype type;
  napi_threadsafe_function function;
  size_t count = WATCH_ARGUMENTS;
  bool is_recursive;
  char *folder;
  folder_watch *watch;
  if (napi_get_cb_info(env, info, &count, arguments, NULL, NULL) != napi_ok)
    return fail(env);
  if (count < WATCH_ARGUMENTS || napi_get_value_bool(env, arguments[1], &is_recursive) != napi_ok
      || napi_typeof(env, arguments[2], &type) != napi_ok || type != napi_function) {
    napi_throw_type_error(env, NULL, "The folder watch addon needs a folder, whether to watch what is below it, and a listener.");
    return NULL;
  }
  folder = read_folder(env, arguments[0]);
  if (folder == NULL)
    return NULL;
  watch = create_watch(env, folder, is_recursive);
  if (watch == NULL)
    return NULL;
  if (napi_create_external(env, watch, finalize_watch, NULL, &result) != napi_ok) {
    release_watch(watch);
    return fail(env);
  }
  if (napi_create_string_utf8(env, "noldova.folderWatch", NAPI_AUTO_LENGTH, &name) != napi_ok
      || napi_create_threadsafe_function(env, arguments[2], NULL, name, 0, 1, NULL, NULL, NULL, call_listener, &function) != napi_ok)
    return fail(env);
  if (napi_unref_threadsafe_function(env, function) != napi_ok || napi_add_env_cleanup_hook(env, end_environment, watch) != napi_ok) {
    napi_release_threadsafe_function(function, napi_tsfn_abort);
    return fail(env);
  }
  watch->references++;
  watch->function = function;
  dispatch_async_f(watch->queue, watch, start_stream);
  return result;
}

static napi_value close_watch(napi_env env, napi_callback_info info) {
  napi_value argument;
  napi_threadsafe_function function;
  size_t count = 1;
  void *data;
  folder_watch *watch;
  if (napi_get_cb_info(env, info, &count, &argument, NULL, NULL) != napi_ok)
    return fail(env);
  if (count < 1 || napi_get_value_external(env, argument, &data) != napi_ok) {
    napi_throw_type_error(env, NULL, "The folder watch addon needs the watch to close.");
    return NULL;
  }
  watch = data;
  function = detach(watch);
  if (function == NULL)
    return NULL;
  napi_remove_env_cleanup_hook(env, end_environment, watch);
  napi_release_threadsafe_function(function, napi_tsfn_abort);
  stop_in_turn(watch);
  return NULL;
}

static bool export_function(napi_env env, napi_value exports, const char *name, napi_callback callback) {
  napi_value function;
  return napi_create_function(env, name, NAPI_AUTO_LENGTH, callback, NULL, &function) == napi_ok
    && napi_set_named_property(env, exports, name, function) == napi_ok;
}

static bool keep_loaded(void) {
  Dl_info info;
  return dladdr((const void *)&started_event, &info) != 0 && dlopen(info.dli_fname, RTLD_NOW | RTLD_NOLOAD | RTLD_NODELETE) != NULL;
}
#endif

NAPI_MODULE_INIT() {
#if defined(__APPLE__)
  if (!keep_loaded()) {
    napi_throw_error(env, NULL, "The folder watch addon could not stay loaded.");
    return NULL;
  }
  if (!export_function(env, exports, "watchFolder", watch_folder) || !export_function(env, exports, "closeWatch", close_watch))
    return fail(env);
#else
  (void)env;
#endif
  return exports;
}
