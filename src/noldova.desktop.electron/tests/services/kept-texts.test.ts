/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm } from "node:fs/promises";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";

import { JsonException, type JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DeviceFileStore, type IDeviceFileStore, KeptModuleText, KeptTexts, OpenWindow } from "@noldova/desktop.electron";
import { KeptText } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { FailingFileCallFixture } from "../fixtures/failing-file-call.fixture.js";
import { FakeCloseGuard } from "../fixtures/fake-close-guard.fixture.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";

class KeptTextsFixture {
  public readonly store: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly logged: string[] = [];
  public readonly told: OpenWindow[] = [];
  public readonly closed: string[] = [];
  public readonly open: OpenWindow = KeptTextsFixture.openWindow("main");
  public readonly texts: KeptTexts;

  public constructor(store: IDeviceFileStore | null = null) {
    this.texts = new KeptTexts(store ?? this.store, t => this.logged.push(t), t => this.told.push(t), t => !this.closed.includes(t));
    this.open.coordinator.setUnsavedText(true);
  }

  public keepAsync(...kept: readonly KeptModuleText[]): Promise<boolean> {
    return this.texts.keepAsync(this.open, kept.map(t => t.toJson()), true);
  }

  public async readAsync(moduleId: string, open: OpenWindow = this.open): Promise<string> {
    return (await this.texts.readAsync(open, moduleId)).map(t => KeptText.fromJson(t).text).join(",");
  }

  public static openWindow(key: string): OpenWindow {
    return new OpenWindow(new FakeMainProcessWindow({}, 1), new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux", false, key);
  }

  public static of(moduleId: string, key: string, text: string): KeptModuleText {
    return new KeptModuleText(moduleId, new KeptText(key, `Your ${key}`, text), "main");
  }
}

@TestClass
export class KeptTextsTests {
  @TestMethod
  public async keepsTheTextsOfEachModuleApartAndTheNewestUnderAKey(): Promise<void> {
    const fixture = new KeptTextsFixture();

    const kept = [await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "One"), KeptTextsFixture.of("chat", "plan", "Hello")),
      await fixture.keepAsync(KeptTextsFixture.of("notes", "list", "Milk"), KeptTextsFixture.of("notes", "plan", "Two"))];

