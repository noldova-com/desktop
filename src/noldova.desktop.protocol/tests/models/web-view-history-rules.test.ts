/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewHistoryRules } from "@noldova/desktop.protocol";

@TestClass
export class WebViewHistoryRulesTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const rules = new WebViewHistoryRules("tab-1", true, "7", true, true, "https://example.com/", true);

    Assert.areEqual("{\"sessionKey\":\"tab-1\",\"keepsFormText\":true,\"historyOf\":\"7\",\"startsFresh\":true,\"keepsClosedHistory\":true,\"startAddress\":\"https://example.com/\",\"startsMuted\":true}", JSON.stringify(rules.toJson()));
    Assert.areEqual(JSON.stringify(rules.toJson()), JSON.stringify(WebViewHistoryRules.fromJson(rules.toJson()).toJson()));
  }

  @TestMethod
  public keepsAndCopiesNothingByDefault(): void {
    const rules = new WebViewHistoryRules();

    Assert.areEqual("{\"sessionKey\":null,\"keepsFormText\":false,\"historyOf\":null,\"startsFresh\":false,\"keepsClosedHistory\":false,\"startAddress\":null,\"startsMuted\":false}", JSON.stringify(rules.toJson()));
    Assert.areEqual(JSON.stringify(rules.toJson()), JSON.stringify(WebViewHistoryRules.fromJson(rules.toJson()).toJson()));
  }

  @TestMethod
  public leavesOnlyItsStartAddressOut(): void {
    const rules = new WebViewHistoryRules("tab-1", true, "7", true, true, "https://example.com/", true);

    Assert.areEqual(JSON.stringify({ ...rules.toJson(), startAddress: null }), JSON.stringify(rules.withoutStartAddress().toJson()));
  }

  @TestMethod
  public namesTheInvalidField(): void {
    const valid = new WebViewHistoryRules().toJson();

    Assert.areEqual("$.sessionKey", Assert.throws(() => WebViewHistoryRules.fromJson({ ...valid, sessionKey: 1 }), JsonException).path);
    Assert.areEqual("$.keepsFormText", Assert.throws(() => WebViewHistoryRules.fromJson({ ...valid, keepsFormText: "yes" }), JsonException).path);
    Assert.areEqual("$.startsFresh", Assert.throws(() => WebViewHistoryRules.fromJson({ ...valid, startsFresh: "yes" }), JsonException).path);
    Assert.areEqual("$.keepsClosedHistory", Assert.throws(() => WebViewHistoryRules.fromJson({ ...valid, keepsClosedHistory: "yes" }), JsonException).path);
    Assert.areEqual("$.startAddress", Assert.throws(() => WebViewHistoryRules.fromJson({ ...valid, startAddress: 1 }), JsonException).path);
    Assert.areEqual("$.startsMuted", Assert.throws(() => WebViewHistoryRules.fromJson({ ...valid, startsMuted: 1 }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewHistoryRules.fromJson({ ...valid, extra: 1 }), JsonException).path);
  }
}
