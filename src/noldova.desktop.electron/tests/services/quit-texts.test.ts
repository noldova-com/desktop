/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm } from "node:fs/promises";
import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Response } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { DiskDeviceFileStore } from "../fixtures/disk-device-file-store.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

class QuittingWindows {
  private static readonly FAILURE: object = { title: "Notes couldn't save", text: "The disk is full.", isKept: true };

  public readonly electron: FakeElectron = new FakeElectron();
  public readonly connection: FakeRuntimeConnection = new FakeRuntimeConnection();
  private readonly folder: string;

  private constructor(folder: string) {
    this.folder = folder;
  }

  public get first(): FakeMainProcessWindow {
    return this.at(0);
  }

  public get second(): FakeMainProcessWindow {
    return this.at(1);
  }

  public get notices(): string {
    return this.electron.windows.flatMap(t => t.webContents.sent).filter(t => t[0] === "desktop:quitQuestion" && !Object.isNull(t[1])).map(t => {
      const notice = JsonReader.fromValue(JsonReader.fromValue(t[1]).toJson()["notice"]);
      return `${notice.readString("title")} ${notice.readBoolean("losesText")}`;
    }).join(",");
  }

  public get isGone(): boolean {
    return this.electron.windows.every(t => t.isGone);
  }

  public quit(): void {
    this.electron.app.quit();
  }

  public get losses(): readonly string[] {
    const notice = this.electron.windows.flatMap(t => t.webContents.sent).filter(t => t[0] === "desktop:quitQuestion" && !Object.isNull(t[1])).at(-1)?.[1];
    return JsonReader.fromValue(JsonReader.fromValue(notice).toJson()["notice"]).readStringArray("losses");
  }

  public type(window: FakeMainProcessWindow, hasText: boolean = true): void {
    if (hasText)
      this.electron.silentKeeps.add(window);
    else
      this.electron.silentKeeps.delete(window);
    this.invoke(window, "desktop:setUnsavedText", hasText);
  }

  public async keepAsync(window: FakeMainProcessWindow, text: string): Promise<void> {
    Assert.isTrue(await this.startKeepingAsync(window, text));
  }

  public async startKeepingAsync(window: FakeMainProcessWindow, text: string): Promise<boolean> {
    return await this.invoke(window, "desktop:keepTexts", [{ module: "notes", text: { key: "plan", name: "Your plan", text, hasFiles: false } }], true) === true;
  }

  public async answerAsync(window: FakeMainProcessWindow, kind: string, count: number, hasFailed: boolean = false): Promise<void> {
    await Condition.waitAsync(() => QuittingWindows.requestsOf(window, kind).length >= count);
    this.invoke(window, "desktop:closeAnswer", QuittingWindows.requestsOf(window, kind)[count - 1], !hasFailed, hasFailed ? [QuittingWindows.FAILURE] : []);
  }

  public choose(choice: string, losses: readonly string[] = this.losses): boolean {
    return this.electron.windows.some(t => this.invoke(t, "desktop:quitAnswer", choice, losses) === true);
  }

  public async readAfterRestartAsync(): Promise<string> {
    const started = await QuittingWindows.startAsync(this.folder, 1);
    const texts = await started.invoke(started.first, "desktop:readKeptTexts", "notes");
    started.first.destroy();
    return JSON.stringify(texts);
  }

  public static holdsOf(window: FakeMainProcessWindow): string {
    return window.webContents.sent.filter(t => t[0] === "desktop:holdInput").map(t => String(t[1])).join(",");
  }

  public static requestsOf(window: FakeMainProcessWindow, kind: string): readonly unknown[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:closeRequest" && t[2] === kind).map(t => t[1]);
  }

  public static async runAsync(test: (windows: QuittingWindows) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-quit-texts-");
    try {
      await test(await QuittingWindows.startAsync(folder, 2));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  private static async startAsync(folder: string, count: number): Promise<QuittingWindows> {
    const windows = new QuittingWindows(folder);
    const files = new FakeDeviceFiles(new DiskDeviceFileStore(folder, "kept-texts.json"));
    const electron = windows.electron;
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(windows.connection), electron, undefined, undefined, files, undefined, null, true);
    if (count === 2) {
      electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent("linux"), "NewWindow");
      await Condition.waitAsync(() => electron.windows.length === 2);
    }
    for (const window of electron.windows)
      await MainProcessStartFixture.showAsync(electron, "linux", window);
    return windows;
  }

  private at(index: number): FakeMainProcessWindow {
    const window = this.electron.windows[index];
    Assert.isDefined(window);
    return window;
  }

  private invoke(window: FakeMainProcessWindow, channel: string, ...values: readonly unknown[]): unknown {
    return this.electron.ipcMain.invoke(channel, MainProcessStartFixture.trustedEvent("linux", window.id), ...values);
  }
}

