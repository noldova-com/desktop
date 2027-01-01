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
    return this.questions.map(t => `${t.readObject("notice").readString("title")} ${t.readObject("notice").readBoolean("losesText")}`).join(",");
  }

  public get paragraphs(): string {
    return this.questions.at(-1)?.readObject("notice").readStringArray("paragraphs").join("|") ?? String.empty;
  }

  public get hasEnded(): boolean {
    return this.isGone || this.electron.app.calls.some(t => t.startsWith("exit "));
  }

  public get isGone(): boolean {
    return this.electron.windows.every(t => t.isGone);
  }

  public quit(): void {
    this.electron.app.quit();
  }

  public get numbers(): readonly number[] {
    return this.questions.map(t => t.readInteger("number"));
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

  public choose(choice: string, number: number | undefined = this.numbers.at(-1)): boolean {
    return this.electron.windows.some(t => this.invoke(t, "desktop:quitAnswer", choice, number) === true);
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

  public static async runInMemoryAsync(test: (windows: QuittingWindows) => Promise<void>, count: number = 2): Promise<void> {
    const windows = await QuittingWindows.startAsync(String.empty, count, new FakeDeviceFiles());
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      await test(windows);
    }
    finally {
      mock.timers.reset();
    }
  }

  private static async startAsync(folder: string, count: number, files: FakeDeviceFiles = new FakeDeviceFiles(new DiskDeviceFileStore(folder, "kept-texts.json"))): Promise<QuittingWindows> {
    const windows = new QuittingWindows(folder);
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

  private get questions(): readonly JsonReader[] {
    return this.electron.windows.flatMap(t => t.webContents.sent).filter(t => t[0] === "desktop:quitQuestion" && !Object.isNull(t[1])).map(t => JsonReader.fromValue(t[1]));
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

class PageInAnyOrder {
  private static readonly TOO_LONG: string = "x".repeat(1_000_001);

  public readonly story: string[] = [];
  private readonly windows: QuittingWindows;
  private readonly typedWhenAsked: Map<number, number> = new Map();
  private typed: number = 0;
  private sent: number = 0;
  private copied: number = 0;
  private answered: number = 0;
  private agreed: number = -1;
  private isBroken: boolean = false;
  private hasLost: boolean = false;

  public constructor(windows: QuittingWindows) {
    this.windows = windows;
  }

  public get problem(): string {
    return this.hasLost ? "it ended and lost text that no answered question named" : this.windows.hasEnded ? String.empty : "it never ended";
  }

  public async startAsync(isQuitNow: boolean): Promise<void> {
    const { windows } = this;
    windows.electron.silentKeeps.add(windows.first);
    const stopped = Promise.withResolvers<Response>();
    windows.connection.deferred.set("desktop.stop", () => stopped.promise);
    windows.quit();
    await windows.answerAsync(windows.first, "Save", 1);
    await windows.answerAsync(windows.second, "Save", 1);
    await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
    await this.takeAsync("type");
    if (isQuitNow) {
      mock.timers.tick(2_000);
      await this.settleAsync();
      this.press(windows.numbers.at(-1));
    }
    else
      stopped.resolve(Response.success("r", {}));
    await this.settleAsync();
  }

  public async takeAsync(step: string): Promise<void> {
    if (this.windows.hasEnded)
      return;
    this.story.push(step);
    const old = this.windows.numbers.at(-1);
    if (step === "type")
      this.type();
    else if (step === "send")
      this.send();
    else if (step === "copy")
      await this.copyAsync();
    else if (step === "break")
      this.isBroken = true;
    else if (step === "stall") {
      this.send();
      mock.timers.tick(5_000);
    }
    else
      await this.answerAsync();
    await this.settleAsync();
    if (!Object.isUndefined(old) && !this.windows.hasEnded) {
      this.press(old);
      await this.settleAsync();
    }
  }

  public async finishAsync(): Promise<void> {
    for (let round = 0; round < 10 && !this.windows.hasEnded; round++) {
      await this.answerAsync();
      await this.settleAsync();
      if (!this.windows.hasEnded && !Object.isUndefined(this.windows.numbers.at(-1)))
        this.press(this.windows.numbers.at(-1));
      await this.settleAsync();
    }
  }

  private get isLast(): boolean {
    return this.answered > 0 && this.answered === QuittingWindows.requestsOf(this.windows.first, "Keep").length;
  }

  private type(): void {
    this.typed++;
    if (this.isLast)
      this.send();
  }

  private send(): void {
    if (this.sent === this.typed)
      return;
    this.sent = this.typed;
    this.windows.type(this.windows.first);
  }

  private async copyAsync(): Promise<void> {
    this.send();
    const { typed } = this;
    if (typed > 0 && await this.windows.startKeepingAsync(this.windows.first, this.isBroken ? PageInAnyOrder.TOO_LONG : `Draft ${typed}`))
      this.copied = typed;
  }

  private async answerAsync(): Promise<void> {
    const count = QuittingWindows.requestsOf(this.windows.first, "Keep").length;
    if (count === this.answered)
      return;
    await this.copyAsync();
    this.answered = count;
    await this.windows.answerAsync(this.windows.first, "Keep", count, this.copied !== this.typed || this.isBroken && this.typed > 0);
  }

  private press(number: number | undefined): void {
    const isLosing = this.windows.notices.split(",").at(this.windows.numbers.indexOf(number ?? 0))?.endsWith("true") === true;
    if (this.windows.choose("QuitNow", number)) {
      this.story.push(`quit-now-${number}`);
      this.agreed = isLosing ? this.typedWhenAsked.get(number ?? 0) ?? -1 : this.agreed;
    }
  }

  private async settleAsync(): Promise<void> {
    for (let turn = 0; turn < 4; turn++)
      await setImmediate();
    for (const number of this.windows.numbers)
      if (!this.typedWhenAsked.has(number))
        this.typedWhenAsked.set(number, this.sent);
    this.hasLost ||= this.windows.hasEnded && this.copied !== this.typed && this.agreed !== this.sent;
  }
}

@TestClass
export class QuitTextsTests {
  @TestMethod
  public async keepsTextTypedAfterTheSaveOfItsWindowWhileAnotherStillSavesAndHasItAfterARestart(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      windows.type(windows.first);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => windows.isGone || QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
      const isOpen = !windows.isGone;
      await windows.keepAsync(windows.first, "Ship it now.");
      await windows.answerAsync(windows.first, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone);

      Assert.isTrue(isOpen);
      Assert.areEqual(String.empty, windows.notices);
      Assert.areEqual("[{\"key\":\"plan\",\"name\":\"Your plan\",\"text\":\"Ship it now.\",\"hasFiles\":false}]", await windows.readAfterRestartAsync());
    });
  }

  @TestMethod
  @TestData("clears", true)
  @TestData("Cancel", false)
  public async asksBeforeItLosesTextThatNoWindowKeeps(then: string, isGone: boolean): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.first.title = "Plan — Noldova Desktop Sample";
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      windows.type(windows.first);
      await windows.answerAsync(windows.second, "Save", 1);
      await windows.answerAsync(windows.first, "Keep", 1, true);
      await Condition.waitAsync(() => windows.isGone || windows.notices.length > 0);
      const asked = `${windows.notices} ${windows.isGone}`;
      if (then === "clears")
        windows.type(windows.first, false);
      else
        Assert.isTrue(windows.choose(then));
      await Condition.waitAsync(() => isGone ? windows.isGone : QuittingWindows.holdsOf(windows.first) === "true,false");

      Assert.areEqual("Quit Noldova Desktop Sample? true false", asked);
      Assert.areEqual(1, windows.numbers.length);
      Assert.areEqual("Text in the window \"Plan\" isn't saved. If you quit now, it's lost.", windows.paragraphs);
      Assert.areEqual(isGone, windows.isGone);
      Assert.areEqual(isGone ? "true,true" : "true,false", QuittingWindows.holdsOf(windows.second));
    });
  }

  @TestMethod
  public async asksEveryWindowOnceItTakesNoInputAndAgainOneThatReportsTextAfterItsAnswer(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.electron.silentKeeps.add(windows.first);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      const before = QuittingWindows.holdsOf(windows.first);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
      const sent = windows.first.webContents.sent.map(t => `${String(t[0])} ${String(t[2])}`);
      windows.type(windows.second);
      await windows.answerAsync(windows.first, "Keep", 1);
      await Condition.waitAsync(() => windows.isGone || QuittingWindows.requestsOf(windows.second, "Keep").length === 2);
      const isOpen = !windows.isGone;
      await windows.keepAsync(windows.second, "Milk");
      await windows.answerAsync(windows.second, "Keep", 2);
      await Condition.waitAsync(() => windows.isGone);

      Assert.areEqual(String.empty, before);
      Assert.isTrue(sent.indexOf("desktop:holdInput undefined") < sent.indexOf("desktop:closeRequest Keep"));
      Assert.isTrue(isOpen);
      Assert.areEqual(1, QuittingWindows.requestsOf(windows.first, "Keep").length);
      Assert.areEqual(String.empty, windows.notices);
      Assert.isTrue((await windows.readAfterRestartAsync()).includes("Milk"));
    });
  }

  @TestMethod
  public async namesNoWindowWhenOnlyOneIsOpen(): Promise<void> {
    await QuittingWindows.runInMemoryAsync(async windows => {
      windows.type(windows.first);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.first, "Keep", 1, true);
      await Condition.waitAsync(() => windows.notices.length > 0);

      Assert.areEqual("Text isn't saved. If you quit now, it's lost.", windows.paragraphs);
      Assert.isTrue(windows.choose("Cancel"));
    }, 1);
  }

  @TestMethod
  public async goesOnWithoutAPageThatNeverReportedTextAndDoesNotAnswer(): Promise<void> {
    await QuittingWindows.runInMemoryAsync(async windows => {
      windows.electron.silentKeeps.add(windows.first);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
      mock.timers.tick(4_999);
      await setImmediate();
      const isOpen = !windows.isGone;
      mock.timers.tick(1);
      await Condition.waitAsync(() => windows.isGone);

      Assert.areEqual("true Noldova Desktop Sample can't quit yet false", `${isOpen} ${windows.notices}`);
    });
  }

  @TestMethod
  public async takesQuitNowOnlyForTheLossItsQuestionNamed(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      windows.type(windows.first);
      windows.type(windows.second);
      windows.quit();
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Save").length === 1);
      await windows.keepAsync(windows.first, "Ship it");
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1, true);
      await Condition.waitAsync(() => windows.notices.length > 0);
      Assert.isTrue(windows.choose("QuitNow"));
      await windows.answerAsync(windows.first, "Keep", 1, true);
      await windows.answerAsync(windows.second, "Keep", 1, true);
      await Condition.waitAsync(() => windows.hasEnded || windows.numbers.length === 2);
      const isOpen = !windows.hasEnded;
      const isOldTaken = windows.choose("QuitNow", windows.numbers[0]);
      const isTaken = windows.choose("QuitNow");
      await windows.answerAsync(windows.first, "Keep", 2, true);
      await windows.answerAsync(windows.second, "Keep", 2, true);
      await Condition.waitAsync(() => windows.hasEnded);

      Assert.areEqual("true false true", `${isOpen} ${isOldTaken} ${isTaken}`);
      Assert.areEqual("Notes couldn't save true,Quit Noldova Desktop Sample? true", windows.notices);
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
        const isOldTaken = windows.choose("QuitNow", windows.numbers[0]);
        Assert.isTrue(windows.choose("QuitNow"));
        await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
        await setImmediate();
        const hasEnded = windows.hasEnded;
        await windows.keepAsync(windows.first, "Ship it now.");
        await windows.answerAsync(windows.first, "Keep", 1);
        await Condition.waitAsync(() => windows.hasEnded);

        Assert.areEqual("false false", `${isOldTaken} ${hasEnded}`);
      }
      finally {
        mock.timers.reset();
      }

      Assert.areEqual("Noldova Desktop Sample can't quit yet false,Noldova Desktop Sample can't quit yet true", windows.notices);
      Assert.isTrue((await windows.readAfterRestartAsync()).includes("Ship it now."));
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async losesNoTextWithoutAWordInAnyOrderOfWhatAPageAndTheDiskDo(isQuitNow: boolean): Promise<void> {
    const wrong: string[] = [];
    for (const steps of QuitTextsTests.ordersOf(["type", "send", "copy", "break", "stall", "answer"]).filter(t => QuitTextsTests.isBrokenOnlyBeforeAWrite(t)))
      await QuittingWindows.runInMemoryAsync(async windows => {
        const page = new PageInAnyOrder(windows);
        await page.startAsync(isQuitNow);
        for (const step of steps)
          await page.takeAsync(step);
        await page.finishAsync();
        if (page.problem.length > 0)
          wrong.push(`${steps.join(" ")}: ${page.problem} (${page.story.join(" ")})`);
      });

    Assert.areEqual(String.empty, wrong.slice(0, 5).join("\n"));
  }

  private static isBrokenOnlyBeforeAWrite(steps: readonly string[]): boolean {
    return ["copy", "answer", undefined].includes(steps[steps.indexOf("break") + 1]);
  }

  private static ordersOf(steps: readonly string[]): readonly (readonly string[])[] {
    return steps.length === 0 ? [[]] : steps.flatMap((t, index) => QuitTextsTests.ordersOf(steps.filter((_u, other) => other !== index)).map(u => [t, ...u]));
  }
}
