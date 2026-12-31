/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AddonShimFixture } from "./addon-shim.fixture.js";

export class NotificationStatusShimFixture {
  private static readonly SHIM: string = `
#include <Block.h>
#include <node_api.h>
#include <objc/message.h>
#include <objc/runtime.h>
#include <pthread.h>
#include <stdint.h>
#define SHIM_READINGS 3
static void (^shim_held[SHIM_READINGS])(id);
static size_t shim_count;
static long shim_status;
static id shim_center;
static id shim_text;
static id read_center(id self, SEL name) {
  return shim_center;
}
static id read_bundle(id self, SEL name) {
  return shim_center;
}
static id read_identifier(id self, SEL name) {
  return shim_text;
}
static long read_status(id self, SEL name) {
  return pthread_main_np() == 0 ? shim_status : -1;
}
static void read_settings(id self, SEL name, void (^handler)(id)) {
  if (shim_count < SHIM_READINGS)
    shim_held[shim_count++] = Block_copy(handler);
}
static void *answer(void *index) {
  void (^handler)(id) = shim_held[(intptr_t)index];
  handler(shim_center);
  Block_release(handler);
  return NULL;
}
static void add_class_method(const char *type, const char *name, IMP method) {
  Class found = (Class)objc_getClass(type);
  if (found == Nil) {
    found = objc_allocateClassPair((Class)objc_getClass("NSObject"), type, 0);
    objc_registerClassPair(found);
  }
  class_replaceMethod(object_getClass((id)found), sel_registerName(name), method, "@@:");
}
static napi_value allow(napi_env env, napi_callback_info info) {
  shim_text = shim_center;
  return NULL;
}
static napi_value release(napi_env env, napi_callback_info info) {
  napi_value values[2];
  int32_t index = 0;
  int32_t status = 0;
  size_t count = 2;
  pthread_t thread;
  napi_get_cb_info(env, info, &count, values, NULL, NULL);
  napi_get_value_int32(env, values[0], &index);
  napi_get_value_int32(env, values[1], &status);
  shim_status = status;
  if (index < 0 || (size_t)index >= shim_count || pthread_create(&thread, NULL, answer, (void *)(intptr_t)index) != 0)
    napi_throw_error(env, NULL, "The stand-in holds no such reading.");
  else
    pthread_join(thread, NULL);
  return NULL;
}
NAPI_MODULE_INIT() {
  napi_value function;
  Class type = objc_allocateClassPair((Class)objc_getClass("NSObject"), "ShimNotifications", 0);
  class_addMethod(type, sel_registerName("bundleIdentifier"), (IMP)read_identifier, "@@:");
  class_addMethod(type, sel_registerName("authorizationStatus"), (IMP)read_status, "q@:");
  class_addMethod(type, sel_registerName("getNotificationSettingsWithCompletionHandler:"), (IMP)read_settings, "v@:@?");
  objc_registerClassPair(type);
  shim_center = class_createInstance(type, 0);
  add_class_method("NSBundle", "mainBundle", (IMP)read_bundle);
  add_class_method("UNUserNotificationCenter", "currentNotificationCenter", (IMP)read_center);
  napi_create_function(env, "allow", NAPI_AUTO_LENGTH, allow, NULL, &function);
  napi_set_named_property(env, exports, "allow", function);
  napi_create_function(env, "release", NAPI_AUTO_LENGTH, release, NULL, &function);
  napi_set_named_property(env, exports, "release", function);
  return exports;
}
`;
  private static readonly SCRIPT: string = `
const [, shimFile, addonFile] = process.argv;
const shim = require(shimFile);
const addon = require(addonFile);
const lines = [];
const refuse = value => {
  try {
    addon.readStatus(value);
  }
  catch (error) {
    lines.push(error.message);
  }
};
const drain = (count, rounds, next) => answers.length >= count || rounds === 0 ? next() : setImmediate(drain, count, rounds - 1, next);
refuse(() => lines.push("answered"));
shim.allow();
refuse(null);
const answers = [];
addon.readStatus(t => answers.push("first " + t));
addon.readStatus(t => answers.push("second " + t));
const finish = () => {
  addon.readStatus(t => console.log("late " + t));
  console.log([...lines, ...answers.sort()].join("\\n"));
};
setImmediate(() => {
  lines.push("held " + answers.length);
  shim.release(1, 2);
  shim.release(0, 1);
  drain(2, 100000, finish);
});
`;

  public static playAsync(addon: string): Promise<readonly string[]> {
    return AddonShimFixture.playAsync(NotificationStatusShimFixture.SHIM, NotificationStatusShimFixture.SCRIPT, addon);
  }
}
