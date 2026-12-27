/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

#include <node_api.h>
#if defined(__APPLE__)
#include <objc/message.h>
#include <objc/runtime.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>

#define SCROLL_WHEEL_MASK (1ULL << 22)
#define TOLD_PHASES (1UL << 0 | 1UL << 3 | 1UL << 4)
#define MOMENTUM_SHIFT 8

static napi_threadsafe_function listener_function = NULL;
static id monitor = NULL;

static napi_value fail(napi_env env) {
  bool is_pending = false;
  if (napi_is_exception_pending(env, &is_pending) == napi_ok && !is_pending)
    napi_throw_error(env, NULL, "The scroll phase addon could not use Node-API.");
  return NULL;
}

static unsigned long read_phase(id event, const char *name) {
  return ((unsigned long (*)(id, SEL))objc_msgSend)(event, sel_registerName(name)) & TOLD_PHASES;
}

static id pass_event(id event) {
  uintptr_t phases = read_phase(event, "phase") | read_phase(event, "momentumPhase") << MOMENTUM_SHIFT;
  if (phases != 0 && listener_function != NULL)
    napi_call_threadsafe_function(listener_function, (void *)phases, napi_tsfn_nonblocking);
  return event;
}

static void call_listener(napi_env env, napi_value listener, void *context, void *data) {
  napi_value receiver;
  napi_value phases;
  (void)context;
  if (env == NULL || listener == NULL)
    return;
  if (napi_get_undefined(env, &receiver) == napi_ok && napi_create_uint32(env, (uint32_t)(uintptr_t)data, &phases) == napi_ok)
    napi_call_function(env, receiver, listener, 1, &phases, NULL);
  else
    fail(env);
}

static void end_watch(void *data) {
  napi_threadsafe_function function = listener_function;
  (void)data;
  if (function == NULL)
    return;
  listener_function = NULL;
  if (monitor != NULL)
    ((void (*)(id, SEL, id))objc_msgSend)((id)objc_getClass("NSEvent"), sel_registerName("removeMonitor:"), monitor);
  monitor = NULL;
  napi_release_threadsafe_function(function, napi_tsfn_abort);
}

static napi_value watch_scrolls(napi_env env, napi_callback_info info) {
  napi_value listener;
  napi_value name;
  napi_valuetype type;
  size_t count = 1;
  Class events = objc_getClass("NSEvent");
  if (napi_get_cb_info(env, info, &count, &listener, NULL, NULL) != napi_ok || napi_typeof(env, listener, &type) != napi_ok)
    return fail(env);
  if (type != napi_function) {
    napi_throw_type_error(env, NULL, "The scroll phase addon needs a listener.");
    return NULL;
  }
  if (listener_function != NULL || events == NULL || pthread_main_np() == 0) {
    napi_throw_error(env, NULL, "The scroll phase addon hears one listener, on the main thread of a process with AppKit.");
    return NULL;
  }
  if (napi_create_string_utf8(env, "noldova.scrollPhase", NAPI_AUTO_LENGTH, &name) != napi_ok
      || napi_create_threadsafe_function(env, listener, NULL, name, 0, 1, NULL, NULL, NULL, call_listener, &listener_function) != napi_ok)
    return fail(env);
  monitor = ((id (*)(id, SEL, unsigned long long, id (^)(id)))objc_msgSend)((id)events,
    sel_registerName("addLocalMonitorForEventsMatchingMask:handler:"), SCROLL_WHEEL_MASK, ^id(id event) { return pass_event(event); });
  if (monitor == NULL || napi_unref_threadsafe_function(env, listener_function) != napi_ok
      || napi_add_env_cleanup_hook(env, end_watch, NULL) != napi_ok) {
    end_watch(NULL);
    return fail(env);
  }
  return NULL;
}

static napi_value close_watch(napi_env env, napi_callback_info info) {
  (void)info;
  napi_remove_env_cleanup_hook(env, end_watch, NULL);
  end_watch(NULL);
  return NULL;
}

static bool export_function(napi_env env, napi_value exports, const char *name, napi_callback callback) {
  napi_value function;
  return napi_create_function(env, name, NAPI_AUTO_LENGTH, callback, NULL, &function) == napi_ok
    && napi_set_named_property(env, exports, name, function) == napi_ok;
}
#endif

NAPI_MODULE_INIT() {
#if defined(__APPLE__)
  if (!export_function(env, exports, "watchScrolls", watch_scrolls) || !export_function(env, exports, "closeWatch", close_watch))
    return fail(env);
#else
  (void)env;
#endif
  return exports;
}
