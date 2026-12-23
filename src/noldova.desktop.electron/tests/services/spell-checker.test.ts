/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { SpellChecker } from "@noldova/desktop.electron";

import { FakeSession } from "../fixtures/fake-session.fixture.js";

@TestClass
export class SpellCheckerTests {
  private static readonly ADDRESS: string = "file:///profile/Dictionaries/";

  @TestMethod
  public startsByPointingTheDownloadAtTheProfilesOwnFolderAndCheckingInTheSystemsLanguagesThatShip(): void {
    const session = new FakeSession();
    const checker = new SpellChecker(() => session, ["en-US", "de-DE"], SpellCheckerTests.ADDRESS, "linux", () => ["fr-FR", "de-de", "de-DE"], () => undefined);

    checker.start();

    Assert.areEqual(`url ${SpellCheckerTests.ADDRESS}|languages de-DE`, session.spellCalls.join("|"));
    Assert.areEqual("{\"languages\":[\"en-US\",\"de-DE\"],\"fallback\":null}", JSON.stringify(checker.toJson()));
  }

  @TestMethod
  public fallsBackToTheFirstShippedLanguageWhenNoneOfTheSystemsShips(): void {
    const session = new FakeSession();
    const checker = new SpellChecker(() => session, ["en-US", "de-DE"], SpellCheckerTests.ADDRESS, "win32", () => ["fr-FR"], () => undefined);

    checker.start();

    Assert.areEqual(`url ${SpellCheckerTests.ADDRESS}|languages en-US`, session.spellCalls.join("|"));
    Assert.areEqual("{\"languages\":[\"en-US\",\"de-DE\"],\"fallback\":\"en-US\"}", JSON.stringify(checker.toJson()));
  }

  @TestMethod
  public appliesWhetherToCheckAndTheChosenLanguagesThatShipInTheirShippedOrder(): void {
    const session = new FakeSession();
    const checker = new SpellChecker(() => session, ["en-US", "de-DE"], SpellCheckerTests.ADDRESS, "linux", () => ["en-US"], () => undefined);

    checker.apply(false, ["de-DE", "xx-XX", "en-US"]);
    checker.apply(true, ["xx-XX"]);

    Assert.areEqual("languages en-US,de-DE|enabled false|languages en-US|enabled true", session.spellCalls.join("|"));
  }

  @TestMethod
  public neverPassesALanguageWithoutAShippedDictionaryToTheSession(): void {
    const passed = ["win32", "linux"].map(platform => {
      const session = new FakeSession();
      const checker = new SpellChecker(() => session, ["en-US", "de-DE"], SpellCheckerTests.ADDRESS, platform, () => ["fr-FR", "es-ES", "de-AT"], () => undefined);

      checker.start();
      checker.apply(true, ["fr-FR", "xx-XX"]);
      checker.apply(true, []);
      checker.apply(true, ["es-ES", "de-DE", "de-AT"]);

      return `${platform} ${session.spellCalls.filter(t => t.startsWith("languages ")).join("|")}`;
    });

    Assert.areEqual("win32 languages en-US|languages en-US|languages en-US|languages de-DE;linux languages en-US|languages en-US|languages en-US|languages de-DE", passed.join(";"));
  }

  @TestMethod
  public addsAWordToTheSessionsDictionaryOnEveryPlatform(): void {
    const added = ["linux", "win32", "darwin"].map(platform => {
      const session = new FakeSession();
      const checker = new SpellChecker(() => session, ["en-US"], SpellCheckerTests.ADDRESS, platform, () => [], () => undefined);

      return `${platform} ${checker.addWord("Noldova Desktop Sample")} ${session.spellCalls.join("|")}`;
    });

    Assert.areEqual("linux true add Noldova Desktop Sample;win32 true add Noldova Desktop Sample;darwin true add Noldova Desktop Sample", added.join(";"));
  }

  @TestMethod
  public leavesTheLanguagesToMacOSAndOffersNone(): void {
    const session = new FakeSession();
    const checker = new SpellChecker(() => session, ["en-US"], SpellCheckerTests.ADDRESS, "darwin", () => ["fr-FR"], () => undefined);

    checker.start();
    checker.apply(false, ["en-US"]);

    Assert.areEqual("enabled false", session.spellCalls.join("|"));
    Assert.areEqual("{\"languages\":[],\"fallback\":null}", JSON.stringify(checker.toJson()));
  }

  @TestMethod
  public checksInNoLanguageAndOffersNoneWithoutAShippedDictionary(): void {
    const session = new FakeSession();
    const checker = new SpellChecker(() => session, [], SpellCheckerTests.ADDRESS, "linux", () => ["en-US"], () => undefined);

    checker.start();

    Assert.areEqual(`url ${SpellCheckerTests.ADDRESS}|languages `, session.spellCalls.join("|"));
    Assert.areEqual("{\"languages\":[],\"fallback\":null}", JSON.stringify(checker.toJson()));
  }

  @TestMethod
  public logsLanguagesTheSessionRefuses(): void {
    const session = new FakeSession();
    const lines: string[] = [];
    session.refusal = new Error("Unknown language.");
    const checker = new SpellChecker(() => session, ["en-US", "de-DE"], SpellCheckerTests.ADDRESS, "linux", () => [], t => lines.push(t));

    checker.apply(true, ["en-US", "de-DE"]);

    Assert.areEqual("enabled true", session.spellCalls.join("|"));
    Assert.areEqual("The spell checker refused the languages en-US, de-DE: Error: Unknown language.", lines.join("|"));
  }

  @TestMethod
  public staysOffOnceTurnedOffInTheWindowInOpenProfilesInLaterOnesAndAfterAStart(): void {
    const states = ["win32", "linux", "darwin"].map(platform => {
      const [own, open, later] = [new FakeSession(), new FakeSession(), new FakeSession()];
      const checker = new SpellChecker(() => own, ["en-US", "de-DE"], SpellCheckerTests.ADDRESS, platform, () => ["en-US"], () => undefined);

      checker.start();
      checker.follow(open);
      checker.apply(false, ["de-DE"]);
      checker.follow(later);
      checker.start();
      const off = [own, open, later].map(t => t.isSpellChecking).join(",");
      checker.apply(true, ["de-DE"]);

      return `${platform} ${off} ${[own, open, later].map(t => t.isSpellChecking).join(",")}`;
    });

    Assert.areEqual("win32 false,false,false true,true,true;linux false,false,false true,true,true;darwin false,false,false true,true,true", states.join(";"));
  }

  @TestMethod
  public keepsAFollowingSessionOnTheWindowsSettingsFromTheStartAndAtEachChange(): void {
    const followed = ["linux", "darwin"].map(platform => {
      const early = new FakeSession();
      const late = new FakeSession();
      const checker = new SpellChecker(() => new FakeSession(), ["en-US", "de-DE"], SpellCheckerTests.ADDRESS, platform, () => ["en-US"], () => undefined);

      checker.follow(early);
      checker.apply(false, ["de-DE"]);
      checker.follow(late);
      checker.apply(true, []);

      return `${platform} ${early.spellCalls.join("|")};${late.spellCalls.join("|")}`;
    });

    Assert.areEqual("linux languages en-US|languages de-DE|enabled false|languages en-US|enabled true;"
      + "languages de-DE|enabled false|languages en-US|enabled true", followed[0]);
    Assert.areEqual("darwin enabled false|enabled true;enabled false|enabled true", followed[1]);
  }
}
