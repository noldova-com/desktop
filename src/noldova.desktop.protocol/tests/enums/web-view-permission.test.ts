/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPermission } from "@noldova/desktop.protocol";

@TestClass
export class WebViewPermissionTests {
  @TestMethod
  public namesEveryValue(): void {
    Assert.areEqual("Camera,Microphone,ClipboardRead,Autoplay,ProtectedContent", Object.values(WebViewPermission).join(","));
  }
}
