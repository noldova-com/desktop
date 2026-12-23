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
import { SettingsService } from "@noldova/desktop.runtime";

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
  public async readsAOneLineTextValueAsTheListsItemsAndKeepsItUntilTheNextWrite(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceListTests.DEFINITIONS);
    SettingsServiceListTests.store(settings, SettingsServiceListTests.IGNORED, "\" *.log; dist\\nbuild ;\"");
    const service = SettingsServiceListTests.createService(settings);
    const key = new SettingKey(SettingsServiceListTests.IGNORED);

    const read = service.read(key);
    const entry = service.snapshot(null).entries.find(t => t.name.text === SettingsServiceListTests.IGNORED.text);
    const kept = settings.database.readAll("SELECT value FROM setting_values").map(t => t["value"]);
    await service.write(new SettingValue(key, ["*.log", "dist"]));

    Assert.areEqual(JSON.stringify(["*.log", "dist", "build"]), JSON.stringify(read));
    Assert.areEqual(JSON.stringify([["*.log", "dist", "build"], true]), JSON.stringify([entry?.value, entry?.isSet]));
    Assert.areEqual(JSON.stringify(["\" *.log; dist\\nbuild ;\""]), JSON.stringify(kept));
    Assert.areEqual(JSON.stringify(["[\"*.log\",\"dist\"]"]), JSON.stringify(settings.database.readAll("SELECT value FROM setting_values").map(t => t["value"])));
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
