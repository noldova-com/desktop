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
import { WebViewBrowser } from "@noldova/desktop.protocol";

@TestClass
export class WebViewBrowserTests {
  @TestMethod
  @TestData("SampleBrowser", "1.2.3")
  @TestData("Browser2", "10")
  public readsAndWritesTheNameAndTheVersion(name: string, version: string): void {
    const browser = WebViewBrowser.fromJson({ name, version });

    Assert.areEqual(`${name} ${version}`, `${browser.name} ${browser.version}`);
    Assert.areEqual(JSON.stringify({ name, version }), JSON.stringify(browser.toJson()));
  }

  @TestMethod
  @TestData("")
  @TestData("Sample Browser")
  @TestData("Sample-Browser")
  @TestData("Sample/2")
  @TestData("SampleBrowser\n")
  @TestData("Br\u00f6wser")
  public refusesANameWithAnythingButLettersAndDigits(name: string): void {
    Assert.areEqual("name", Assert.throws(() => new WebViewBrowser(name, "1.2.3"), ArgumentException).parameterName);
    Assert.areEqual("$.name", Assert.throws(() => WebViewBrowser.fromJson({ name, version: "1.2.3" }), JsonException).path);
  }

  @TestMethod
  @TestData("")
  @TestData("1.2.3-beta")
  @TestData("v1")
  @TestData("1..2")
  @TestData(".1")
  @TestData("1.")
  @TestData("1.2\n")
  public refusesAVersionWithAnythingButNumbersAndDots(version: string): void {
    Assert.areEqual("version", Assert.throws(() => new WebViewBrowser("SampleBrowser", version), ArgumentException).parameterName);
    Assert.areEqual("$.version", Assert.throws(() => WebViewBrowser.fromJson({ name: "SampleBrowser", version }), JsonException).path);
  }

  @TestMethod
  public refusesAMissingAndAnUnknownField(): void {
    Assert.areEqual("$.version", Assert.throws(() => WebViewBrowser.fromJson({ name: "SampleBrowser" }), JsonException).path);
    Assert.areEqual("$.system", Assert.throws(() => WebViewBrowser.fromJson({ name: "SampleBrowser", version: "1", system: "X11" }), JsonException).path);
  }
}
