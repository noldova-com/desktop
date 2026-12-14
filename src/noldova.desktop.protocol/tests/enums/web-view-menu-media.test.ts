/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewMenuMedia } from "@noldova/desktop.protocol";

@TestClass
export class WebViewMenuMediaTests {
  @TestMethod
  public namesEveryValueByItsMember(): void {
    Assert.areEqual("Image,Video,Audio,Canvas,File,Plugin", Object.values(WebViewMenuMedia).join(","));
  }
}
