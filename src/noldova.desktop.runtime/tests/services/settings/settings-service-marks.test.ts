/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingDefinition, SettingKey, SettingLocality, SettingScope, SettingType, SettingValue } from "@noldova/desktop.protocol";
import { SettingsService } from "@noldova/desktop.runtime";

import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class SettingsServiceMarksTests {
  private static readonly KEEP: QualifiedName = QualifiedName.parse("notes.keep");
  private static readonly REMOTE: QualifiedName = QualifiedName.parse("notes.keepRemote");
  private static readonly FOLDER: QualifiedName = QualifiedName.parse("notes.folder");
  private static readonly IGNORED: QualifiedName = QualifiedName.parse("notes.ignored");
  private static readonly KEYS: QualifiedName = QualifiedName.parse("notes.keys");
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly KEY: SettingKey = new SettingKey(SettingsServiceMarksTests.KEEP);
  private static readonly DEFINITIONS: readonly SettingDefinition[] = [
    new SettingDefinition(SettingsServiceMarksTests.KEEP, "Keep", "Keeps the notes.", SettingType.boolean(), true, SettingLocality.Shared, [SettingsServiceMarksTests.FOLDER], "Notes", "Keeping"),
    new SettingDefinition(SettingsServiceMarksTests.REMOTE, "Keep remote", "Keeps remote notes.", SettingType.boolean(), false, SettingLocality.Device, [], "Notes", "Keeping"),
    new SettingDefinition(SettingsServiceMarksTests.IGNORED, "Ignored", "Lists the patterns to leave out.", SettingType.list(20, false, [";", "\n"]), ["*.tmp"], SettingLocality.Shared, [], "Notes", "Keeping"),
    new SettingDefinition(SettingsServiceMarksTests.KEYS, "Keys", "Binds keys.", SettingType.keyBindings(), {}, SettingLocality.Shared, [], "Notes", "Keeping")
  ];

  @TestMethod
  public async givesANewMarkWithEachSavedChangeToAnotherValueOnly(): Promise<void> {
    await using settings = await SettingsServiceMarksTests.createAsync();
    const marks = [SettingsServiceMarksTests.mark(settings.service)];

    await settings.service.reset(SettingsServiceMarksTests.KEY);
    marks.push(SettingsServiceMarksTests.mark(settings.service));
    await SettingsServiceMarksTests.write(settings, true);
    marks.push(SettingsServiceMarksTests.mark(settings.service));
    await SettingsServiceMarksTests.write(settings, false);
    marks.push(SettingsServiceMarksTests.mark(settings.service));
    await SettingsServiceMarksTests.write(settings, false);
    marks.push(SettingsServiceMarksTests.mark(settings.service));
    await settings.service.reset(SettingsServiceMarksTests.KEY);
    marks.push(SettingsServiceMarksTests.mark(settings.service));
    const later = new SettingsService(settings.database, SettingsServiceMarksTests.DEFINITIONS, settings.diagnostics);
    marks.push(SettingsServiceMarksTests.mark(later));

    Assert.areEqual("0,0,0,1,1,2,2", SettingsServiceMarksTests.number(marks));
    Assert.isTrue(later.readSaved(SettingsServiceMarksTests.KEEP).value === true);
    Assert.isFalse(later.snapshot(null).entries.some(t => t.isSet));
  }

  @TestMethod
  public async bringsValueAndMarkTogetherForEachOutcomeOfTwoWaitingChanges(): Promise<void> {
    const outcomes: string[] = [];
    for (const [times, after] of [[0, 0], [1, 1], [1, 0], [2, 0]] as const) {
      using held = new HeldWriterFixture();
      await using settings = await SettingsServiceMarksTests.createAsync();
      await SettingsServiceMarksTests.write(settings, false);
      await SettingsServiceMarksTests.write(settings, true);
      const before = settings.service.readSaved(SettingsServiceMarksTests.KEEP);
      const ended: string[] = [];
      settings.service.onSaved(t => {
        const { value, isSaving } = settings.service.readSaved(t.name);
        ended.push(`${String(value)} ${String(isSaving)}`);
      });
      held.hold();
      held.fail(times, after);

      const saves = [SettingsServiceMarksTests.write(settings, false), SettingsServiceMarksTests.write(settings, true)];
      const waiting = settings.service.readSaved(SettingsServiceMarksTests.KEEP);
      held.release();
      await Promise.all(saves);

      const saved = settings.service.readSaved(SettingsServiceMarksTests.KEEP);
      Assert.areEqual(`true,${before.mark},true`, `${String(waiting.value)},${waiting.mark},${String(waiting.isSaving)}`);
      Assert.areEqual(2, ended.length);
      Assert.isTrue(ended[1]?.endsWith("false") === true, ended.join());
      outcomes.push(`${String(saved.value)} ${saved.mark === before.mark ? "same" : "new"} ${String(saved.isSaving)}`);
    }

    Assert.areEqual("true new false|false new false|true same false|true same false", outcomes.join("|"));
  }

  @TestMethod
  public async saysThatASaveIsOutstandingUntilTheLastOneEnded(): Promise<void> {
    for (const failures of [0, 1]) {
      using held = new HeldWriterFixture();
      await using settings = await SettingsServiceMarksTests.createAsync();
      const ended: boolean[] = [];
      settings.service.onSaved(t => ended.push(settings.service.readSaved(t.name).isSaving));
      held.hold(1);
      held.fail(failures);

      const saves = [SettingsServiceMarksTests.write(settings, false), SettingsServiceMarksTests.write(settings, true)];
      Assert.isTrue(await WaitFixture.untilAsync(() => ended.length > 0, SettingsServiceMarksTests.WAIT_LIMIT_MILLISECONDS, 1));
      const first = ended.join();
      held.release();
      await Promise.all(saves);

      Assert.areEqual("true|true,false", `${first}|${ended.join()}`, String(failures));
    }
  }

  @TestMethod
  public async keepsTheMarkWhenTheSavedTextDiffersButTheValueDoesnt(): Promise<void> {
    const { IGNORED, KEEP, KEYS } = SettingsServiceMarksTests;
    const cases = [
      [IGNORED, "\" *.log; dist\\nbuild ;\"", ["*.log", "dist", "build"], ["dist", "*.log", "build"]],
      [KEYS, "{\"notes.open\":\"Mod+K\",\"notes.close\":\"Mod+Shift+Period\"}", { "notes.close": "Mod+Shift+Period", "notes.open": "Mod+K" }, { "notes.close": "Mod+Shift+Period" }],
      [KEEP, "7", null, false],
      [KEEP, "7", true, false],
      [KEEP, "true", null, false]
    ] as const;
    for (const [name, text, same, other] of cases) {
      await using settings = await SettingsServiceMarksTests.createAsync();
      const key = new SettingKey(name);
      settings.database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES (?, '', '', '', ?)", name.text, text);
      settings.database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES (?, 'desktop.mark', '', '', 'm1')", name.text);
      const service = new SettingsService(settings.database, SettingsServiceMarksTests.DEFINITIONS, settings.diagnostics);

      await (Object.isNull(same) ? service.reset(key) : service.write(new SettingValue(key, same)));
      const unchanged = service.readSaved(name).mark;
      await service.write(new SettingValue(key, other));
      const changed = service.readSaved(name);

      Assert.areEqual("m1", unchanged, `${name.text} ${text}`);
      Assert.isTrue(!Object.isNull(changed.mark) && changed.mark !== "m1", `${name.text} ${text}`);
      Assert.areEqual(JSON.stringify(other), JSON.stringify(changed.value));
    }
  }

  @TestMethod
  public async marksShortcutsOfOneAndOfTwoPressesAsOneValue(): Promise<void> {
    const { KEYS } = SettingsServiceMarksTests;
    await using settings = await SettingsServiceMarksTests.createAsync();
    const key = new SettingKey(KEYS);
    const marks: (string | null)[] = [];
    const values: string[] = [];
    const note = (): void => {
      const saved = settings.service.readSaved(KEYS);
      marks.push(saved.mark);
      values.push(JSON.stringify(saved.value));
    };

    await settings.service.write(new SettingValue(key, { "notes.open": "Mod+K" }));
    note();
    await settings.service.write(new SettingValue(key, { "notes.open": "Mod+E N" }));
    note();
    await settings.service.write(new SettingValue(key, { "notes.open": "Mod+E N" }));
    note();
    await settings.service.write(new SettingValue(key, { "notes.open": "Mod+E D" }));
    note();
    await settings.service.reset(key);
    note();
    await settings.service.reset(key);
    note();

    Assert.areEqual("0,1,1,2,3,3", SettingsServiceMarksTests.number(marks));
    Assert.areEqual('{"notes.open":"Mod+K"} {"notes.open":"Mod+E N"} {"notes.open":"Mod+E N"} {"notes.open":"Mod+E D"} {} {}', values.join(" "));
  }

  @TestMethod
  public async comparesAWaitingSaveWithTheValueInTheDatabaseWhenItsTurnComes(): Promise<void> {
    const key = new SettingKey(SettingsServiceMarksTests.KEYS);
    const [first, reversed, other] = [{ "notes.open": "Mod+K", "notes.close": "Mod+Shift+Period" }, { "notes.close": "Mod+Shift+Period", "notes.open": "Mod+K" }, { "notes.open": "Mod+Shift+K" }];
    const outcomes: string[] = [];
    for (const failures of [0, 1]) {
      using held = new HeldWriterFixture();
      await using settings = await SettingsServiceMarksTests.createAsync();
      await settings.service.write(new SettingValue(key, first));
      const before = settings.service.readSaved(key.name).mark;
      held.hold();
      held.fail(failures);
      const saves = [other, reversed, first].map(t => settings.service.write(new SettingValue(key, t)));
      held.release();
      await Promise.all(saves);
      const after = settings.service.readSaved(key.name).mark;
      await settings.service.write(new SettingValue(key, reversed));
      outcomes.push(`${String(after === before)} ${String(settings.service.readSaved(key.name).mark === after)}`);
    }

    Assert.areEqual("false true|true true", outcomes.join("|"));
  }

  @TestMethod
  public async givesWhatTheDatabaseHoldsWhenTheWriterEndedBetweenItsCommitAndItsAnswer(): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsServiceMarksTests.createAsync();
    const states: string[] = [];
    settings.service.onSaved(t => {
      const { value, mark, isSaving } = settings.service.readSaved(t.name);
      states.push(`${String(value)} ${String(Object.isNull(mark))} ${String(isSaving)}`);
    });
    held.endAfterCommit();

    const failure = await SettingsServiceMarksTests.write(settings, false);

    Assert.isNotNull(failure);
    Assert.areEqual("false false false", states.join("|"));
  }

  @TestMethod
  public async comparesTheNextSaveWithWhatACommitWhoseAnswerWasLostLeft(): Promise<void> {
    const key = new SettingKey(SettingsServiceMarksTests.KEYS);
    for (const [first, reversed, other] of [
      [{ "notes.open": "Mod+K", "notes.close": "Mod+Shift+Period" }, { "notes.close": "Mod+Shift+Period", "notes.open": "Mod+K" }, { "notes.close": "Mod+Shift+Period", "notes.open": "Mod+Shift+K" }],
      [{ "notes.open": "Mod+E N", "notes.close": "Mod+E D" }, { "notes.close": "Mod+E D", "notes.open": "Mod+E N" }, { "notes.close": "Mod+E D", "notes.open": "Mod+E M" }]
    ]) {
      using held = new HeldWriterFixture();
      await using settings = await SettingsServiceMarksTests.createAsync();
      held.endAfterCommit();
      const failure = await settings.service.write(new SettingValue(key, first!));
      const marks = [settings.service.readSaved(key.name).mark];
      for (const value of [reversed!, other!]) {
        await settings.service.write(new SettingValue(key, value));
        marks.push(settings.service.readSaved(key.name).mark);
      }

      Assert.isNotNull(failure);
      Assert.isNotNull(marks[0]);
      Assert.areEqual("0,0,1", SettingsServiceMarksTests.number(marks), JSON.stringify(first));
    }
  }

  @TestMethod
  public async givesTheFailureOfASaveWhenTheSavedValueCantBeReadEither(): Promise<void> {
    await using settings = await SettingsServiceMarksTests.createAsync();
    settings.database.run("DROP TABLE setting_values");

    Assert.isNotNull(await SettingsServiceMarksTests.write(settings, false));
  }

  @TestMethod
  public async keepsAMarkOfItsOwnForEachDeviceAndNoneWithoutOneOrForAFixedSetting(): Promise<void> {
    await using settings = await SettingsServiceMarksTests.createAsync();
    for (const device of ["d1", "d2"])
      await settings.service.write(new SettingValue(new SettingKey(SettingsServiceMarksTests.REMOTE, null, device), true));
    await SettingsServiceMarksTests.write(settings, false);
    const fixed = new SettingsService(settings.database, SettingsServiceMarksTests.DEFINITIONS, settings.diagnostics, [], [SettingsServiceMarksTests.KEEP]);

    const [first, second, other] = ["d1", "d2", "d3"].map(t => settings.service.readSaved(SettingsServiceMarksTests.REMOTE, t));
    const none = [settings.service.readSaved(SettingsServiceMarksTests.REMOTE), fixed.readSaved(SettingsServiceMarksTests.KEEP), other];

    Assert.isTrue(first?.value === true && second?.value === true && !Object.isNull(first.mark) && !Object.isNull(second.mark) && first.mark !== second.mark);
    Assert.areEqual("false null,true null,false null", none.map(t => `${String(t?.value)} ${String(t?.mark)}`).join(","));
    Assert.areEqual(2, settings.service.readDevices(SettingsServiceMarksTests.REMOTE).size);
  }

  @TestMethod
  public async marksNoValueOfAScopeObject(): Promise<void> {
    await using settings = await SettingsServiceMarksTests.createAsync();
    const scope = new SettingScope(SettingsServiceMarksTests.FOLDER, "f1");

    await settings.service.write(new SettingValue(new SettingKey(SettingsServiceMarksTests.KEEP, scope), false));
    const before = settings.service.readSaved(SettingsServiceMarksTests.KEEP);
    await SettingsServiceMarksTests.write(settings, false);
    const marked = SettingsServiceMarksTests.mark(settings.service);
    await settings.service.removeScope(scope);

    Assert.areEqual("true null false", `${String(before.value)} ${String(before.mark)} ${String(before.isSaving)}`);
    Assert.areEqual(marked, SettingsServiceMarksTests.mark(settings.service));
  }

  @TestMethod
  public async givesTheDefaultForASavedValueTheSettingDoesntAccept(): Promise<void> {
    await using settings = await SettingsServiceMarksTests.createAsync();
    settings.database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('notes.keep', '', '', '', '7')");

    Assert.isTrue(settings.service.readSaved(SettingsServiceMarksTests.KEEP).value === true);
  }

  @TestMethod
  public async savesAndTellsTheOtherListenersWhenOneThrowsUntilTheyAreWithdrawn(): Promise<void> {
    await using settings = await SettingsServiceMarksTests.createAsync();
    const heard: string[] = [];
    settings.service.onSaved(() => {
      throw new Error("broken");
    });
    const second = settings.service.onSaved(t => heard.push(t.name.text));

    const failure = await SettingsServiceMarksTests.write(settings, false);
    second[Symbol.dispose]();
    await SettingsServiceMarksTests.write(settings, true);

    Assert.isNull(failure);
    Assert.areEqual("notes.keep", heard.join(","));
    Assert.isTrue(settings.diagnostics.text.includes("broken"), settings.diagnostics.text);
  }

  private static createAsync(): Promise<SettingsFixture> {
    return SettingsFixture.createAsync(SettingsServiceMarksTests.DEFINITIONS);
  }

  private static write(settings: SettingsFixture, value: boolean): Promise<string | null> {
    return settings.service.write(new SettingValue(SettingsServiceMarksTests.KEY, value));
  }

  private static mark(service: SettingsService): string | null {
    return service.readSaved(SettingsServiceMarksTests.KEEP).mark;
  }

  private static number(marks: readonly (string | null)[]): string {
    const distinct = [...new Set(marks)];
    return marks.map(t => distinct.indexOf(t)).join(",");
  }
}
