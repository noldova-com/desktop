/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingDefinition, SettingKey, SettingLocality, SettingType, SettingValue } from "@noldova/desktop.protocol";
import type { SettingsService } from "@noldova/desktop.runtime";

import { NotificationCenter } from "../../../src/services/notifications/notification-center.js";
import { UnsavedSettings } from "../../../src/services/settings/unsaved-settings.js";
import { UnsavedSettingsRecord } from "../../../src/services/settings/unsaved-settings-record.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

class StartedRecord {
  public readonly center: NotificationCenter;
  public readonly unsaved: UnsavedSettings;
  public readonly record: UnsavedSettingsRecord;

  public constructor(folder: string, service: SettingsService, output: TextOutputFixture) {
    let lastId = 0;
    this.center = new NotificationCenter(() => undefined, () => new Date(0), () => String(++lastId));
    this.unsaved = new UnsavedSettings(this.center, "linux");
    this.record = new UnsavedSettingsRecord(path.join(folder, "unsaved-settings.json"), service, this.unsaved, output);
  }
}

@TestClass
export class UnsavedSettingsRecordTests {
  private static readonly DEFINITIONS: readonly SettingDefinition[] = [
    UnsavedSettingsRecordTests.define("mode", SettingLocality.Shared),
    UnsavedSettingsRecordTests.define("size", SettingLocality.Device),
    UnsavedSettingsRecordTests.define("sound", SettingLocality.Shared)
  ];
  private static readonly MODE: SettingKey = new SettingKey(QualifiedName.parse("desktop.mode"));
  private static readonly SIZE: SettingKey = new SettingKey(QualifiedName.parse("desktop.size"), null, "d1");
  private static readonly SOUND: SettingKey = new SettingKey(QualifiedName.parse("desktop.sound"));

  private readonly output: TextOutputFixture = new TextOutputFixture();

  @TestMethod
  public async tellsTheNextStartOnceOfEachSettingThatIsStillAtItsLastSavedValue(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using settings = await SettingsFixture.createAsync(UnsavedSettingsRecordTests.DEFINITIONS);
    const { service } = settings;
    await service.write(new SettingValue(UnsavedSettingsRecordTests.SIZE, true));
    const first = this.start(folder.path, service);
    for (const key of [UnsavedSettingsRecordTests.MODE, UnsavedSettingsRecordTests.SIZE, UnsavedSettingsRecordTests.SOUND])
      first.unsaved.add(service.define(key.name), key);
    await first.record.saveAsync();
    const kept = (await readdir(folder.path)).join();
    await service.write(new SettingValue(UnsavedSettingsRecordTests.SOUND, true));

    const next = this.start(folder.path, service);
    await Promise.all([next.record.tellAsync(), next.record.tellAsync()]);
    const told = UnsavedSettingsRecordTests.describe(next.center);
    const left = (await readdir(folder.path)).join();
    await next.record.saveAsync();
    const last = this.start(folder.path, service);
    await last.record.tellAsync();

    Assert.areEqual("unsaved-settings.json", kept);
    Assert.areEqual(1, first.center.list.notifications.length);
    Assert.areEqual("Couldn't save some settings: Back to the last saved value: The mode (Appearance) and The size (Appearance).", told);
    Assert.areEqual("||", [left, (await readdir(folder.path)).join(), UnsavedSettingsRecordTests.describe(last.center)].join("|"));
    Assert.areEqual(String.empty, this.output.text);
  }

  @TestMethod
  @TestData("read")
  @TestData("dismissed")
  @TestData("saved")
  public async keepsNothingForTheNextStartOnceThePersonReadTheNoticeOrTheSettingWasSaved(end: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using settings = await SettingsFixture.createAsync(UnsavedSettingsRecordTests.DEFINITIONS);
    const { center, unsaved, record } = this.start(folder.path, settings.service);
    unsaved.add(settings.service.define(UnsavedSettingsRecordTests.MODE.name), UnsavedSettingsRecordTests.MODE);

    if (end === "read")
      center.markAllRead();
    else if (end === "dismissed")
      center.clearFinished();
    else
      unsaved.remove(UnsavedSettingsRecordTests.MODE);
    await record.saveAsync();

    Assert.areEqual(String.empty, (await readdir(folder.path)).join());
  }

  @TestMethod
  public async saysNothingOfASettingTheAppNoLongerHasOrOfARecordItCannotRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using settings = await SettingsFixture.createAsync(UnsavedSettingsRecordTests.DEFINITIONS);
    const file = path.join(folder.path, "unsaved-settings.json");
    const seen: string[] = [];

    for (const text of ["{\"settings\":[{\"key\":{\"name\":\"desktop.gone\"},\"savedValue\":\"0\"}]}", "{\"settings\":[{\"name\":\"desktop.mode\"}]}", "{"]) {
      await writeFile(file, text);
      seen.push(await this.tellAsync(folder.path, settings.service));
    }
    await mkdir(file);
    seen.push(await this.tellAsync(folder.path, settings.service));

    Assert.areEqual(["0 1 ", "0 1 ", "0 1 ", "0 1 unsaved-settings.json"].join("|"), seen.join("|"));
  }

  @TestMethod
  public async logsWhyItCouldNotKeepTheSettingsAndLetsTheStopGoOn(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using settings = await SettingsFixture.createAsync(UnsavedSettingsRecordTests.DEFINITIONS);
    const { unsaved, record } = this.start(path.join(folder.path, "missing"), settings.service);
    unsaved.add(settings.service.define(UnsavedSettingsRecordTests.MODE.name), UnsavedSettingsRecordTests.MODE);

    await record.saveAsync();

    Assert.isTrue(this.output.text.startsWith("The settings that couldn't be saved could not be kept in ") && this.output.text.includes("ENOENT"), this.output.text);
  }

  private async tellAsync(folder: string, service: SettingsService): Promise<string> {
    const before = this.output.text.length;
    const { center, record } = this.start(folder, service);
    await record.tellAsync();
    const lines = this.output.text.slice(before).split("\n").filter(t => t.startsWith("Settings that couldn't be saved at the last stop, kept in "));
    return `${center.list.notifications.length} ${lines.length} ${(await readdir(folder)).join()}`;
  }

  private start(folder: string, service: SettingsService): StartedRecord {
    return new StartedRecord(folder, service, this.output);
  }

  private static describe(center: NotificationCenter): string {
    return center.list.notifications.map(t => `${t.post.title}: ${String(t.post.text)}`).join("|");
  }

  private static define(name: string, locality: SettingLocality): SettingDefinition {
    return new SettingDefinition(QualifiedName.parse(`desktop.${name}`), `The ${name}`, "Changes it.", SettingType.boolean(), false, locality, [], "Appearance", "Window");
  }
}
