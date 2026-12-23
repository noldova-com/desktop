/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloadFailure } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDownloadFailureTests {
  @TestMethod
  public namesEveryValueByItsMember(): void {
    Assert.areEqual("DiskFull,NotSaved,Kept,Stopped", Object.values(WebViewDownloadFailure).join(","));
  }
}
