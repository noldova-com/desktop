/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPermissionSetting, WebViewSiteApp } from "@noldova/desktop.protocol";

@TestClass
export class WebViewSiteAppTests {
  private static readonly SITE: string = "https://example.com";

  @TestMethod
  public pinsItsWireForm(): void {
    const choice = new WebViewSiteApp("https://example.com:8443", "web+notes", "Example Notes", WebViewPermissionSetting.Block);
    const text = "{\"origin\":\"https://example.com:8443\",\"scheme\":\"web+notes\",\"app\":\"Example Notes\",\"setting\":\"Block\"}";

    Assert.areEqual(text, JSON.stringify(choice.toJson()));
    Assert.areEqual(text, JSON.stringify(WebViewSiteApp.fromJson(choice.toJson()).toJson()));
  }

  @TestMethod
  @TestData("https://example.com/", "notes", "Notes", "origin")
  @TestData("example.com", "notes", "Notes", "origin")
  @TestData("https://example.com", "notes:", "Notes", "scheme")
  @TestData("https://example.com", "Notes", "Notes", "scheme")
  @TestData("https://example.com", "", "Notes", "scheme")
  @TestData("https://example.com", "notes", "", "app")
  public refusesAValueThatIsNotValid(origin: string, scheme: string, app: string, expected: string): void {
    const error = Assert.throws(() => new WebViewSiteApp(origin, scheme, app, WebViewPermissionSetting.Allow), ArgumentException);

    Assert.areEqual(expected, error.parameterName);
  }

  @TestMethod
  public refusesEachTextOverItsLimitAndTakesOneAtIt(): void {
    const longest = "a".repeat(256);
    const choice = new WebViewSiteApp(WebViewSiteAppTests.SITE, longest, longest, WebViewPermissionSetting.Allow);

    Assert.areEqual(512, choice.scheme.length + choice.app.length);
    Assert.throws(() => new WebViewSiteApp(`https://${"a".repeat(2041)}`, "notes", "Notes", WebViewPermissionSetting.Allow), ArgumentException);
    Assert.throws(() => new WebViewSiteApp(WebViewSiteAppTests.SITE, `${longest}a`, "Notes", WebViewPermissionSetting.Allow), ArgumentException);
    Assert.throws(() => new WebViewSiteApp(WebViewSiteAppTests.SITE, "notes", `${longest}a`, WebViewPermissionSetting.Allow), ArgumentException);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    const valid = new WebViewSiteApp(WebViewSiteAppTests.SITE, "notes", "Notes", WebViewPermissionSetting.Allow).toJson();

    Assert.areEqual("$.setting", Assert.throws(() => WebViewSiteApp.fromJson({ ...valid, setting: "Maybe" }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewSiteApp.fromJson({ ...valid, extra: 1 }), JsonException).path);
  }
}
