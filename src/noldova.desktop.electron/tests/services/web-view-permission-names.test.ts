/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewPermissionNames } from "../../src/services/web-view-permission-names.js";

@TestClass
export class WebViewPermissionNamesTests {
  @TestMethod
  @TestData("media", "video", "Camera")
  @TestData("media", "audio", "Microphone")
  @TestData("media", "audio,video", "Camera,Microphone")
  @TestData("media", "unknown", "")
  @TestData("media", "video,unknown", "")
  @TestData("media", "", "")
  @TestData("clipboard-read", "", "ClipboardRead")
  @TestData("mediaKeySystem", "", "ProtectedContent")
  @TestData("geolocation", "", "")
  @TestData("notifications", "video", "")
  public readsWhatAPageAsksFor(permission: string, media: string, expected: string): void {
    Assert.areEqual(expected, WebViewPermissionNames.read(permission, media.split(",").filter(t => t.length > 0)).join(","));
  }
}
