/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

@TestClass
export class ModuleSavesTests {
  @TestMethod
  public async asksEveryOtherWindowToSaveTheModulesAndNamesTheWindowThatCouldNot(): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();
    second.setPageTitle("Plan — Noldova Desktop Sample");
    const failures = [{ title: "Notes", text: "The disk is full.", isKept: false, isSaving: true }];

    const saving = ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes", ["notes", "tasks"]);
    await Condition.waitAsync(() => ModuleSavesTests.requestsOf(second).length === 1);
    const request = ModuleSavesTests.requestsOf(second)[0];
    ModuleSavesTests.invoke(electron, second, "desktop:updateSaveAnswer", request?.[1], failures);

    Assert.areEqual(JSON.stringify([{ title: "Plan — Noldova Desktop Sample", failures }]), JSON.stringify(await saving));
    Assert.areEqual(JSON.stringify(["notes", "tasks"]), JSON.stringify(request?.[2]));
    Assert.areEqual(0, ModuleSavesTests.requestsOf(first).length);
  }

  @TestMethod
  public async asksNoWindowThatClosedOrHasNothingYetAndCountsOneThatClosesMeanwhileAsSaved(): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();
    ModuleSavesTests.invoke(electron, first, "desktop:windowAction", "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 3);
    const third = electron.windows[2];
    Assert.isDefined(third);

    const saving = ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes", ["notes"]);
    await Condition.waitAsync(() => ModuleSavesTests.requestsOf(second).length === 1);
    second.destroy();
    const saved = await saving;
    const alone = await ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes", ["notes"]);

    Assert.areEqual("[[],[]] [[]]", [saved, alone].map(t => JSON.stringify(ModuleSavesTests.failuresOf(t))).join(" "));
    Assert.areEqual(0, ModuleSavesTests.requestsOf(third).length);
  }

  @TestMethod
  public async answersNothingToAnotherSenderOrForModulesThatAreNoNames(): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();

    const refused = await Promise.all([
      electron.ipcMain.invoke("desktop:saveModules", { ...MainProcessStartFixture.trustedEvent("linux", first.id), senderFrame: null }, "notes", ["notes"]),
      ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes", "notes"),
      ModuleSavesTests.invoke(electron, first, "desktop:saveModules", 1, ["notes"]),
      ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes", ["notes", 1])
    ]);
    const isReleased = [
      electron.ipcMain.invoke("desktop:releaseModules", { ...MainProcessStartFixture.trustedEvent("linux", first.id), senderFrame: null }, "notes"),
      ModuleSavesTests.invoke(electron, first, "desktop:releaseModules", 1),
      ModuleSavesTests.invoke(electron, first, "desktop:releaseModules", "notes")
    ];

    Assert.areEqual("[null,null,null,null]", JSON.stringify(refused));
    Assert.areEqual("false,false,false", isReleased.join(","));
    Assert.areEqual("", ModuleSavesTests.heldOf(second));
    Assert.areEqual(0, ModuleSavesTests.requestsOf(second).length);
  }

  @TestMethod
  @TestData("release")
  @TestData("close")
  @TestData("leave")
  public async holdsTheModulesInEveryOtherWindowBeforeItAsksAndUntilTheWindowThatAskedLetsGoOrIsGone(end: string): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();
    electron.ipcMain.send("desktop:page", MainProcessStartFixture.trustedEvent("linux", first.id), "page");

    void ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes", ["notes", "tasks"]);
    void ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "clock", ["clock"]);
    await Condition.waitAsync(() => ModuleSavesTests.requestsOf(second).length === 2);
    const order = second.webContents.sent.map(t => t[0]).filter(t => t === "desktop:heldModules" || t === "desktop:updateSaveRequest").slice(0, 2);
    const held = [first, second].map(t => JSON.stringify(ModuleSavesTests.invoke(electron, t, "desktop:readHeldModules")));
    if (end === "release")
      Assert.areEqual(true, ModuleSavesTests.invoke(electron, first, "desktop:releaseModules", "notes"));
    else if (end === "close")
      first.destroy();
    else
      electron.ipcMain.send("desktop:page", MainProcessStartFixture.trustedEvent("linux", first.id), "next");

    Assert.areEqual("desktop:heldModules,desktop:updateSaveRequest", order.join(","));
    Assert.areEqual("[] [\"notes\",\"tasks\",\"clock\"]", held.join(" "));
    Assert.areEqual(end === "release" ? "notes,tasks|notes,tasks,clock|clock" : "notes,tasks|notes,tasks,clock|", ModuleSavesTests.heldOf(second));
  }

  @TestMethod
  @TestData("notes")
  @TestData("tasks")
  public async tellsTheWindowThatAskedOfATextThatAHeldModuleBeganAfterItsSaveUntilTheNextSave(moduleId: string): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();
    const isUnchanged = (): unknown => ModuleSavesTests.invoke(electron, first, "desktop:isHoldUnchanged", "notes");
    const note = (value: unknown, frame: object = {}): void => electron.ipcMain.send("desktop:noteHeldText", { ...MainProcessStartFixture.trustedEvent("linux", second.id), ...frame }, value);
    const answers = [isUnchanged()];

    for (const begun of [moduleId, null]) {
      const saving = ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes", ["notes", "tasks"]);
      ModuleSavesTests.invoke(electron, second, "desktop:updateSaveAnswer", ModuleSavesTests.requestsOf(second).at(-1)?.[1], []);
      await saving;
      note("clock");
      note(1);
      note(moduleId, { senderFrame: null });
      answers.push(isUnchanged());
      if (!Object.isNull(begun))
        note(begun);
      answers.push(isUnchanged());
    }
    answers.push(ModuleSavesTests.invoke(electron, second, "desktop:isHoldUnchanged", "notes"), ModuleSavesTests.invoke(electron, first, "desktop:isHoldUnchanged", 1));

    Assert.areEqual("false,true,false,true,true,false,false", answers.join(","));
  }

  private static async startAsync(): Promise<{ readonly electron: FakeElectron; readonly first: FakeMainProcessWindow; readonly second: FakeMainProcessWindow }> {
    const electron = new FakeElectron();
    await MainProcessStartFixture.startReadyAsync("linux", undefined, electron, undefined, undefined, undefined, undefined, null, true);
    electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent("linux"), "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 2);
    for (const window of electron.windows)
      await MainProcessStartFixture.showAsync(electron, "linux", window);
    const [first, second] = electron.windows;
    Assert.isDefined(first);
    Assert.isDefined(second);
    return { electron, first, second };
  }

  private static failuresOf(windows: unknown): readonly unknown[] {
    Assert.isTrue(Array.isArray(windows));
    return windows.map(t => JsonReader.parse(JSON.stringify(t)).toJson()["failures"]);
  }

  private static heldOf(window: FakeMainProcessWindow): string {
    return window.webContents.sent.filter(t => t[0] === "desktop:heldModules").map(t => String(t[1])).join("|");
  }

  private static requestsOf(window: FakeMainProcessWindow): readonly (readonly unknown[])[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:updateSaveRequest");
  }

  private static invoke(electron: FakeElectron, window: FakeMainProcessWindow, channel: string, ...values: readonly unknown[]): unknown {
    return electron.ipcMain.invoke(channel, MainProcessStartFixture.trustedEvent("linux", window.id), ...values);
  }
}
