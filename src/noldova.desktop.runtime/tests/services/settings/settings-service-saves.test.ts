/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, type SettingChange, SettingDefinition, SettingKey, SettingLocality, SettingScope, SettingType, SettingValue } from "@noldova/desktop.protocol";
import { SettingsService } from "@noldova/desktop.runtime";

import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class SettingsServiceSavesTests {
  private static readonly COLOR: QualifiedName = QualifiedName.parse("chat.color");
  private static readonly CONVERSATION: QualifiedName = QualifiedName.parse("chat.conversation");
  private static readonly PROJECT: QualifiedName = QualifiedName.parse("chat.project");
  private static readonly KEY: SettingKey = new SettingKey(SettingsServiceSavesTests.COLOR);
  private static readonly DEFINITIONS: readonly SettingDefinition[] = [
    new SettingDefinition(SettingsServiceSavesTests.COLOR, "Color", "Picks the color.", SettingType.text(20), "gray", SettingLocality.Shared,
      [SettingsServiceSavesTests.CONVERSATION, SettingsServiceSavesTests.PROJECT], "Chat", "Look")
  ];

  @TestMethod
  public async revertsBothShortcutRowsBeforeReportingOneFailedSave(): Promise<void> {
    using held = new HeldWriterFixture();
    const name = QualifiedName.parse("desktop.keyBindings");
    const definition = new SettingDefinition(name, "Keys", "Binds keys.", SettingType.keyBindings(), {}, SettingLocality.Shared, [], "Keyboard", "Keys");
    await using settings = await SettingsFixture.createAsync([definition]);
    const key = new SettingKey(name);
    const original = { "notes.edit": "Mod+E D" };
    await settings.service.write(new SettingValue(key, { "notes.edit": "F6" }));
    await settings.service.write(new SettingValue(key, original));
    const changes: string[] = [];
    settings.service.onChanged(t => changes.push(JSON.stringify(t.value)));
    held.fail(1);
    const changed = { "notes.edit": "F8" };
    const failure = await settings.service.write(new SettingValue(key, changed));
    Assert.areEqual(HeldWriterFixture.REASON, failure);
    Assert.areEqual(JSON.stringify(changed) + "," + JSON.stringify(original), changes.join(","));
    Assert.areEqual(JSON.stringify(original), JSON.stringify(settings.service.read(key)));
    Assert.areEqual(JSON.stringify(original), JSON.stringify(new SettingsService(settings.database, [definition], settings.diagnostics).read(key)));
  }

  @TestMethod
  public async isInEffectAtOnceAndAnswersOnlyOnceTheValueIsOnTheDisk(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    held.hold();

    const saving = SettingsServiceSavesTests.write(settings, "red");
    const isHeld = await held.waitUntilHeldAsync();
    const during = [settings.service.read(SettingsServiceSavesTests.KEY), await WaitFixture.isPendingAsync(saving), SettingsServiceSavesTests.readStored(settings)];
    held.release();
    const failure = await saving;

    Assert.isTrue(isHeld);
    Assert.areEqual("red,true,", during.join(","));
    Assert.isNull(failure);
    Assert.areEqual(2, held.synchronous);
    Assert.areEqual("\"red\"", SettingsServiceSavesTests.readStored(settings));
  }

  @TestMethod
  public async bringsBackTheLastSavedValueAndTellsTheListenersWhenAValueCantBeSaved(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    await SettingsServiceSavesTests.write(settings, "red");
    const changes = SettingsServiceSavesTests.follow(settings);
    held.fail(2);

    const written = await SettingsServiceSavesTests.write(settings, "blue");
    const reset = await settings.service.reset(SettingsServiceSavesTests.KEY);

    Assert.areEqual(`${HeldWriterFixture.REASON},${HeldWriterFixture.REASON}`, `${written},${reset}`);
    Assert.areEqual("blue/true,red/true,gray/false,red/true", changes.join(","));
    Assert.areEqual("red", settings.service.read(SettingsServiceSavesTests.KEY));
    Assert.areEqual(2, settings.diagnostics.text.split("\n").filter(t => t.includes("chat.color") && t.includes(HeldWriterFixture.REASON)).length, settings.diagnostics.text);
  }

  @TestMethod
  public async tellsThatASettingIsSavedOnlyAfterEveryChangeOfItIsSavedOrBackAndAtOnceForOneThatIsNotChanging(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    await settings.service.whenSavedAsync(SettingsServiceSavesTests.COLOR);
    held.hold();

    const first = SettingsServiceSavesTests.write(settings, "red");
    const saved = settings.service.whenSavedAsync(SettingsServiceSavesTests.COLOR).then(() => String(settings.service.read(SettingsServiceSavesTests.KEY)));
    const isHeld = await held.waitUntilHeldAsync();
    const second = SettingsServiceSavesTests.write(settings, "blue");
    await settings.service.whenSavedAsync(SettingsServiceSavesTests.PROJECT);
    const isPending = await WaitFixture.isPendingAsync(saved);
    held.fail(1, 1);
    held.release();

    Assert.areEqual("true,true", [isHeld, isPending].join(","));
    Assert.areEqual(`red,,${HeldWriterFixture.REASON}`, [await saved, await first, await second].join(","));
  }

  @TestMethod
  public async bringsBackTheDefaultWhenTheFirstValueCantBeSaved(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    const changes = SettingsServiceSavesTests.follow(settings);
    held.fail(1);

    await SettingsServiceSavesTests.write(settings, "blue");

    Assert.areEqual("blue/true,gray/false", changes.join(","));
    Assert.areEqual("gray", settings.service.read(SettingsServiceSavesTests.KEY));
  }

  @TestMethod
  public async savesTwoChangesOfOneSettingInTheirOrder(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    held.hold();

    const first = [SettingsServiceSavesTests.write(settings, "red"), SettingsServiceSavesTests.write(settings, "blue")];
    held.release();
    await Promise.all(first);
    const written = SettingsServiceSavesTests.readStored(settings);
    held.hold();
    const second = [SettingsServiceSavesTests.write(settings, "green"), settings.service.reset(SettingsServiceSavesTests.KEY)];
    held.release();
    await Promise.all(second);

    Assert.areEqual("\"blue\"", written);
    Assert.areEqual(String.empty, SettingsServiceSavesTests.readStored(settings));
    Assert.areEqual("gray", settings.service.read(SettingsServiceSavesTests.KEY));
  }

  @TestMethod
  public async keepsALaterValueWhenAnEarlierOneCantBeSavedAndTheEarlierWhenTheLaterCant(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    const changes = SettingsServiceSavesTests.follow(settings);
    held.fail(1);

    await Promise.all([SettingsServiceSavesTests.write(settings, "red"), SettingsServiceSavesTests.write(settings, "blue")]);
    const later = settings.service.read(SettingsServiceSavesTests.KEY);
    held.fail(1, 1);
    await Promise.all([SettingsServiceSavesTests.write(settings, "green"), SettingsServiceSavesTests.write(settings, "black")]);

    Assert.areEqual("blue", later);
    Assert.areEqual("red/true,blue/true,green/true,black/true,green/true", changes.join(","));
    Assert.areEqual("green", settings.service.read(SettingsServiceSavesTests.KEY));
    Assert.areEqual("\"green\"", SettingsServiceSavesTests.readStored(settings));
  }

  @TestMethod
  public async removesAScopeAndSavesALaterValueOfItInTheirOrder(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    const conversation = new SettingScope(SettingsServiceSavesTests.CONVERSATION, "c1");
    const key = new SettingKey(SettingsServiceSavesTests.COLOR, conversation);
    await settings.service.write(new SettingValue(key, "red"));
    held.hold();

    const saves = [settings.service.removeScope(conversation), settings.service.write(new SettingValue(key, "blue"))];
    held.release();
    await Promise.all(saves);

    Assert.areEqual("blue", settings.service.read(key));
    Assert.areEqual("\"blue\"", SettingsServiceSavesTests.readStored(settings));
  }

  @TestMethod
  public async bringsBackAScopesValuesAndItsParentWhenItsRemovalOrANewParentCantBeSaved(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    const conversation = new SettingScope(SettingsServiceSavesTests.CONVERSATION, "c1");
    const project = new SettingScope(SettingsServiceSavesTests.PROJECT, "p1");
    const own = new SettingKey(SettingsServiceSavesTests.COLOR, conversation);
    await settings.service.setScopeParent(conversation, project);
    await settings.service.write(new SettingValue(new SettingKey(SettingsServiceSavesTests.COLOR, project), "red"));
    await settings.service.write(new SettingValue(own, "blue"));
    held.fail(1);

    const removal = settings.service.removeScope(conversation);
    const during = settings.service.read(own);
    const failure = await removal;
    const after = settings.service.read(own);
    await settings.service.reset(own);
    held.fail(1);
    const release = settings.service.setScopeParent(conversation, null);
    const released = settings.service.read(own);
    await release;

    Assert.areEqual(`gray ${HeldWriterFixture.REASON} blue gray red`, [during, failure, after, released, settings.service.read(own)].join(" "));
    Assert.areEqual(2, settings.diagnostics.text.split("\n").filter(t => t.includes("c1") && t.includes(HeldWriterFixture.REASON)).length, settings.diagnostics.text);
  }

  @TestMethod
  public async logsAListenerThatFailsWhenTheLastSavedValueIsBack(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceSavesTests.createAsync();
    settings.service.onChanged(t => {
      if (!t.isSet)
        throw new Error("The view is gone.");
    });
    held.fail(1);

    const failure = await SettingsServiceSavesTests.write(settings, "blue");

    Assert.areEqual(HeldWriterFixture.REASON, failure);
    Assert.isTrue(settings.diagnostics.text.includes("The view is gone."), settings.diagnostics.text);
  }

  @TestMethod
  public async startsWithoutATableItCantReadAndReadsItOnceItCan(): Promise<void> {
    await using settings = await SettingsServiceSavesTests.createAsync();
    await SettingsServiceSavesTests.write(settings, "red");
    settings.database.run("ALTER TABLE setting_values RENAME TO away");

    const service = new SettingsService(settings.database, SettingsServiceSavesTests.DEFINITIONS, settings.diagnostics);
    const failure = Assert.throws(() => service.read(SettingsServiceSavesTests.KEY), Error);
    settings.database.run("ALTER TABLE away RENAME TO setting_values");

    Assert.areEqual("no such table: setting_values", failure.message);
    Assert.isTrue(settings.diagnostics.text.includes("no such table: setting_values"), settings.diagnostics.text);
    Assert.areEqual("red", service.read(SettingsServiceSavesTests.KEY));
  }

  private static createAsync(): Promise<SettingsFixture> {
    return SettingsFixture.createAsync(SettingsServiceSavesTests.DEFINITIONS);
  }

  private static write(settings: SettingsFixture, value: string): Promise<string | null> {
    return settings.service.write(new SettingValue(SettingsServiceSavesTests.KEY, value));
  }

  private static follow(settings: SettingsFixture): string[] {
    const changes: string[] = [];
    settings.service.onChanged((t: SettingChange) => changes.push(`${String(t.value)}/${String(t.isSet)}`));
    return changes;
  }

  private static readStored(settings: SettingsFixture): string {
    return settings.database.readAll("SELECT value FROM setting_values").map(t => String(t["value"])).join(",");
  }
}
