/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import type { IWebViewFrame } from "../../src/interfaces/i-web-view-frame.js";
import { WebViewFrameOrigins } from "../../src/services/web-view-frame-origins.js";

@TestClass
export class WebViewFrameOriginsTests {
  private static readonly DISPOSED: string = "Render frame was disposed before WebFrameMain could be accessed";

  @TestMethod
  public readsTheOriginsOfTheFramesThatStillHaveOne(): void {
    const shown = WebViewFrameOriginsTests.frame("https://example.com");
    const other = WebViewFrameOriginsTests.frame("https://example.net");
    const crashed: IWebViewFrame = {
      frameTreeNodeId: 2,
      get origin(): string {
        throw new Error(WebViewFrameOriginsTests.DISPOSED);
      },
      executeJavaScript: () => Promise.resolve(null)
    };

    const origins = WebViewFrameOrigins.read(() => [shown, crashed, WebViewFrameOriginsTests.frame(), other]);

    Assert.areEqual("https://example.com,https://example.net", origins.join(","));
  }

  @TestMethod
  public readsNoneOfAPageThatCrashed(): void {
    const origins = WebViewFrameOrigins.read(() => {
      throw new Error(WebViewFrameOriginsTests.DISPOSED);
    });

    Assert.areEqual(0, origins.length);
  }

  private static frame(origin?: string): IWebViewFrame {
    return { frameTreeNodeId: 1, ...Object.isUndefined(origin) ? {} : { origin }, executeJavaScript: () => Promise.resolve(null) };
  }
}
