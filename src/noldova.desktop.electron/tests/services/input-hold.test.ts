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
export class InputHoldTests {
  @TestMethod
  public async asksEveryOtherWindowToSaveTheModulesAndNamesTheWindowThatCouldNot(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    second.setPageTitle("Plan — Noldova Desktop Sample");
    const failures = [{ title: "Notes", text: "The disk is full.", isKept: false, isSaving: true }];

    const isStarted = InputHoldTests.invoke(electron, first, "desktop:startTurnOff", ["notes", "tasks"]);
    const saving = InputHoldTests.invoke(electron, first, "desktop:saveModules");
    await Condition.waitAsync(() => InputHoldTests.requestsOf(second).length === 1);
    const request = InputHoldTests.requestsOf(second)[0];
    InputHoldTests.invoke(electron, second, "desktop:updateSaveAnswer", request?.[1], failures);

    Assert.areEqual(true, isStarted);
    Assert.areEqual(JSON.stringify([{ title: "Plan — Noldova Desktop Sample", failures }]), JSON.stringify(await saving));
    Assert.areEqual(JSON.stringify(["notes", "tasks"]), JSON.stringify(request?.[2]));
    Assert.areEqual(0, InputHoldTests.requestsOf(first).length);
  }

  @TestMethod
  public async asksNoWindowThatClosedOrHasNothingYetAndCountsOneThatClosesMeanwhileAsSaved(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    InputHoldTests.invoke(electron, first, "desktop:windowAction", "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 3);
    const third = electron.windows[2];
    Assert.isDefined(third);
    InputHoldTests.invoke(electron, first, "desktop:startTurnOff", ["notes"]);

    const saving = InputHoldTests.invoke(electron, first, "desktop:saveModules");
    await Condition.waitAsync(() => InputHoldTests.requestsOf(second).length === 1);
    second.destroy();
    const saved = await saving;
    const alone = await InputHoldTests.invoke(electron, first, "desktop:saveModules");

    Assert.areEqual("[[],[]] [[]]", [saved, alone].map(t => JSON.stringify(InputHoldTests.failuresOf(t))).join(" "));
    Assert.areEqual(0, InputHoldTests.requestsOf(third).length);
  }

  @TestMethod
  public async startsNothingForAnotherSenderOrForModulesThatAreNoNames(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    const stranger = { ...MainProcessStartFixture.trustedEvent("linux", first.id), senderFrame: null };

    const started = [
      electron.ipcMain.invoke("desktop:startTurnOff", stranger, ["notes"]),
      ...["notes", [], ["notes", 1]].map(t => InputHoldTests.invoke(electron, first, "desktop:startTurnOff", t))
    ];
    const rest = [
      await electron.ipcMain.invoke("desktop:saveModules", stranger), await InputHoldTests.invoke(electron, first, "desktop:saveModules"),
      InputHoldTests.invoke(electron, first, "desktop:commitTurnOff"), InputHoldTests.invoke(electron, first, "desktop:endTurnOff", true),
      electron.ipcMain.invoke("desktop:readInputHold", stranger), InputHoldTests.invoke(electron, first, "desktop:readInputHold")
    ];
    electron.ipcMain.send("desktop:noteLateText", stranger);
    electron.ipcMain.send("desktop:showTurnOff", stranger);

    Assert.areEqual("false,false,false,false", started.join(","));
    Assert.areEqual("[null,null,false,false,null,{\"isHeld\":false,\"moduleIds\":[]}]", JSON.stringify(rest));
    Assert.areEqual("", InputHoldTests.heldOf(second));
  }

  @TestMethod
  @TestData("on", "false:")
  @TestData("off", "false:notes")
  @TestData("close", "false:")
  @TestData("closeWriting", "false:notes")
  @TestData("leave", "false:")
  public async holdsEveryWindowFromTheStartRefusesAnotherAndLiftsOnceItEndedOrItsWindowIsGone(end: string, lifted: string): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    electron.ipcMain.send("desktop:page", MainProcessStartFixture.trustedEvent("linux", first.id), "page");

    InputHoldTests.invoke(electron, first, "desktop:startTurnOff", ["notes"]);
    const again = [first, second].map(t => InputHoldTests.invoke(electron, t, "desktop:startTurnOff", ["clock"]));
    const others = [await InputHoldTests.invoke(electron, second, "desktop:saveModules"), InputHoldTests.invoke(electron, second, "desktop:commitTurnOff"), InputHoldTests.invoke(electron, second, "desktop:endTurnOff", true)];
    const read = JSON.stringify(InputHoldTests.invoke(electron, second, "desktop:readInputHold"));
    if (end === "closeWriting")
      Assert.areEqual(true, InputHoldTests.invoke(electron, first, "desktop:commitTurnOff"));
    if (end.startsWith("close"))
      first.destroy();
    else if (end === "leave")
      electron.ipcMain.send("desktop:page", MainProcessStartFixture.trustedEvent("linux", first.id), "next");
    else
      Assert.areEqual(true, InputHoldTests.invoke(electron, first, "desktop:endTurnOff", end === "off"));

    Assert.areEqual("false,false", again.join(","));
    Assert.areEqual("[null,false,false]", JSON.stringify(others));
    Assert.areEqual("{\"isHeld\":true,\"moduleIds\":[\"notes\"]}", read);
    Assert.areEqual(`true:notes|${lifted}`, InputHoldTests.heldOf(second));
    Assert.areEqual(true, InputHoldTests.invoke(electron, second, "desktop:startTurnOff", ["clock"]));
    if (!end.startsWith("close"))
      first.destroy();
    Assert.areEqual("{\"isHeld\":true,\"moduleIds\":[\"clock\"]}", JSON.stringify(InputHoldTests.invoke(electron, second, "desktop:readInputHold")));
  }

