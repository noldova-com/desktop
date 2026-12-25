/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingDefinition, SettingEntry, SettingLocality, SettingType, SettingsSnapshot } from "@noldova/desktop.protocol";

@TestClass
export class SettingsSnapshotTests {
  private static readonly MODE: SettingDefinition = new SettingDefinition(
    QualifiedName.parse("desktop.mode"), "Mode", "Light or dark.", SettingType.boolean(), false, SettingLocality.Shared, [], "Appearance", "Theme");

  @TestMethod
  public pinsItsWireForm(): void {
    const snapshot = new SettingsSnapshot([SettingsSnapshotTests.MODE], [new SettingEntry(SettingsSnapshotTests.MODE.name, true, true)]);
    const text = JSON.stringify(snapshot.toJson());
    const read = SettingsSnapshot.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(text, JSON.stringify(read.toJson()));
    Assert.areEqual("desktop.mode,desktop.mode", [read.definitions[0]?.name.text, read.entries[0]?.name.text].join(","));
  }

  @TestMethod
  public namesTheHiddenSettingsOnlyWhenThereAreSome(): void {
    const mode = SettingsSnapshotTests.MODE;
    const text = JSON.stringify(new SettingsSnapshot([mode], [], [mode.name]).toJson());

    Assert.isTrue(text.endsWith(",\"entries\":[],\"hidden\":[\"desktop.mode\"]}"), text);
    Assert.areEqual("desktop.mode", SettingsSnapshot.fromJson(JsonReader.parse(text).toJson()).hidden.map(t => t.text).join(","));
    Assert.areEqual("{\"definitions\":[],\"entries\":[]}", JSON.stringify(new SettingsSnapshot([], []).toJson()));
    Assert.areEqual("hidden,hidden", [[mode.name, mode.name], [QualifiedName.parse("desktop.accent")]]
      .map(t => Assert.throws(() => new SettingsSnapshot([mode], [], t), ArgumentException).parameterName).join(","));
  }

  @TestMethod
  public refusesRepeatedNamesAndEntriesWithoutADefinition(): void {
    const entry = new SettingEntry(SettingsSnapshotTests.MODE.name, true, true);

    Assert.throws(() => new SettingsSnapshot([SettingsSnapshotTests.MODE, SettingsSnapshotTests.MODE], []), ArgumentException);
    Assert.throws(() => new SettingsSnapshot([SettingsSnapshotTests.MODE], [entry, entry]), ArgumentException);
    Assert.throws(() => new SettingsSnapshot([], [entry]), ArgumentException);
  }

  @TestMethod
  @TestData("{\"definitions\":[],\"entries\":[{\"name\":\"desktop.mode\",\"value\":true,\"isSet\":true}]}", "$.entries")
  @TestData("{\"definitions\":[]}", "$.entries")
  @TestData("{\"definitions\":[],\"entries\":[],\"hidden\":[\"desktop.mode\"]}", "$.hidden")
  @TestData("{\"definitions\":[],\"entries\":[],\"hidden\":[\"mode\"]}", "$.hidden")
  @TestData("{\"definitions\":[],\"entries\":[],\"device\":\"d1\"}", "$.device")
  public rejectsAWireSnapshotThatIsNotOne(text: string, path: string): void {
    Assert.areEqual(path, Assert.throws(() => SettingsSnapshot.fromJson(JsonReader.parse(text).toJson()), JsonException).path);
  }
}
