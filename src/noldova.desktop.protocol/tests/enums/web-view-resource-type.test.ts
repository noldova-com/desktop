/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewResourceType } from "@noldova/desktop.protocol";

@TestClass
export class WebViewResourceTypeTests {
  @TestMethod
  public namesEveryMemberByItsName(): void {
    Assert.areEqual("Page,SubFrame,Stylesheet,Script,Image,Font,Object,Xhr,Ping,CspReport,Media,WebSocket,Other", Object.values(WebViewResourceType).join(","));
  }
}