  @TestMethod
  public async writesNothingOnceAWindowToldOfALateTextUntilTheNextStart(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    const answers: unknown[] = [];

    for (const isLate of [true, false]) {
      InputHoldTests.invoke(electron, first, "desktop:startTurnOff", ["notes"]);
      if (isLate)
        electron.ipcMain.send("desktop:noteLateText", MainProcessStartFixture.trustedEvent("linux", second.id));
      answers.push(InputHoldTests.invoke(electron, first, "desktop:commitTurnOff"));
      InputHoldTests.invoke(electron, first, "desktop:endTurnOff", !isLate);
      electron.ipcMain.send("desktop:noteLateText", MainProcessStartFixture.trustedEvent("linux", second.id));
    }

    Assert.areEqual("false,true", answers.join(","));
  }

  @TestMethod
  public async bringsTheWindowThatTurnsAModuleOffForwardForAPressInAnotherOneOnly(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    const showFrom = (window: FakeMainProcessWindow): number => {
      const count = first.calls.length;
      electron.ipcMain.send("desktop:showTurnOff", MainProcessStartFixture.trustedEvent("linux", window.id));
      return first.calls.length - count;
    };

    const before = showFrom(second);
    InputHoldTests.invoke(electron, first, "desktop:startTurnOff", ["notes"]);
    const own = showFrom(first);
    const other = showFrom(second);

    Assert.areEqual("0,0,true", [before, own, other > 0].join(","));
    Assert.areEqual("focus", first.calls.at(-1));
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
    return window.webContents.sent.filter(t => t[0] === "desktop:holdInput").map(t => `${String(t[1])}:${String(t[2])}`).join("|");
  }

  private static requestsOf(window: FakeMainProcessWindow): readonly (readonly unknown[])[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:updateSaveRequest");
  }

  private static invoke(electron: FakeElectron, window: FakeMainProcessWindow, channel: string, ...values: readonly unknown[]): unknown {
    return electron.ipcMain.invoke(channel, MainProcessStartFixture.trustedEvent("linux", window.id), ...values);
  }
}
