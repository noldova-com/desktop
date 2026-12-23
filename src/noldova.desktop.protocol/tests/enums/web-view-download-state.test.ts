/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloadState } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDownloadStateTests {
  @TestMethod
  public namesEveryValueByItsMember(): void {
    Assert.areEqual("Waiting,Progressing,Paused,Completed,Cancelled,Failed", Object.values(WebViewDownloadState).join(","));
  }
}
