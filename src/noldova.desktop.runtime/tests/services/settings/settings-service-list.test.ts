/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingDefinition, SettingKey, SettingLocality, SettingType, SettingValue } from "@noldova/desktop.protocol";
import { SettingsService, SettingValueInvalidException, ShellSettings } from "@noldova/desktop.runtime";

import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class SettingsServiceListTests {
  private static readonly IGNORED: QualifiedName = QualifiedName.parse("files.ignored");
  private static readonly FOLDERS: QualifiedName = QualifiedName.parse("files.folders");
  private static readonly DEFINITIONS: readonly SettingDefinition[] = [
    new SettingDefinition(SettingsServiceListTests.IGNORED, "Ignored files", "Lists the patterns to leave out.", SettingType.list(20, false, [";", "\n"]), ["*.log"],
      SettingLocality.Shared, [], "Files", "Search"),
    new SettingDefinition(SettingsServiceListTests.FOLDERS, "Folders", "Lists the folders to search.", SettingType.list(20), [], SettingLocality.Shared, [], "Files", "Search")
  ];

  @TestMethod
  public async keepsMutedModuleChangesFromTwoWindowsThatStartedWithTheSameSelection(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(ShellSettings.definitionsFor("linux"));
    const key = new SettingKey(ShellSettings.mutedModules);
    const base = ["notes"];
    await settings.service.write(new SettingValue(key, base));

    const unmute = new SettingValue(key, [], base);
    const mute = new SettingValue(key, ["notes", "reminder"], base);
    await Promise.all([settings.service.write(unmute), settings.service.write(mute)]);

    Assert.areEqual('["reminder"]', JSON.stringify(settings.service.read(key)));
  }

  @TestMethod
  public async keepsSpellingLanguagesAddedByTwoWindowsWithoutRepeatingALanguage(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(ShellSettings.definitionsFor("linux"));
    const key = new SettingKey(ShellSettings.spellCheckLanguages, null, "d1");
    const base = ["fr"];
    await settings.service.write(new SettingValue(key, base));

    const english = new SettingValue(key, ["en-US", "fr"], base);
    const german = new SettingValue(key, ["de", "fr"], base);
    await Promise.all([settings.service.write(english), settings.service.write(german)]);
    await settings.service.write(english);

    const stored = settings.service.read(key);
    Assert.areEqual('["de","en-US","fr"]', JSON.stringify(Array.isArray(stored) ? [...stored].sort() : stored));
  }

  @TestMethod
  public async keepsListEditsFromTwoWindowsThatReadTheSameItems(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceListTests.DEFINITIONS);
    const key = new SettingKey(SettingsServiceListTests.FOLDERS);
    const base = ["src", "tests"];
    await settings.service.write(new SettingValue(key, base));

    const first = new SettingValue(key, [...base, "docs"], base);
    const second = new SettingValue(key, [...base, "images"], base);
    await Promise.all([settings.service.write(first), settings.service.write(second)]);

    const expected = JSON.stringify([...base, "docs", "images"]);
    Assert.areEqual(expected, JSON.stringify(settings.service.read(key)));
    Assert.areEqual(expected, String(settings.database.readAll("SELECT value FROM setting_values WHERE scope_name = ''")[0]?.["value"]));
  }

  @TestMethod
  public async editsOnlyTheItemThatMovedWhenAnotherWindowRemovedAnEarlierItem(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceListTests.DEFINITIONS);
    const key = new SettingKey(SettingsServiceListTests.FOLDERS);
    const base = ["src", "tests", "docs"];
    await settings.service.write(new SettingValue(key, base));
    await settings.service.write(new SettingValue(key, ["tests", "docs"], base));
    await settings.service.write(new SettingValue(key, ["src", "tests", "examples"], base));
    await settings.service.write(new SettingValue(key, base, base));

    Assert.areEqual(JSON.stringify(["tests", "examples"]), JSON.stringify(settings.service.read(key)));
  }

  @TestMethod
  public async editsTheNearestMatchingItemWhenAnEarlierRemovalShiftsRepeatedText(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceListTests.DEFINITIONS);
    const key = new SettingKey(SettingsServiceListTests.FOLDERS);
    const base = ["src", "docs", "tests", "docs"];
    await settings.service.write(new SettingValue(key, base));

    await settings.service.write(new SettingValue(key, ["docs", "tests", "docs"], base));
    await settings.service.write(new SettingValue(key, ["src", "docs", "tests", "images"], base));

    Assert.areEqual(JSON.stringify(["docs", "tests", "images"]), JSON.stringify(settings.service.read(key)));
  }

  @TestMethod
  public async refusesAnInvalidListEditOrOneForAnItemThatHasGone(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceListTests.DEFINITIONS);
    const key = new SettingKey(SettingsServiceListTests.FOLDERS);
    const base = ["src", "tests"];
    for (const value of [["src", "docs"], ["other", "docs"], ["src", "tests", "one", "two"], []])
      Assert.throws(() => settings.service.write(new SettingValue(key, value, base)), SettingValueInvalidException);

    Assert.areEqual("[]", JSON.stringify(settings.service.read(key)));
  }

  @TestMethod
  public async readsAOneLineTextValueAsTheListsItemsAndKeepsItUntilTheNextWrite(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceListTests.DEFINITIONS);
    SettingsServiceListTests.store(settings, SettingsServiceListTests.IGNORED, "\" *.log; dist\\nbuild ;\"");
    const service = SettingsServiceListTests.createService(settings);
    const key = new SettingKey(SettingsServiceListTests.IGNORED);

    const read = service.read(key);
    const entry = service.snapshot(null).entries.find(t => t.name.text === SettingsServiceListTests.IGNORED.text);
    const kept = settings.database.readAll("SELECT value FROM setting_values WHERE scope_name = ''").map(t => t["value"]);
    await service.write(new SettingValue(key, ["*.log", "dist"]));

    Assert.areEqual(JSON.stringify(["*.log", "dist", "build"]), JSON.stringify(read));
    Assert.areEqual(JSON.stringify([["*.log", "dist", "build"], true]), JSON.stringify([entry?.value, entry?.isSet]));
    Assert.areEqual(JSON.stringify(["\" *.log; dist\\nbuild ;\""]), JSON.stringify(kept));
    Assert.areEqual(JSON.stringify(["[\"*.log\",\"dist\"]"]), JSON.stringify(settings.database.readAll("SELECT value FROM setting_values WHERE scope_name = ''").map(t => t["value"])));
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async ignoresAOneLineValueOfAListThatNamesNoSeparatorsOrAnItemOverItsLength(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceListTests.DEFINITIONS);
    SettingsServiceListTests.store(settings, SettingsServiceListTests.FOLDERS, "\"src;docs\"");

    const folders = SettingsServiceListTests.createService(settings).read(new SettingKey(SettingsServiceListTests.FOLDERS));
    SettingsServiceListTests.store(settings, SettingsServiceListTests.IGNORED, "\"a-pattern-longer-than-twenty;b\"");
    const ignored = SettingsServiceListTests.createService(settings).read(new SettingKey(SettingsServiceListTests.IGNORED));

    Assert.areEqual(JSON.stringify([[], ["*.log"]]), JSON.stringify([folders, ignored]));
    Assert.areEqual(2, settings.diagnostics.text.split("\n").filter(t => t.includes("no longer fits")).length);
  }

  private static createService(settings: SettingsFixture): SettingsService {
    return new SettingsService(settings.database, SettingsServiceListTests.DEFINITIONS, settings.diagnostics);
  }

  private static store(settings: SettingsFixture, name: QualifiedName, value: string): void {
    settings.database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES (?, '', '', '', ?)", name.text, value);
  }
}
