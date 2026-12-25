/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { PageLanguages } from "../../src/services/page-languages.js";
import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";

@TestClass
export class PageLanguagesTests {
  @TestMethod
  @TestData("c")
  @TestData("posix")
  @TestData("")
  public namesAmericanEnglishWhereALinuxSystemNamesNoLanguage(listed: string): void {
    Assert.areEqual("en_US", PageLanguagesTests.read("linux", listed));
  }

  @TestMethod
  @TestData("linux", "de-DE,de")
  @TestData("linux", "de-DE@euro,de@euro,de-DE,de")
  @TestData("darwin", "")
  @TestData("win32", "")
  public leavesTheSystemsOwnLanguagesAndTheOtherSystemsAsTheyAre(platform: string, listed: string): void {
    Assert.areEqual("unset", PageLanguagesTests.read(platform, listed));
  }

  @TestMethod
  @TestData(null)
  @TestData("")
  @TestData("c")
  public givesAStartedAppItsEarlierValueBack(earlier: string | null): void {
    const app = new FakeApplicationHost(true, false);
    app.systemLanguages = ["c"];
    const environment: NodeJS.ProcessEnv = Object.isNull(earlier) ? { KEPT: "yes" } : { KEPT: "yes", LANGUAGE: earlier };
    PageLanguages.name(app, "linux", environment);

    PageLanguages.restore(environment);

    Assert.areEqual(JSON.stringify(Object.isNull(earlier) || earlier.length === 0 ? { KEPT: "yes" } : { KEPT: "yes", LANGUAGE: earlier }), JSON.stringify(environment));
  }

  @TestMethod
  public keepsALanguageSetSinceAndOneTheAppNeverSet(): void {
    const changed: NodeJS.ProcessEnv = { LANGUAGE: "de", NOLDOVA_DESKTOP_EARLIER_LANGUAGE: "" };
    const own: NodeJS.ProcessEnv = { LANGUAGE: "en_US" };

    PageLanguages.restore(changed);
    PageLanguages.restore(own);

    Assert.areEqual(JSON.stringify([{ LANGUAGE: "de" }, { LANGUAGE: "en_US" }]), JSON.stringify([changed, own]));
  }

  private static read(platform: string, listed: string): string {
    const app = new FakeApplicationHost(true, false);
    app.systemLanguages = listed.split(",").filter(t => t.length > 0);
    const environment: NodeJS.ProcessEnv = {};
    PageLanguages.name(app, platform, environment);
    return environment["LANGUAGE"] ?? "unset";
  }
}
