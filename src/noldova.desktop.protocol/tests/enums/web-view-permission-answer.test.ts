/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPermissionAnswer } from "@noldova/desktop.protocol";

@TestClass
export class WebViewPermissionAnswerTests {
  @TestMethod
  public namesEveryValue(): void {
    Assert.areEqual("AllowOnce,Allow,Block,Dismiss", Object.values(WebViewPermissionAnswer).join(","));
  }
}
