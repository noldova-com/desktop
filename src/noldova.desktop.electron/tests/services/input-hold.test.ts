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

    const isStarted = await InputHoldTests.startTurnOffAsync(electron, first, ["notes", "tasks"]);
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
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);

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

    const unasked = InputHoldTests.invoke(electron, first, "desktop:startTurnOff", ["notes"]);
    const turns = [await electron.ipcMain.invoke("desktop:takeSwitchTurn", stranger), await InputHoldTests.takeTurnAsync(electron, first)];
    const started = [
      unasked, electron.ipcMain.invoke("desktop:startTurnOff", stranger, ["notes"]),
      ...["notes", [], ["notes", 1]].map(t => InputHoldTests.invoke(electron, first, "desktop:startTurnOff", t))
    ];
    const rest = [
      await electron.ipcMain.invoke("desktop:saveModules", stranger), await InputHoldTests.invoke(electron, second, "desktop:saveModules"),
      InputHoldTests.invoke(electron, second, "desktop:commitSwitch"), await InputHoldTests.invoke(electron, second, "desktop:endSwitchTurn", true),
      electron.ipcMain.invoke("desktop:readInputHold", stranger), InputHoldTests.invoke(electron, first, "desktop:readInputHold")
    ];
    electron.ipcMain.send("desktop:noteLateText", stranger);
    electron.ipcMain.send("desktop:noteSwitchApplied", stranger, 1);
    electron.ipcMain.send("desktop:showTurnOff", stranger);

    Assert.areEqual("false,true", turns.join(","));
    Assert.areEqual("false,false,false,false,false", started.join(","));
    Assert.areEqual("[null,null,false,false,null,{\"isHeld\":false,\"moduleIds\":[],\"turn\":null}]", JSON.stringify(rest));
    Assert.areEqual("", InputHoldTests.heldOf(second));
  }

  @TestMethod
  @TestData("cancel")
  @TestData("close")
  @TestData("leave")
  public async holdsEveryWindowFromTheStartAndLiftsAtOnceWhenNothingWasWritten(end: string): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);

    const others = [
      InputHoldTests.invoke(electron, second, "desktop:startTurnOff", ["clock"]), await InputHoldTests.invoke(electron, second, "desktop:saveModules"),
      InputHoldTests.invoke(electron, second, "desktop:commitSwitch"), await InputHoldTests.invoke(electron, second, "desktop:endSwitchTurn", true)
    ];
    const read = JSON.stringify(InputHoldTests.invoke(electron, second, "desktop:readInputHold"));
    if (end === "close")
      first.destroy();
    else if (end === "leave")
      InputHoldTests.openPage(electron, first, "next");
    else
      Assert.areEqual(true, await InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", false));

    Assert.areEqual("[false,null,false,false]", JSON.stringify(others));
    Assert.areEqual("{\"isHeld\":true,\"moduleIds\":[\"notes\"],\"turn\":null}", read);
    Assert.areEqual("true:notes|false:", InputHoldTests.heldOf(second));
  }

  @TestMethod
  @TestData("end")
  @TestData("close")
  @TestData("exit")
  public async takesInputAgainInAllWindowsTogetherOnceTheLastOneAppliedTheTurnByItsNumber(end: string): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
    for (const window of [first, second])
      InputHoldTests.noteApplied(electron, window, 1);
    InputHoldTests.invoke(electron, first, "desktop:commitSwitch");

    if (end === "close")
      first.destroy();
    else if (end === "exit")
      first.webContents.goAway("crashed");
    else {
      InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", true);
      InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", false);
      InputHoldTests.noteApplied(electron, first);
      InputHoldTests.noteApplied(electron, first);
    }
    for (const wrong of [0, 2, "1", null])
      InputHoldTests.noteApplied(electron, second, wrong);
    const waiting = InputHoldTests.heldOf(second);
    InputHoldTests.noteApplied(electron, second);

    Assert.areEqual("true:notes", waiting);
    Assert.areEqual(`${waiting}|false:`, InputHoldTests.heldOf(second));
  }

  @TestMethod
  @TestData("close")
  @TestData("leave")
  public async waitsForNoWindowWhosePageHasGone(end: string): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
    InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", true);
    InputHoldTests.noteApplied(electron, first);

    if (end === "close")
      second.destroy();
    else
      InputHoldTests.openPage(electron, second, "next");

    Assert.areEqual("true:notes|false:", InputHoldTests.heldOf(first));
  }

  @TestMethod
  public async givesAWindowWithoutAPageNoTurnAndWaitsForNoneOnceEveryPageHasGone(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    InputHoldTests.invoke(electron, first, "desktop:windowAction", "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 3);
    const third = electron.windows[2];
    Assert.isDefined(third);
    await MainProcessStartFixture.showAsync(electron, "linux", third);

    const hasTurn = await InputHoldTests.takeTurnAsync(electron, third);
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
    InputHoldTests.invoke(electron, first, "desktop:commitSwitch");
    second.destroy();
    first.destroy();

    Assert.areEqual(false, hasTurn);
    Assert.areEqual("true:notes|false:", InputHoldTests.heldOf(third));
  }

  @TestMethod
  public async waitsForAWindowThatOpensWhileTheTurnIsAppliedToo(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
    InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", true);
    InputHoldTests.invoke(electron, first, "desktop:windowAction", "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 3);
    const third = electron.windows[2];
    Assert.isDefined(third);
    InputHoldTests.openPage(electron, third, "page");

    const read = JSON.stringify(InputHoldTests.invoke(electron, third, "desktop:readInputHold"));
    InputHoldTests.noteApplied(electron, first);
    InputHoldTests.noteApplied(electron, second);
    const waiting = InputHoldTests.heldOf(first);
    InputHoldTests.noteApplied(electron, third, 1);

    Assert.areEqual("{\"isHeld\":true,\"moduleIds\":[\"notes\"],\"turn\":1}", read);
    Assert.areEqual("true:notes", waiting);
    Assert.areEqual(`${waiting}|false:`, InputHoldTests.heldOf(first));
  }

  @TestMethod
  public async takesInputAgainAfterFiveSecondsWhenAWindowNeverSaysThatItAppliedTheTurn(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
    const start = performance.now();

    const isEnded = await InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", true);

    Assert.areEqual(true, isEnded);
    Assert.isTrue(performance.now() - start >= 4_900);
    Assert.areEqual("true:notes|false:", InputHoldTests.heldOf(second));
  }

  @TestMethod
  public async startsTheNextSwitchOfAnyWindowOnlyOnceTheOneBeforeHasEndedForGood(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    const order: string[] = [];
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
    const gone = InputHoldTests.takeTurnAsync(electron, second).then(t => order.push(`gone ${t}`));
    InputHoldTests.openPage(electron, second, "next");
    const on = InputHoldTests.takeTurnAsync(electron, second).then(t => order.push(`on ${t}`));
    const off = InputHoldTests.takeTurnAsync(electron, first).then(t => order.push(`off ${t}`));

    const ending = InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", true);
    InputHoldTests.noteApplied(electron, first);
    await new Promise(resolve => setImmediate(resolve));
    order.push("first applied");
    InputHoldTests.noteApplied(electron, second);
    await Promise.all([ending, gone, on]);
    await new Promise(resolve => setImmediate(resolve));
    order.push("on ends");
    await InputHoldTests.invoke(electron, second, "desktop:endSwitchTurn", false);
    await off;

    Assert.areEqual("first applied,gone false,on true,on ends,off true", order.join(","));
    Assert.areEqual("true:notes|false:|false:", InputHoldTests.heldOf(second));
  }

  @TestMethod
  public async writesNothingOnceAWindowToldOfALateTextUntilTheNextStart(): Promise<void> {
    const { electron, first, second } = await InputHoldTests.startAsync();
    const answers: unknown[] = [];

    for (const isLate of [true, false]) {
      await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
      if (isLate)
        electron.ipcMain.send("desktop:noteLateText", MainProcessStartFixture.trustedEvent("linux", second.id));
      answers.push(InputHoldTests.invoke(electron, first, "desktop:commitSwitch"));
      const ending = InputHoldTests.invoke(electron, first, "desktop:endSwitchTurn", !isLate);
      for (const window of [first, second])
        InputHoldTests.noteApplied(electron, window);
      await ending;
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
    await InputHoldTests.startTurnOffAsync(electron, first, ["notes"]);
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
    for (const window of electron.windows) {
      await MainProcessStartFixture.showAsync(electron, "linux", window);
      InputHoldTests.openPage(electron, window, "page");
    }
    const [first, second] = electron.windows;
    Assert.isDefined(first);
    Assert.isDefined(second);
    return { electron, first, second };
  }

  private static openPage(electron: FakeElectron, window: FakeMainProcessWindow, page: string): void {
    electron.ipcMain.send("desktop:page", MainProcessStartFixture.trustedEvent("linux", window.id), page);
  }

  private static noteApplied(electron: FakeElectron, window: FakeMainProcessWindow, turn: unknown = InputHoldTests.turnsOf(window).at(-1)): void {
    electron.ipcMain.send("desktop:noteSwitchApplied", MainProcessStartFixture.trustedEvent("linux", window.id), turn);
  }

  private static takeTurnAsync(electron: FakeElectron, window: FakeMainProcessWindow): Promise<unknown> {
    return Promise.resolve(InputHoldTests.invoke(electron, window, "desktop:takeSwitchTurn"));
  }

  private static async startTurnOffAsync(electron: FakeElectron, window: FakeMainProcessWindow, moduleIds: readonly string[]): Promise<unknown> {
    Assert.areEqual(true, await InputHoldTests.takeTurnAsync(electron, window));
    return InputHoldTests.invoke(electron, window, "desktop:startTurnOff", moduleIds);
  }

  private static failuresOf(windows: unknown): readonly unknown[] {
    Assert.isTrue(Array.isArray(windows));
    return windows.map(t => JsonReader.parse(JSON.stringify(t)).toJson()["failures"]);
  }

  private static turnsOf(window: FakeMainProcessWindow): readonly unknown[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:applySwitch").map(t => t[1]);
  }

  private static heldOf(window: FakeMainProcessWindow): string {
    return window.webContents.sent.filter(t => t[0] === "desktop:holdInput").map(t => t.slice(1).map(String).join(":")).join("|");
  }

  private static requestsOf(window: FakeMainProcessWindow): readonly (readonly unknown[])[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:updateSaveRequest");
  }

  private static invoke(electron: FakeElectron, window: FakeMainProcessWindow, channel: string, ...values: readonly unknown[]): unknown {
    return electron.ipcMain.invoke(channel, MainProcessStartFixture.trustedEvent("linux", window.id), ...values);
  }
}