    Assert.areEqual("true,true", kept.join(","));
    Assert.areEqual("Milk,Two | Hello | ", [await fixture.readAsync("notes"), await fixture.readAsync("chat"), await fixture.readAsync("clock")].join(" | "));
    Assert.areEqual("Your list,Your plan true", `${fixture.open.coordinator.kept.map(t => t.text.name).join(",")} ${fixture.open.coordinator.hasUnsavedText && !fixture.open.coordinator.losesText}`);
    Assert.areEqual(2, fixture.told.filter(t => t === fixture.open).length);
    Assert.areEqual("Milk,Two", (await new KeptTexts(fixture.store, () => undefined, () => undefined, () => false).readAsync(fixture.open, "notes")).map(t => String(t["text"])).join(","));
  }

  @TestMethod
  public async removesATextItsModuleSavedAndTheFileWithTheLastOne(): Promise<void> {
    const fixture = new KeptTextsFixture();
    await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "One"), KeptTextsFixture.of("chat", "plan", "Hello"));

    const unknown = await fixture.texts.forgetAsync(fixture.open, "notes", "list");
    const writes = fixture.store.writes.length;
    const first = await fixture.texts.forgetAsync(fixture.open, "notes", "plan");
    const left = `${await fixture.readAsync("notes")}|${await fixture.readAsync("chat")}|${fixture.open.coordinator.kept.length}|${fixture.store.deletes}`;
    const last = await fixture.texts.forgetAsync(fixture.open, "chat", "plan");

    Assert.areEqual("true,1,true,|Hello|1|0,true,1", [unknown, writes, first, left, last, fixture.store.deletes].join(","));
    Assert.isNull(fixture.store.kept);
  }

  @TestMethod
  public async answersNothingToAPageThatIsNotTrustedOrSendsSomethingElse(): Promise<void> {
    const fixture = new KeptTextsFixture();
    const plan = KeptTextsFixture.of("notes", "plan", "One").toJson();

    const answers = [await fixture.texts.keepAsync(null, [plan], true), await fixture.texts.keepAsync(fixture.open, [plan], "yes"),
      await fixture.texts.keepAsync(fixture.open, "plan", true), await fixture.texts.keepAsync(fixture.open, [plan, { module: "notes" }], true),
      await fixture.texts.keepAsync(fixture.open, [], true), await fixture.texts.forgetAsync(null, "notes", "plan"),
      await fixture.texts.forgetAsync(fixture.open, 1, "plan"), await fixture.texts.forgetAsync(fixture.open, "notes", null)];

    Assert.areEqual("false,false,false,false,false,false,false,false", answers.join(","));
    Assert.areEqual(0, (await fixture.texts.readAsync(null, "notes")).length);
    Assert.areEqual(0, fixture.store.reads + fixture.store.writes.length + fixture.told.length);
  }

  @TestMethod
  public async saysThatATextIsNotKeptWhenTheDeviceRefusesItAndKeepsWhatWasThere(): Promise<void> {
    const fixture = new KeptTextsFixture();
    await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "One"));
    fixture.store.writeFailure = new Error("ENOSPC: no space left on device");
    fixture.open.coordinator.setUnsavedText(true);

    const isKept = await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "Secret"));
    const text = await fixture.readAsync("notes");
    fixture.store.writeFailure = undefined;
    const isKeptThen = await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "Two"));

    Assert.areEqual("false,One,true,Two", [isKept, text, isKeptThen, await fixture.readAsync("notes")].join(","));
    Assert.areEqual("The unsaved texts kept on the device could not be changed: Error: ENOSPC: no space left on device", fixture.logged.join("\n"));
    Assert.areEqual(3, fixture.told.length);
  }

  @TestMethod
  public async callsNothingKeptAnyMoreOnceANewerTextCannotBeWrittenOrRead(): Promise<void> {
    const fixture = new KeptTextsFixture();
    const states: string[] = [];
    const note = (): number => states.push(`${fixture.open.coordinator.kept.length} ${fixture.open.coordinator.losesText}`);
    await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "One"));
    note();
    fixture.store.writeFailure = new Error("ENOSPC: no space left on device");
    await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "Two"));
    note();
    fixture.store.writeFailure = undefined;
    await fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "Three"));
    note();
    const isTaken = await fixture.texts.keepAsync(fixture.open, [], false);
    note();

    Assert.areEqual("1 false,0 true,1 false,0 true", states.join(","));
    Assert.areEqual("true Three 4", `${isTaken} ${await fixture.readAsync("notes")} ${fixture.told.length}`);
  }

  @TestMethod
  public async callsANamedDraftLostOnceItsTextCannotBeReadAnyMore(): Promise<void> {
    const fixture = new KeptTextsFixture();
    const plan = KeptTextsFixture.of("notes", "plan", "One").toJson();
    await fixture.texts.keepAsync(fixture.open, [plan], true, ["1 1"]);
    const before = fixture.open.coordinator.losesText;

    const isKept = await fixture.texts.keepAsync(fixture.open, [{ module: "notes" }], true, ["1 2"]);

    Assert.areEqual("false false 1 2", `${before} ${isKept} ${fixture.open.coordinator.unacceptedLosses.join(",")}`);
  }

  @TestMethod
  public async keepsTheTextsOfTwoWindowsUnderOneKeyApartAndGivesThoseOfAClosedOneToTheOther(): Promise<void> {
    const fixture = new KeptTextsFixture();
    const other = KeptTextsFixture.openWindow("w2");
    const plan = (text: string): JsonObject => KeptTextsFixture.of("notes", "plan", text).toJson();
    await fixture.texts.keepAsync(fixture.open, [plan("Mine")], true);
    await fixture.texts.keepAsync(other, [plan("Theirs")], true);
    const apart = `${await fixture.readAsync("notes")}|${await fixture.readAsync("notes", other)}`;

    await fixture.texts.forgetAsync(fixture.open, "notes", "plan");
    const left = `${await fixture.readAsync("notes")}|${await fixture.readAsync("notes", other)}`;
    await fixture.texts.keepAsync(fixture.open, [plan("Mine again")], true);
    fixture.closed.push("w2");
    const both = await fixture.readAsync("notes");
    await fixture.texts.forgetAsync(fixture.open, "notes", "plan");

    Assert.areEqual("Mine|Theirs,|Theirs,Theirs,Mine again", [apart, left, both].join(","));
    Assert.isNull(fixture.store.kept);
  }

  @TestMethod
  public async leavesTheTextOfAClosedWindowUntilTheWindowThatForgetsItsKeyHasReadIt(): Promise<void> {
    const fixture = new KeptTextsFixture();
    const other = KeptTextsFixture.openWindow("w2");
    const plan = (text: string): JsonObject => KeptTextsFixture.of("notes", "plan", text).toJson();
    await fixture.texts.keepAsync(fixture.open, [plan("Mine")], true);
    await fixture.texts.keepAsync(other, [plan("Theirs")], true);
    fixture.closed.push("w2");

    await fixture.texts.forgetAsync(fixture.open, "notes", "plan");
    await fixture.readAsync("clock");
    await fixture.texts.forgetAsync(fixture.open, "notes", "plan");
    const left = await fixture.readAsync("notes");
    await fixture.readAsync("chat");
    await fixture.texts.forgetAsync(fixture.open, "notes", "plan");

    Assert.areEqual("Theirs", left);
    Assert.isNull(fixture.store.kept);
  }

  @TestMethod
  public async keepsAHundredTextsAtMost(): Promise<void> {
    const fixture = new KeptTextsFixture();
    const many = Array.from({ length: 100 }, (_, t) => KeptTextsFixture.of("notes", `n${t}`, "One"));

    const answers = [await fixture.keepAsync(...many), await fixture.keepAsync(KeptTextsFixture.of("chat", "plan", "Hello")), await fixture.keepAsync(...many.slice(0, 1))];

    Assert.areEqual("true,false,true", answers.join(","));
    Assert.areEqual("A module's unsaved texts were not kept on the device, since too many are kept there already.", fixture.logged.join("\n"));
  }

  @TestMethod
  public async startsAgainFromADamagedFileButNotFromOneItCannotReadNow(): Promise<void> {
    const damaged = new KeptTextsFixture();
    damaged.store.readFailure = new JsonException("Damaged", "$");
    const other = new KeptTextsFixture();
    other.store.kept = { texts: "none" };
    const busy = new KeptTextsFixture();
    busy.store.readFailure = new Error("EMFILE: too many open files");

    const answers = [await damaged.readAsync("notes"), await damaged.keepAsync(KeptTextsFixture.of("notes", "plan", "One")), await damaged.readAsync("notes"),
      await other.readAsync("notes"), await busy.readAsync("notes"), await busy.keepAsync(KeptTextsFixture.of("notes", "plan", "One")), busy.store.writes.length];

    Assert.areEqual(",true,One,,,false,0", answers.join(","));
    Assert.areEqual("The file with the unsaved texts kept on the device is damaged, so it counts as empty.", damaged.logged.join("\n"));
    Assert.areEqual(["The unsaved texts kept on the device could not be read: Error: EMFILE: too many open files",
      "The unsaved texts kept on the device could not be changed: Error: EMFILE: too many open files"].join("\n"), busy.logged.join("\n"));
  }

  @TestMethod
  @TestData(0, "true", "One,Two")
  @TestData(null, "false", "One")
  public async keepsTheTextsInTheFileWhenItsFirstReadsFail(failing: number | null, isKept: string, expected: string): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-kept-texts-");
    try {
      const file = join(folder, "kept-texts.json");
      const before = new KeptTextsFixture(new DeviceFileStore(folder, "kept-texts.json"));
      await before.keepAsync(KeptTextsFixture.of("notes", "plan", "One"));
      const started = new KeptTextsFixture(new DeviceFileStore(folder, "kept-texts.json"));

      const answer = await (async () => {
        using _looking = new FailingFileCallFixture("access", file, "EIO", failing);
        using _reading = new FailingFileCallFixture("readFile", file, "EIO", failing);
        return await started.keepAsync(KeptTextsFixture.of("notes", "list", "Two"));
      })();

      Assert.areEqual(isKept, String(answer));
      Assert.areEqual(expected, await started.readAsync("notes"));
      Assert.areEqual(expected, await new KeptTextsFixture(new DeviceFileStore(folder, "kept-texts.json")).readAsync("notes"));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async doesNotCallATextKeptWhenThePageReportedAnotherOneMeanwhile(): Promise<void> {
    const fixture = new KeptTextsFixture();
    const reading = Promise.withResolvers<JsonObject | null>();
    fixture.store.heldReads.push(reading.promise);

    const keeping = fixture.keepAsync(KeptTextsFixture.of("notes", "plan", "One"));
    await setImmediate();
    fixture.open.coordinator.setUnsavedText(true);
    reading.resolve(null);

    Assert.isTrue(await keeping);
    Assert.areEqual("0 true", `${fixture.open.coordinator.kept.length} ${fixture.open.coordinator.losesText}`);
  }
}
