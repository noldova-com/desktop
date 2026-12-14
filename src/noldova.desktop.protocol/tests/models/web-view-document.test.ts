/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDocument } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDocumentTests {
  @TestMethod
  public pinsItsWireFormAndRefusesABlankText(): void {
    const json = { viewId: "1", url: "https://example.com/" };

    Assert.areEqual(JSON.stringify(json), JSON.stringify(WebViewDocument.fromJson(json).toJson()));
    Assert.areEqual("viewId", Assert.throws(() => new WebViewDocument(" ", "https://example.com/"), ArgumentException).parameterName);
    Assert.areEqual("$.url", Assert.throws(() => WebViewDocument.fromJson({ ...json, url: " " }), JsonException).path);
  }
}
