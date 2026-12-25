/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewBrowser } from "@noldova/desktop.protocol";

import { WebViewUserAgent } from "../../src/services/web-view-user-agent.js";

@TestClass
export class WebViewUserAgentTests {
  @TestMethod
  @TestData("win32", "Windows NT 10.0; Win64; x64")
  @TestData("darwin", "Macintosh; Intel Mac OS X 10_15_7")
  @TestData("linux", "X11; Linux x86_64")
  public hasTheFormOtherChromiumBrowsersSendOnEachSystem(platform: string, system: string): void {
    Assert.areEqual(`Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 SampleBrowser/1.2.3`,
      WebViewUserAgent.format(new WebViewBrowser("SampleBrowser", "1.2.3"), platform, "156.0.8078.159"));
  }
}
