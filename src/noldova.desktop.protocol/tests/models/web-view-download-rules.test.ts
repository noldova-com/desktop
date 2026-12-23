/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewDownloadRules, WebViewDownloads } from "@noldova/desktop.protocol";

@TestClass
export class WebViewDownloadRulesTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const rules = new WebViewDownloadRules(WebViewDownloads.Ask, true, true);

    Assert.areEqual("{\"choice\":\"Ask\",\"waitsWithoutPress\":true,\"needsPermit\":true}", JSON.stringify(rules.toJson()));
    Assert.areEqual(JSON.stringify(rules.toJson()), JSON.stringify(WebViewDownloadRules.fromJson(rules.toJson()).toJson()));
  }

  @TestMethod
  public refusesEachDownloadByDefault(): void {
    Assert.areEqual("{\"choice\":\"Refuse\",\"waitsWithoutPress\":false,\"needsPermit\":false}", JSON.stringify(new WebViewDownloadRules().toJson()));
  }

  @TestMethod
  public namesTheInvalidField(): void {
    const valid = new WebViewDownloadRules().toJson();

    Assert.areEqual("$.choice", Assert.throws(() => WebViewDownloadRules.fromJson({ ...valid, choice: "Anywhere" }), JsonException).path);
    Assert.areEqual("$.needsPermit", Assert.throws(() => WebViewDownloadRules.fromJson({ ...valid, needsPermit: "yes" }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewDownloadRules.fromJson({ ...valid, extra: 1 }), JsonException).path);
  }
}
