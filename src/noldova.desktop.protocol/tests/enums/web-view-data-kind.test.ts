/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDataKind } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDataKindTests {
  @TestMethod
  public namesEveryValue(): void {
    Assert.areEqual("SiteData,Permissions,SavedFiles", Object.values(WebViewDataKind).join(","));
  }
}
