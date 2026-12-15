/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewReferrer } from "@noldova/desktop.protocol";

@TestClass
export class WebViewReferrerTests {
  @TestMethod
  public namesEveryMemberByItsName(): void {
    Assert.areEqual("Default,OriginAcrossOrigins", Object.values(WebViewReferrer).join(","));
  }
}
