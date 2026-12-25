/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPermissionSetting } from "@noldova/desktop.protocol";

@TestClass
export class WebViewPermissionSettingTests {
  @TestMethod
  public namesEveryValue(): void {
    Assert.areEqual("Ask,Allow,Block", Object.values(WebViewPermissionSetting).join(","));
  }
}
