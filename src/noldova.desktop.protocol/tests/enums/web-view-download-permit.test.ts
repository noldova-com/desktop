/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloadPermit } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDownloadPermitTests {
  @TestMethod
  public namesEveryValueByItsMember(): void {
    Assert.areEqual("Refuse,Wait,Allow", Object.values(WebViewDownloadPermit).join(","));
  }
}
