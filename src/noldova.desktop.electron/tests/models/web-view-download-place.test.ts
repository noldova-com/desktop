/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewDownloadPlace } from "../../src/models/web-view-download-place.js";

@TestClass
export class WebViewDownloadPlaceTests {
  @TestMethod
  public holdsThePathThePersonChoseOrNone(): void {
    Assert.areEqual("/chosen/a.pdf", new WebViewDownloadPlace("/chosen/a.pdf").chosen);
    Assert.isNull(new WebViewDownloadPlace(null).chosen);
  }
}