@TestClass
export class QuitTextsTests {
  @TestMethod
  public async savesAWindowAgainWhoseTextWasTypedAfterItsSaveWhileAnotherWindowStillSaves(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      windows.type(windows.first);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => windows.isGone || QuittingWindows.requestsOf(windows.first, "Save").length === 2);
      const isOpen = !windows.isGone;
      windows.type(windows.first, false);
      await windows.answerAsync(windows.first, "Save", 2);
      await Condition.waitAsync(() => windows.isGone);

      Assert.isTrue(isOpen);
      Assert.areEqual("2,1,1", [QuittingWindows.requestsOf(windows.first, "Save"), QuittingWindows.requestsOf(windows.second, "Save"),
        QuittingWindows.requestsOf(windows.first, "Keep")].map(t => t.length).join(","));
      Assert.areEqual(String.empty, windows.notices);
    });
  }

  @TestMethod
  public async keepsTextTypedWhileTheRuntimeStopsAndHasItAfterARestart(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
      windows.type(windows.first);
      stopped.resolve(Response.success("r", {}));
      await Condition.waitAsync(() => windows.isGone || QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
      const isOpen = !windows.isGone;
      await windows.keepAsync(windows.first, "Ship it now.");
      await windows.answerAsync(windows.first, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone);

      Assert.isTrue(isOpen);
      Assert.areEqual(1, QuittingWindows.requestsOf(windows.second, "Keep").length);
      Assert.areEqual(String.empty, windows.notices);
      Assert.areEqual("[{\"key\":\"plan\",\"name\":\"Your plan\",\"text\":\"Ship it now.\",\"hasFiles\":false}]", await windows.readAfterRestartAsync());
    });
  }

  @TestMethod
  @TestData("clears", true)
  @TestData("Cancel", false)
  public async asksBeforeItLosesTextThatThreeSavesLeftAndNoWindowKeeps(then: string, isGone: boolean): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.quit();
      await windows.answerAsync(windows.second, "Save", 1);
      for (const count of [1, 2, 3]) {
        await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Save").length === count);
        windows.type(windows.first);
        await windows.answerAsync(windows.first, "Save", count);
      }
      await windows.answerAsync(windows.first, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone || windows.notices.length > 0);
      const asked = `${windows.notices} ${windows.isGone}`;
      if (then === "clears")
        windows.type(windows.first, false);
      else
        Assert.isTrue(windows.choose(then));
      await Condition.waitAsync(() => windows.isGone === isGone);
      await setImmediate();

      Assert.areEqual("Noldova Desktop Sample can't quit yet true false", asked);
      Assert.areEqual(isGone, windows.isGone);
      Assert.areEqual(3, QuittingWindows.requestsOf(windows.first, "Save").length);
    });
  }

  @TestMethod
  public async asksBeforeItLosesTextThatTheNextSaveLeftWithoutANewReport(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      windows.type(windows.first);
      await windows.answerAsync(windows.second, "Save", 1);
      await windows.answerAsync(windows.first, "Save", 2);
      await windows.answerAsync(windows.first, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone || windows.notices.length > 0);

      Assert.areEqual("Noldova Desktop Sample can't quit yet true false", `${windows.notices} ${windows.isGone}`);
      Assert.isTrue(windows.choose("Cancel"));
      await Condition.waitAsync(() => QuittingWindows.holdsOf(windows.first) === "true,false");
      Assert.areEqual("true,false", QuittingWindows.holdsOf(windows.second));
    });
  }

  @TestMethod
  public async letsNoWindowTakeInputFromBeforeItsLastCopyUntilTheAppEnds(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
      windows.type(windows.first);
      windows.type(windows.second);
      const before = QuittingWindows.holdsOf(windows.first);
      stopped.resolve(Response.success("r", {}));
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.second, "Keep").length === 1);
      const sent = windows.first.webContents.sent.map(t => `${String(t[0])} ${String(t[2])}`);
      await windows.keepAsync(windows.first, "Ship it now.");
      await windows.answerAsync(windows.first, "Keep", 1);
      await windows.keepAsync(windows.second, "Milk");
      const isOpen = !windows.isGone;
      await windows.answerAsync(windows.second, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone);

      Assert.areEqual(String.empty, before);
      Assert.isTrue(isOpen);
      Assert.isTrue(sent.indexOf("desktop:holdInput undefined") < sent.indexOf("desktop:closeRequest Keep"));
      Assert.areEqual("true true", `${QuittingWindows.holdsOf(windows.first)} ${QuittingWindows.holdsOf(windows.second)}`);
    });
  }

  @TestMethod
  public async keepsAWindowAlsoThatReportsTextWhileAnotherKeepsItsOwn(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
      windows.type(windows.first);
      stopped.resolve(Response.success("r", {}));
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
      windows.type(windows.second);
      await windows.keepAsync(windows.first, "Ship it now.");
      await windows.answerAsync(windows.first, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone || QuittingWindows.requestsOf(windows.second, "Keep").length === 1);
      const isOpen = !windows.isGone;
      await windows.keepAsync(windows.second, "Milk");
      await windows.answerAsync(windows.second, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone);

      Assert.isTrue(isOpen);
      Assert.areEqual(String.empty, windows.notices);
      Assert.isTrue((await windows.readAfterRestartAsync()).includes("Milk"));
    });
  }

  @TestMethod
  public async asksWhenTheLastCopyCannotReplaceAnEarlierOne(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
      windows.type(windows.first);
      await windows.keepAsync(windows.first, "Ship it");
      const isKept = await windows.startKeepingAsync(windows.first, "x".repeat(1_000_001));
      stopped.resolve(Response.success("r", {}));
      await windows.answerAsync(windows.first, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone || windows.notices.length > 0);

      Assert.isFalse(isKept);
      Assert.areEqual("Noldova Desktop Sample can't quit yet true false", `${windows.notices} ${windows.isGone}`);
      Assert.isTrue(windows.choose("Cancel"));
    });
  }

  @TestMethod
  public async asksEveryWindowForItsLastTextSoThatAReportStillOnItsWayCounts(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.electron.silentKeeps.add(windows.first);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => windows.isGone || QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
      const isOpen = !windows.isGone;
      windows.type(windows.first);
      await windows.keepAsync(windows.first, "Ship it now.");
      await windows.answerAsync(windows.first, "Keep", 1);
      await windows.answerAsync(windows.first, "Keep", 2);
      await Condition.waitAsync(() => windows.isGone);

      Assert.isTrue(isOpen);
      Assert.areEqual(String.empty, windows.notices);
      Assert.isTrue((await windows.readAfterRestartAsync()).includes("Ship it now."));
    });
  }

  @TestMethod
  public async asksWhenAPageNeverConfirmsThatItsEarlierCopyIsTheLastOne(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      mock.timers.enable({ apis: ["setTimeout"] });
      try {
        windows.quit();
        await windows.answerAsync(windows.first, "Save", 1);
        await windows.answerAsync(windows.second, "Save", 1);
        await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
        windows.type(windows.first);
        await windows.keepAsync(windows.first, "Ship it");
        stopped.resolve(Response.success("r", {}));
        await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
        mock.timers.tick(2_000);
        mock.timers.tick(3_000);
        await setImmediate();

        Assert.areEqual("Noldova Desktop Sample can't quit yet true false", `${windows.notices} ${windows.isGone}`);
        Assert.isTrue(windows.choose("Cancel"));
        await Condition.waitAsync(() => QuittingWindows.holdsOf(windows.first).endsWith("false"));
        Assert.isFalse(windows.isGone);
      }
      finally {
        mock.timers.reset();
      }
    });
  }

  @TestMethod
  public async asksAgainWhenAPageDoesNotConfirmItsLastCopyInTheTimeOfQuitNow(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
      mock.timers.enable({ apis: ["setTimeout"] });
      try {
        windows.quit();
        await windows.answerAsync(windows.first, "Save", 1);
        await windows.answerAsync(windows.second, "Save", 1);
        await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
        windows.type(windows.first);
        await windows.keepAsync(windows.first, "Ship it");
        mock.timers.tick(2_000);
        Assert.isTrue(windows.choose("QuitNow"));
        await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
        await setImmediate();
        mock.timers.tick(3_000);
        await Condition.waitAsync(() => windows.notices.includes(",") || windows.electron.app.calls.some(t => t.startsWith("exit ")));

        Assert.areEqual("Noldova Desktop Sample can't quit yet false,Noldova Desktop Sample can't quit yet true", windows.notices);
        Assert.isFalse(windows.electron.app.calls.some(t => t.startsWith("exit ")));
        Assert.isTrue(windows.choose("Cancel"));
      }
      finally {
        mock.timers.reset();
      }
    });
  }

  @TestMethod
  public async givesUpOnlyWhatTheQuestionSaidWhenAnotherCopyFailsBeforeTheAnswerArrives(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.type(windows.first);
      windows.type(windows.second);
      windows.quit();
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Save").length === 1);
      await windows.keepAsync(windows.first, "Ship it");
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1, true);
      await Condition.waitAsync(() => windows.notices.length > 0);
      const seen = windows.losses;
      const isKept = await windows.startKeepingAsync(windows.first, "x".repeat(1_000_001));
      const isTaken = windows.choose("QuitNow", seen);

      Assert.areEqual("false false false", `${isKept} ${isTaken} ${windows.isGone}`);
      Assert.areEqual("Notes couldn't save true,Notes couldn't save true", windows.notices);
      Assert.areEqual("1 2", `${seen.length} ${windows.losses.length}`);
      Assert.isTrue(windows.choose("Cancel"));
    });
  }

  @TestMethod
  public async asksAgainWhenTextTypedAfterQuitNowCannotBeKeptThoughTheQuestionSaidAllWas(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      windows.type(windows.second);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.second, "Save").length === 1);
      await windows.keepAsync(windows.second, "Milk");
      await windows.answerAsync(windows.second, "Save", 1, true);
      await Condition.waitAsync(() => windows.notices.length > 0);
      Assert.isTrue(windows.choose("QuitNow", []));
      await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
      windows.type(windows.first);
      stopped.resolve(Response.success("r", {}));
      await windows.answerAsync(windows.first, "Keep", 1);
      await windows.answerAsync(windows.second, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone || windows.notices.includes(","));

      Assert.areEqual("Notes couldn't save false,Noldova Desktop Sample can't quit yet true false", `${windows.notices} ${windows.isGone}`);
      Assert.isFalse(windows.choose("QuitNow", []));
      Assert.isTrue(windows.choose("Cancel"));
    });
  }

  @TestMethod
  public async asksAgainInsteadOfQuittingAtTheLimitWhenTextIsTypedAfterQuitNowWhileTheRuntimeStops(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      windows.type(windows.second);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1, true);
      await Condition.waitAsync(() => windows.notices.length > 0);
      mock.timers.enable({ apis: ["setTimeout"] });
      try {
        Assert.isTrue(windows.choose("QuitNow"));
        await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
        windows.type(windows.first);
        mock.timers.tick(2_000);

        Assert.areEqual("Notes couldn't save true,Noldova Desktop Sample can't quit yet true", windows.notices);
        Assert.areEqual(0, QuittingWindows.requestsOf(windows.first, "Keep").length);
        Assert.isTrue(windows.choose("Cancel"));
        stopped.resolve(Response.success("r", {}));
        await Condition.waitAsync(() => QuittingWindows.holdsOf(windows.first).endsWith("false"));
        Assert.isFalse(windows.isGone);
      }
      finally {
        mock.timers.reset();
      }
    });
  }

  @TestMethod
  public async changesAnOpenQuestionOnceAnotherWindowHasNewTextAndKeepsThatTextWhenThePersonQuitsNow(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.type(windows.second);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.second, "Save").length === 1);
      await windows.keepAsync(windows.second, "Milk");
      await windows.answerAsync(windows.second, "Save", 1, true);
      await Condition.waitAsync(() => windows.notices.length > 0);
      const before = windows.notices;
      windows.type(windows.first);
      const changed = windows.notices;
      mock.timers.enable({ apis: ["setTimeout"] });
      try {
        Assert.isTrue(windows.choose("QuitNow"));
        await windows.answerAsync(windows.second, "Keep", 1);
        await Condition.waitAsync(() => windows.isGone || QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
        const isOpen = !windows.isGone;
        await windows.keepAsync(windows.first, "Ship it now.");
        await windows.answerAsync(windows.first, "Keep", 1);
        await Condition.waitAsync(() => windows.isGone);

        Assert.isTrue(isOpen);
      }
      finally {
        mock.timers.reset();
      }

      Assert.areEqual("Notes couldn't save false", before);
      Assert.areEqual("Notes couldn't save false,Notes couldn't save true", changed);
      Assert.isTrue((await windows.readAfterRestartAsync()).includes("Ship it now."));
    });
  }

  @TestMethod
  public async keepsTheTextOfEveryWindowWhenThePersonQuitsNowInsteadOfWaiting(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.connection.deferred.set("desktop.stop", () => new Promise<Response>(() => undefined));
      mock.timers.enable({ apis: ["setTimeout"] });
      try {
        windows.quit();
        await windows.answerAsync(windows.first, "Save", 1);
        await windows.answerAsync(windows.second, "Save", 1);
        await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
        mock.timers.tick(2_000);
        windows.type(windows.first);
        Assert.isTrue(windows.choose("QuitNow"));
        await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
        await setImmediate();
        const hasExited = windows.electron.app.calls.some(t => t.startsWith("exit "));
        await windows.keepAsync(windows.first, "Ship it now.");
        await windows.answerAsync(windows.first, "Keep", 1);
        await Condition.waitAsync(() => windows.electron.app.calls.some(t => t.startsWith("exit ")));

        Assert.isFalse(hasExited);
      }
      finally {
        mock.timers.reset();
      }

      Assert.areEqual("Noldova Desktop Sample can't quit yet false,Noldova Desktop Sample can't quit yet true", windows.notices.split(",").slice(0, 2).join(","));
      Assert.isTrue((await windows.readAfterRestartAsync()).includes("Ship it now."));
    });
  }
}
