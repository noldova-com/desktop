/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewVerdict } from "@noldova/desktop.protocol";

@TestClass
export class WebViewVerdictTests {
  @TestMethod
  public namesEveryMemberByItsName(): void {
    Assert.areEqual("Allow,Block", Object.values(WebViewVerdict).join(","));
  }
}
