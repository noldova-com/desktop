/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloads } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDownloadsTests {
  @TestMethod
  public namesEveryValueByItsMember(): void {
    Assert.areEqual("Refuse,Ask,ToDownloads", Object.values(WebViewDownloads).join(","));
  }
}
