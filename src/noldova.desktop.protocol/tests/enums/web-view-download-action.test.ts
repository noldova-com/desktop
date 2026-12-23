/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloadAction } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDownloadActionTests {
  @TestMethod
  public namesEveryValueByItsMember(): void {
    Assert.areEqual("Pause,Resume,Cancel,Open,ShowInFolder,Allow,Remove", Object.values(WebViewDownloadAction).join(","));
  }
}
