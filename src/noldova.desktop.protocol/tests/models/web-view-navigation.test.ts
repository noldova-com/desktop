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
import { WebViewNavigation, WebViewNavigationKind } from "@noldova/desktop.protocol";

@TestClass
export class WebViewNavigationTests {
  @TestMethod
  public pinsItsWireFormForEveryKind(): void {
    Assert.areEqual("{\"kind\":\"Started\"}|{\"kind\":\"NoHistory\"}|{\"kind\":\"Refused\",\"origin\":\"https://example.net\"}|"
      + "{\"kind\":\"Refused\",\"origin\":\"https://example.net\",\"isUnreachable\":true}|{\"kind\":\"Refused\",\"origin\":\"http://nas\",\"isUnreachable\":true,\"isProxied\":true}", [
      WebViewNavigation.fromJson({ kind: "Started" }), new WebViewNavigation(WebViewNavigationKind.NoHistory),
      WebViewNavigation.fromJson({ kind: "Refused", origin: "https://example.net", isUnreachable: false }),
      WebViewNavigation.fromJson({ kind: "Refused", origin: "https://example.net", isUnreachable: true }),
      WebViewNavigation.fromJson({ kind: "Refused", origin: "http://nas", isUnreachable: true, isProxied: true })
    ].map(t => JSON.stringify(t.toJson())).join("|"));
    Assert.areEqual("Started,Refused,NoHistory", Object.values(WebViewNavigationKind).join(","));
  }

  @TestMethod
  public saysThatTheAppUsesThePortOnlyForARefusalThatIsNotUnreachable(): void {
    const refusal = { kind: "Refused", origin: "http://nas:4600", isAppPort: true };

    Assert.areEqual(JSON.stringify(refusal), JSON.stringify(WebViewNavigation.fromJson(refusal).toJson()));
    Assert.isFalse(WebViewNavigation.fromJson({ kind: "Refused", origin: "http://nas:4600" }).isAppPort);
    for (const answer of [{ kind: "Started", isAppPort: true }, { ...refusal, isUnreachable: true }])
      Assert.areEqual("$.isAppPort", Assert.throws(() => WebViewNavigation.fromJson(answer), JsonException).path);
  }

  @TestMethod
  public identifiesOnlyDirectNetworkRefusalsThatNeedApproval(): void {
    const refusal = { kind: "Refused", origin: "https://internal.example.com", isUnreachable: true, isOnNetwork: true };

    Assert.areEqual(JSON.stringify(refusal), JSON.stringify(WebViewNavigation.fromJson(refusal).toJson()));
    Assert.isFalse(WebViewNavigation.fromJson({ kind: "Refused", origin: refusal.origin }).isOnNetwork);
    for (const answer of [{ ...refusal, isUnreachable: false }, { ...refusal, isProxied: true }])
      Assert.areEqual("$.isOnNetwork", Assert.throws(() => WebViewNavigation.fromJson(answer), JsonException).path);
  }

  @TestMethod
  public carriesTheNumberOfAStartedLoadAndRefusesAnyOther(): void {
    Assert.areEqual("{\"kind\":\"Started\",\"load\":3}", JSON.stringify(WebViewNavigation.fromJson({ kind: "Started", load: 3 }).toJson()));
    Assert.isNull(WebViewNavigation.fromJson({ kind: "Started" }).load);
    for (const answer of [{ kind: "Started", load: 0 }, { kind: "NoHistory", load: 1 }, { kind: "Refused", origin: "https://example.net", load: 1 }])
      Assert.areEqual("$.load", Assert.throws(() => WebViewNavigation.fromJson(answer), JsonException).path);
  }

  @TestMethod
  public carriesAnOriginAndAnUnreachableSiteOnlyForARefusal(): void {
    Assert.throws(() => new WebViewNavigation(WebViewNavigationKind.Refused), ArgumentException);
    Assert.throws(() => new WebViewNavigation(WebViewNavigationKind.Started, "https://example.net"), ArgumentException);
    Assert.areEqual("$.origin", Assert.throws(() => WebViewNavigation.fromJson({ kind: "NoHistory", origin: "https://example.net" }), JsonException).path);
    Assert.areEqual("$.isUnreachable", Assert.throws(() => WebViewNavigation.fromJson({ kind: "Started", isUnreachable: true }), JsonException).path);
    Assert.areEqual("$.isProxied", Assert.throws(() => WebViewNavigation.fromJson({ kind: "Refused", origin: "http://nas", isProxied: true }), JsonException).path);
    Assert.areEqual("$.kind", Assert.throws(() => WebViewNavigation.fromJson({ kind: "loaded" }), JsonException).path);
  }
}
