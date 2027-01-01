/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewAppLinkKind } from "../../src/enums/web-view-app-link-kind.js";
import { Resources } from "../../src/resources.js";
import { WebViewAppLinkPolicy } from "../../src/services/web-view-app-link-policy.js";

@TestClass
export class WebViewAppLinkPolicyTests {
  @TestMethod
  @TestData("mailto:ada@example.com?subject=Hello")
  @TestData("MAILTO:ada@example.com")
  @TestData("tel:+15550100")
  public opensMailAndPhoneLinksWithoutAQuestion(address: string): void {
    Assert.areEqual(WebViewAppLinkKind.Opens, WebViewAppLinkPolicy.judge(address));
  }

  @TestMethod
  @TestData("example-meetings:join?room=42")
  @TestData("example-meetings://join/42")
  @TestData("web+notes:open")
  @TestData("sms:+15550100")
  public asksForEveryOtherAppsLink(address: string): void {
    Assert.areEqual(WebViewAppLinkKind.Asks, WebViewAppLinkPolicy.judge(address));
  }

  @TestMethod
  @TestData("c:/Windows/notepad.exe")
  @TestData("C:\\Windows\\notepad.exe")
  @TestData("file:///etc/hosts")
  @TestData("FILE:///etc/hosts")
  @TestData("java\nscript:alert(1)")
  @TestData("  javascript:alert(1)")
  @TestData("ms-settings:privacy")
  @TestData("ms-settings-connectabledevices:")
  @TestData("x-apple.systempreferences:com.apple.preference.security")
  @TestData("chrome-extension://id/page.html")
  @TestData("local+tool:open")
  @TestData("https://example.com/")
  @TestData("")
  @TestData("example")
  @TestData("//example.com")
  public refusesWhatReachesFilesTheSystemsSettingsOrTheAppItself(address: string): void {
    Assert.areEqual(WebViewAppLinkKind.Refused, WebViewAppLinkPolicy.judge(address));
  }

  @TestMethod
  public refusesEverySchemeOfTheListAndTheAppsOwn(): void {
    const schemes = [...Resources.refusedAppLinkSchemes, Resources.sharedFileScheme, Resources.savedPageScheme, Resources.windowPageScheme];

    Assert.areEqual(String.empty, schemes.filter(t => WebViewAppLinkPolicy.judge(`${t}:open`) !== WebViewAppLinkKind.Refused).join(","));
  }

  @TestMethod
  public refusesAnAddressOverTheLimitAndTakesOneAtIt(): void {
    const start = "example-meetings:";
    const longest = start + "a".repeat(Resources.webViewAddressLimit - start.length);

    Assert.areEqual(WebViewAppLinkKind.Asks, WebViewAppLinkPolicy.judge(longest));
    Assert.areEqual(WebViewAppLinkKind.Refused, WebViewAppLinkPolicy.judge(`${longest}a`));
  }
}
