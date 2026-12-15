/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPrivacy, WebViewReferrer, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

@TestClass
export class WebViewPrivacyTests {
  @TestMethod
  public changesNothingByDefault(): void {
    const form = "{\"thirdPartyCookies\":\"Allow\",\"referrer\":\"Default\",\"hyperlinkAuditing\":true,\"globalPrivacyControl\":false,\"exemptSites\":[]}";

    Assert.areEqual(form, JSON.stringify(new WebViewPrivacy().toJson()));
    Assert.areEqual(form, JSON.stringify(WebViewPrivacy.fromJson({}).toJson()));
  }

  @TestMethod
  public readsAndWritesEverySetting(): void {
    const form = { thirdPartyCookies: "Block", referrer: "OriginAcrossOrigins", hyperlinkAuditing: false, globalPrivacyControl: true, exemptSites: ["example.com", "localhost"], script: "void 0;" };

    const privacy = WebViewPrivacy.fromJson(form);

    Assert.areEqual(WebViewThirdPartyCookies.Block, privacy.thirdPartyCookies);
    Assert.areEqual(WebViewReferrer.OriginAcrossOrigins, privacy.referrer);
    Assert.areEqual(JSON.stringify(form), JSON.stringify(privacy.toJson()));
  }

  @TestMethod
  public refusesASettingItDoesNotKnowASiteThatIsNotAHostNameAndATooLongScript(): void {
    Assert.areEqual("$.thirdPartyCookies", Assert.throws(() => WebViewPrivacy.fromJson({ thirdPartyCookies: "Some" }), JsonException).path);
    Assert.areEqual("script", Assert.throws(() => new WebViewPrivacy(undefined, undefined, undefined, undefined, undefined, " ".repeat(1_048_577)), ArgumentException).parameterName);
    Assert.areEqual(1_048_576, new WebViewPrivacy(undefined, undefined, undefined, undefined, undefined, " ".repeat(1_048_576)).script?.length);
    Assert.areEqual("$.webRtc", Assert.throws(() => WebViewPrivacy.fromJson({ webRtc: "Default" }), JsonException).path);
    for (const sites of [[String.empty], ["https://example.com"], ["Example.com"], ["example.com:80"], ["example..com"], ["a".repeat(254)], Array.from({ length: 1001 }, (_, index) => `site${index}.example`)])
      Assert.areEqual("exemptSites", Assert.throws(() => new WebViewPrivacy(undefined, undefined, undefined, undefined, sites), ArgumentException).parameterName);
  }
}
