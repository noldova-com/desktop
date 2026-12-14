/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewDownloadSource } from "../../src/models/web-view-download-source.js";

@TestClass
export class WebViewDownloadSourceTests {
  @TestMethod
  public namesThePageADownloadCameFromOrNoneWhenThePageIsGone(): void {
    Assert.areEqual(7, new WebViewDownloadSource({ id: 7 }).contentsId);
    Assert.isNull(new WebViewDownloadSource(null).contentsId);
    Assert.isNull(new WebViewDownloadSource(undefined).contentsId);
  }
}
