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
#include <stdbool.h>
#include <stdint.h>

static napi_value fail(napi_env env) {
  bool is_pending = false;
  if (napi_is_exception_pending(env, &is_pending) == napi_ok && !is_pending)
    napi_throw_error(env, NULL, "The notification status addon could not use Node-API.");
  return NULL;
}

static id ask(id receiver, const char *name) {
  return receiver == NULL ? NULL : ((id (*)(id, SEL))objc_msgSend)(receiver, sel_registerName(name));
}

static void call_listener(napi_env env, napi_value listener, void *context, void *data) {
  napi_value receiver;
  napi_value status;
  (void)context;
  if (env == NULL || listener == NULL)
    return;
  if (napi_get_undefined(env, &receiver) == napi_ok && napi_create_int32(env, (int32_t)(intptr_t)data, &status) == napi_ok)
    napi_call_function(env, receiver, listener, 1, &status, NULL);
  else
    fail(env);
}

static napi_value read_status(napi_env env, napi_callback_info info) {
  napi_value listener;
  napi_value name;
  napi_valuetype type;
  napi_threadsafe_function function = NULL;
  size_t count = 1;
  id centers = (id)objc_getClass("UNUserNotificationCenter");
  if (napi_get_cb_info(env, info, &count, &listener, NULL, NULL) != napi_ok || napi_typeof(env, listener, &type) != napi_ok)
    return fail(env);
  if (type != napi_function) {
    napi_throw_type_error(env, NULL, "The notification status addon needs a listener.");
    return NULL;
  }
  if (centers == NULL || ask(ask((id)objc_getClass("NSBundle"), "mainBundle"), "bundleIdentifier") == NULL) {
    napi_throw_error(env, NULL, "The notification status addon needs an app that can notify.");
    return NULL;
  }
  if (napi_create_string_utf8(env, "noldova.notificationStatus", NAPI_AUTO_LENGTH, &name) != napi_ok
      || napi_create_threadsafe_function(env, listener, NULL, name, 0, 1, NULL, NULL, NULL, call_listener, &function) != napi_ok)
    return fail(env);
  napi_unref_threadsafe_function(env, function);
  ((void (*)(id, SEL, void (^)(id)))objc_msgSend)(ask(centers, "currentNotificationCenter"),
    sel_registerName("getNotificationSettingsWithCompletionHandler:"), ^void(id settings) {
      intptr_t status = ((intptr_t (*)(id, SEL))objc_msgSend)(settings, sel_registerName("authorizationStatus"));
      if (napi_call_threadsafe_function(function, (void *)status, napi_tsfn_nonblocking) != napi_closing)
        napi_release_threadsafe_function(function, napi_tsfn_release);
    });
  return NULL;
}
#endif

NAPI_MODULE_INIT() {
#if defined(__APPLE__)
  napi_value function;
  if (napi_create_function(env, "readStatus", NAPI_AUTO_LENGTH, read_status, NULL, &function) != napi_ok
      || napi_set_named_property(env, exports, "readStatus", function) != napi_ok)
    return fail(env);
#else
  (void)env;
#endif
  return exports;
}
