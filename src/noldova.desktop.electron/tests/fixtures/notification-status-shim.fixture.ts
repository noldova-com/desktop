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
#include <node_api.h>
#include <objc/message.h>
#include <objc/runtime.h>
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
  return shim_status;
}
static void read_settings(id self, SEL name, void (^handler)(id)) {
  handler(shim_center);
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
  napi_value value;
  int32_t status;
  size_t count = 1;
  napi_get_cb_info(env, info, &count, &value, NULL, NULL);
  napi_get_value_int32(env, value, &status);
  shim_status = status;
  shim_text = shim_center;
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
const drain = (count, rounds, next) => lines.length >= count || rounds === 0 ? next() : setImmediate(drain, count, rounds - 1, next);
refuse(() => lines.push("answered"));
shim.allow(1);
refuse(null);
addon.readStatus(t => lines.push("status " + t));
shim.allow(2);
addon.readStatus(t => lines.push("status " + t));
drain(4, 100000, () => console.log(lines.join("\\n")));
`;

  public static playAsync(addon: string): Promise<readonly string[]> {
    return AddonShimFixture.playAsync(NotificationStatusShimFixture.SHIM, NotificationStatusShimFixture.SCRIPT, addon);
  }
}
