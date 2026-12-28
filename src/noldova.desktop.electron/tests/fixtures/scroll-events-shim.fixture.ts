/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import "@noldova/context.core";
import { Assert } from "@noldova/context.testing";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

export class ScrollEventsShimFixture {
  private static readonly NODE_GYP_SEGMENTS: readonly string[] = ["..", "node_modules", "node-gyp", "bin", "node-gyp.js"];
  private static readonly PACKAGE_SEGMENTS: readonly string[] = ["src", "noldova.desktop.electron", "package.json"];
  private static readonly HEADERS_SEGMENTS: readonly string[] = ["_build", "node-gyp"];
  private static readonly LOCAL_HEADERS_SEGMENTS: readonly string[] = ["include", "node", "common.gypi"];
  private static readonly TARGET: string = "scroll_events";
  private static readonly SHIM: string = `
#include <node_api.h>
#include <Block.h>
#include <objc/message.h>
#include <objc/runtime.h>
#include <stdio.h>
static unsigned long shim_phase;
static unsigned long shim_momentum;
static unsigned long long shim_mask;
static id (^shim_handler)(id);
static id shim_monitor;
static int shim_added;
static int shim_removed;
static unsigned long read_phase(id self, SEL name) {
  return shim_phase;
}
static unsigned long read_momentum(id self, SEL name) {
  return shim_momentum;
}
static id add_monitor(id self, SEL name, unsigned long long mask, id (^handler)(id)) {
  shim_mask = mask;
  shim_handler = Block_copy(handler);
  shim_added += 1;
  shim_monitor = class_createInstance((Class)objc_getClass("NSObject"), 0);
  return shim_monitor;
}
static void remove_monitor(id self, SEL name, id monitor) {
  shim_removed += monitor == shim_monitor ? 1 : 100;
}
static napi_value send(napi_env env, napi_callback_info info) {
  napi_value values[2];
  napi_value result;
  uint32_t phases[2];
  size_t count = 2;
  id event = class_createInstance((Class)objc_getClass("NSEvent"), 0);
  napi_get_cb_info(env, info, &count, values, NULL, NULL);
  napi_get_value_uint32(env, values[0], &phases[0]);
  napi_get_value_uint32(env, values[1], &phases[1]);
  shim_phase = phases[0];
  shim_momentum = phases[1];
  napi_get_boolean(env, shim_handler(event) == event, &result);
  return result;
}
static napi_value describe(napi_env env, napi_callback_info info) {
  napi_value result;
  char text[100];
  snprintf(text, sizeof text, "mask %llu, added %d, removed %d", shim_mask, shim_added, shim_removed);
  napi_create_string_utf8(env, text, NAPI_AUTO_LENGTH, &result);
  return result;
}
NAPI_MODULE_INIT() {
  napi_value function;
  Class events = objc_allocateClassPair((Class)objc_getClass("NSObject"), "NSEvent", 0);
  class_addMethod(events, sel_registerName("phase"), (IMP)read_phase, "Q@:");
  class_addMethod(events, sel_registerName("momentumPhase"), (IMP)read_momentum, "Q@:");
  class_addMethod(object_getClass((id)events), sel_registerName("addLocalMonitorForEventsMatchingMask:handler:"), (IMP)add_monitor, "@@:Q@?");
  class_addMethod(object_getClass((id)events), sel_registerName("removeMonitor:"), (IMP)remove_monitor, "v@:@");
  objc_registerClassPair(events);
  napi_create_function(env, "send", NAPI_AUTO_LENGTH, send, NULL, &function);
  napi_set_named_property(env, exports, "send", function);
  napi_create_function(env, "describe", NAPI_AUTO_LENGTH, describe, NULL, &function);
  napi_set_named_property(env, exports, "describe", function);
  return exports;
}
`;
  private static readonly SCRIPT: string = `
const [, shimFile, addonFile] = process.argv;
const shim = require(shimFile);
const addon = require(addonFile);
const lines = [];
let heard = [];
const drain = (count, rounds, next) => heard.length >= count || rounds === 0 ? next() : setImmediate(drain, count, rounds - 1, next);
const send = phases => phases.map(t => shim.send(...t)).every(Boolean);
const all = [[0, 0], [1, 0], [2, 0], [4, 0], [8, 0], [16, 0], [32, 0], [0, 1], [0, 4], [0, 8], [0, 16]];
addon.watchScrolls(t => heard.push(t));
lines.push(shim.describe(), "passed on " + send(all));
drain(6, 100000, () => {
  lines.push("heard " + heard.join(" "));
  heard = [];
  addon.closeWatch();
  addon.closeWatch();
  lines.push(shim.describe(), "passed on " + send(all));
  drain(1, 1000, () => {
    lines.push("heard " + heard.join(" "));
    console.log(lines.join("\\n"));
  });
});
`;

  public static async playAsync(addon: string): Promise<readonly string[]> {
    const npm = process.env["npm_execpath"];
    if (Object.isUndefined(npm) || npm.length === 0)
      Assert.fail("npm_execpath is not set; run the tests through npm test.");
    await using folder = await TemporaryFolderFixture.createAsync();
    await writeFile(path.join(folder.path, "scroll-events.c"), ScrollEventsShimFixture.SHIM);
    await writeFile(path.join(folder.path, "binding.gyp"), JSON.stringify({
      targets: [{ target_name: ScrollEventsShimFixture.TARGET, sources: ["scroll-events.c"], defines: ["NAPI_VERSION=8"] }]
    }));
    const runAsync = promisify(execFile);
    await runAsync(process.execPath, [
      path.join(path.dirname(String(npm)), ...ScrollEventsShimFixture.NODE_GYP_SEGMENTS), "rebuild", "--loglevel=error", "--enable-lto=false", "--enable-thin-lto=false",
      ...ScrollEventsShimFixture.locateHeaders()
    ], { cwd: folder.path });
    const shim = path.join(folder.path, "build", "Release", `${ScrollEventsShimFixture.TARGET}.node`);
    const { stdout } = await runAsync(process.execPath, ["-e", ScrollEventsShimFixture.SCRIPT, shim, addon]);
    return stdout.trim().split("\n");
  }

  private static locateHeaders(): readonly string[] {
    const node = path.dirname(path.dirname(process.execPath));
    return existsSync(path.join(node, ...ScrollEventsShimFixture.LOCAL_HEADERS_SEGMENTS))
      ? ["--nodedir", node]
      : ["--devdir", path.join(ScrollEventsShimFixture.findRoot(), ...ScrollEventsShimFixture.HEADERS_SEGMENTS)];
  }

  private static findRoot(): string {
    let folder = path.dirname(fileURLToPath(import.meta.url));
    while (!existsSync(path.join(folder, ...ScrollEventsShimFixture.PACKAGE_SEGMENTS))) {
      const parent = path.dirname(folder);
      if (parent === folder)
        Assert.fail("The repository was not found above the tests.");
      folder = parent;
    }
    return folder;
  }
}
