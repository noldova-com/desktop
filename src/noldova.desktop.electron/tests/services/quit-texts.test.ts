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
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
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

  public report(window: FakeMainProcessWindow, drafts: readonly string[]): void {
    this.electron.silentKeeps.add(window);
    this.invoke(window, "desktop:setUnsavedText", drafts.length > 0, drafts);
  }

  public async copyAsync(window: FakeMainProcessWindow, texts: ReadonlyMap<string, string>, drafts: readonly string[]): Promise<boolean> {
    const payload = [...texts].map(([key, text]) => ({ module: "notes", text: { key, name: `Draft ${key}`, text, hasFiles: false } }));
    return await this.invoke(window, "desktop:keepTexts", payload, payload.length === drafts.length, drafts) === true;
  }

  public async startKeepingAsync(window: FakeMainProcessWindow, text: string): Promise<boolean> {
    return await this.invoke(window, "desktop:keepTexts", [{ module: "notes", text: { key: "plan", name: "Your plan", text, hasFiles: false } }], true) === true;
  }

  public async answerAsync(window: FakeMainProcessWindow, kind: string, count: number, hasFailed: boolean = false): Promise<void> {
    await Condition.waitAsync(() => QuittingWindows.requestsOf(window, kind).length >= count);
    this.invoke(window, "desktop:closeAnswer", QuittingWindows.requestsOf(window, kind)[count - 1], !hasFailed, hasFailed ? [QuittingWindows.FAILURE] : []);
  }

  public answerLate(window: FakeMainProcessWindow, requestId: unknown): void {
    this.invoke(window, "desktop:closeAnswer", requestId, true, []);
  }

  public showQuestion(window: FakeMainProcessWindow): void {
    if (!window.isGone)
      this.electron.ipcMain.send("desktop:quitShown", MainProcessStartFixture.trustedEvent("linux", window.id));
  }

  public asks(window: FakeMainProcessWindow, number: number): boolean {
    return window.webContents.sent.some(t => t[0] === "desktop:quitQuestion" && !Object.isNull(t[1]) && JsonReader.fromValue(t[1]).readInteger("number") === number);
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

  public openPage(window: FakeMainProcessWindow): void {
    this.electron.ipcMain.send("desktop:page", MainProcessStartFixture.trustedEvent("linux", window.id), "page");
  }

  public async turnOffAsync(window: FakeMainProcessWindow, moduleId: string): Promise<void> {
    Assert.areEqual(true, await this.invoke(window, "desktop:takeSwitchTurn"));
    Assert.areEqual(true, this.invoke(window, "desktop:startTurnOff", [moduleId]));
    Assert.areEqual(true, this.invoke(window, "desktop:commitSwitch"));
    this.invoke(window, "desktop:endSwitchTurn", true);
  }

  public noteApplied(window: FakeMainProcessWindow): void {
    this.electron.ipcMain.send("desktop:noteSwitchApplied", MainProcessStartFixture.trustedEvent("linux", window.id), 1);
  }

  public modulesOf(window: FakeMainProcessWindow): string {
    return window.webContents.sent.filter(t => t[0] === "desktop:holdInput").map(t => t.slice(1).map(String).join(" ")).join("|");
  }

  public static holdsOf(window: FakeMainProcessWindow): string {
    return window.webContents.sent.filter(t => t[0] === "desktop:holdInput").map(t => String(t[1])).join(",");
  }

  public static requestsOf(window: FakeMainProcessWindow, kind: string): readonly unknown[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:closeRequest" && t[2] === kind).map(t => t[1]);
  }

  public static async takeTurnAsync(): Promise<void> {
    do
      await setImmediate();
    while (process.getActiveResourcesInfo().some(t => t.startsWith("FSReq")));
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

  public static async runInMemoryAsync(test: (windows: QuittingWindows, store: FakeDeviceFileStore) => Promise<void>, count: number = 2): Promise<void> {
    const store = new FakeDeviceFileStore();
    const windows = await QuittingWindows.startAsync(String.empty, count, new FakeDeviceFiles(store));
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      await test(windows, store);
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

class DraftInAnyOrder {
  public readonly id: number;
  public readonly isWritable: boolean;
  public edits: number = 0;
  private handed: number = 0;

  public constructor(id: number, isWritable: boolean) {
    this.id = id;
    this.isWritable = isWritable;
  }

  public get key(): string {
    return `draft-${this.id}`;
  }

  public get text(): string {
    return `Edit ${this.edits}`;
  }

  public get handedText(): string {
    return `Edit ${this.handed}`;
  }

  public get handedName(): string {
    return `${this.id} ${this.handed}`;
  }

  public get name(): string {
    return `${this.id} ${this.edits}`;
  }

  public handOver(): void {
    this.handed = this.edits;
  }
}

class PageInAnyOrder {
  public readonly window: FakeMainProcessWindow;
  public readonly drafts: readonly DraftInAnyOrder[];
  private readonly windows: QuittingWindows;
  private answered: number = 0;
  private saved: number = 0;

  public constructor(windows: QuittingWindows, window: FakeMainProcessWindow, drafts: readonly DraftInAnyOrder[]) {
    this.windows = windows;
    this.window = window;
    this.drafts = drafts;
  }

  public start(): void {
    this.windows.report(this.window, this.drafts.map(t => t.name));
  }

  public edit(): void {
    if (!this.window.isGone && !QuittingWindows.holdsOf(this.window).endsWith("true"))
      for (const draft of this.drafts.filter(t => t.isWritable))
        draft.edits++;
  }

  public async copyAsync(): Promise<boolean> {
    if (this.window.isGone)
      return false;
    const writable = this.drafts.filter(t => t.isWritable);
    for (const draft of this.drafts)
      draft.handOver();
    const isKept = await this.windows.copyAsync(this.window, new Map(writable.map(t => [t.key, t.text])), [...writable, ...this.drafts.filter(t => !t.isWritable)].map(t => t.name));
    return isKept && writable.length === this.drafts.length;
  }

  public async answerAsync(): Promise<void> {
    const isKept = await this.copyAsync();
    const keeps = QuittingWindows.requestsOf(this.window, "Keep").length;
    if (!this.window.isGone && keeps > this.answered) {
      this.answered = keeps;
      await this.windows.answerAsync(this.window, "Keep", keeps, !isKept);
    }
  }

  public async saveAsync(isOnDisk: (draft: DraftInAnyOrder) => boolean): Promise<void> {
    const saves = QuittingWindows.requestsOf(this.window, "Save").length;
    if (!this.window.isGone && saves > this.saved) {
      await this.windows.answerAsync(this.window, "Save", saves, this.saved > 0 && !this.drafts.every(isOnDisk));
      this.saved = saves;
    }
  }
}

class PersonInAnyOrder {
  public readonly story: string[] = [];
  public readonly wrong: Set<string> = new Set();
  private readonly windows: QuittingWindows;
  private readonly store: FakeDeviceFileStore;
  private readonly pages: readonly PageInAnyOrder[];
  private readonly named: Map<number, ReadonlySet<string>> = new Map();
  private readonly judged: Set<PageInAnyOrder> = new Set();
  private agreed: ReadonlySet<string> = new Set();
  private held: number | null = null;

  public constructor(windows: QuittingWindows, store: FakeDeviceFileStore, drafts: readonly string[]) {
    let id = 0;
    this.windows = windows;
    this.store = store;
    this.pages = drafts.map((t, index) => new PageInAnyOrder(windows, index === 0 ? windows.first : windows.second, [...t].map(u => new DraftInAnyOrder(++id, u === "w"))));
  }

  public async startAsync(isQuitNow: boolean): Promise<void> {
    const stopped = Promise.withResolvers<Response>();
    this.windows.connection.deferred.set("desktop.stop", () => stopped.promise);
    for (const page of this.pages) {
      const { onSent } = page.window.webContents;
      page.window.webContents.onSent = (channel, values) => {
        onSent?.(channel, values);
        if (channel === "desktop:quitQuestion" && !Object.isNull(values[0]))
          this.hear(page, JsonReader.fromValue(values[0]));
      };
      page.start();
    }
    this.windows.quit();
    await Condition.waitAsync(() => QuittingWindows.requestsOf(this.windows.first, "Save").length > 0);
    await this.goOnAsync();
    if (isQuitNow)
      mock.timers.tick(2_000);
    else
      stopped.resolve(Response.success("r", {}));
    await this.goOnAsync();
  }

  public async takeAsync(step: string): Promise<void> {
    const { held } = this;
    this.held = null;
    this.story.push(step);
    if (step === "edit")
      for (const page of this.pages)
        page.edit();
    else if (step === "copy" || step === "fail")
      await this.copyAsync(step === "fail");
    else if (step === "cancel") {
      if (this.windows.choose("Cancel"))
        this.agreed = new Set();
    }
    else if (step === "close")
      this.windows.first.close();
    else
      this.held = this.question;
    await this.goOnAsync();
    if (!Object.isNull(held))
      await this.pressAsync(held);
    await this.goOnAsync();
  }

  public async finishAsync(): Promise<void> {
    for (let round = 0; round < 20 && !this.windows.hasEnded; round++) {
      this.story.push("finish");
      for (const answer of this.windows.electron.dialog.pendingBoxes.splice(0))
        answer({ response: this.windows.electron.dialog.boxes.at(-1)?.options.cancelId ?? 0, checkboxChecked: false });
      await this.copyAsync(false);
      await this.goOnAsync();
      if (Object.isNull(this.question) || !await this.pressAsync(this.question))
        this.windows.quit();
      await this.goOnAsync();
      mock.timers.tick(2_000);
      await this.goOnAsync();
    }
    if (!this.windows.hasEnded)
      this.wrong.add("its end");
  }

  private get question(): number | null {
    return this.windows.numbers.length === 0 ? null : Math.max(...this.windows.numbers);
  }

  private async pressAsync(number: number): Promise<boolean> {
    for (const page of this.pages.filter(t => this.windows.asks(t.window, number)))
      await page.copyAsync();
    const isTaken = this.windows.choose("QuitNow", number);
    if (isTaken) {
      this.story.push(`quit-now-${number}`);
      this.agreed = this.named.get(number) ?? new Set();
    }
    return isTaken;
  }

  private async copyAsync(isFailing: boolean): Promise<void> {
    this.store.writeFailure = isFailing ? new Error("ENOSPC: no space left on device") : undefined;
    for (const page of this.pages)
      await page.answerAsync();
    this.store.writeFailure = undefined;
  }

  private async goOnAsync(): Promise<void> {
    for (let turn = 0; turn < 4; turn++) {
      await QuittingWindows.takeTurnAsync();
      for (const page of this.pages)
        await page.saveAsync(t => this.isOnDisk(t));
      for (const page of this.pages)
        this.windows.showQuestion(page.window);
    }
    for (const page of this.pages.filter(t => (this.windows.hasEnded || t.window.isGone) && !this.judged.has(t))) {
      this.judged.add(page);
      for (const draft of page.drafts)
        if (!this.isOnDisk(draft) && !this.agreed.has(draft.name))
          this.wrong.add(draft.name);
    }
  }

  private hear(page: PageInAnyOrder, question: JsonReader): void {
    const notice = question.readObject("notice");
    const number = question.readInteger("number");
    const asked = notice.readString("quitText") === "Close now" ? [page] : this.pages.filter(t => !t.window.isGone);
    const drafts = asked.flatMap(t => t.drafts);
    const promises = notice.readStringArray("paragraphs");
    const named = notice.readBoolean("losesText") ? drafts.filter(t => !promises.includes(`Draft ${t.key} is kept for next time.`)).map(t => t.handedName) : [];
    this.named.set(number, new Set(named));
    for (const draft of drafts)
      if (!this.isOnDisk(draft, draft.handedText) && !named.includes(draft.handedName))
        this.wrong.add(`${draft.handedName}, which question ${number} doesn't name`);
  }

  private isOnDisk(draft: DraftInAnyOrder, text: string = draft.text): boolean {
    const texts = Object.isNull(this.store.kept) ? [] : JsonReader.fromValue(this.store.kept).readObjectArray("texts");
    return texts.some(t => t.readObject("text").readString("key") === draft.key && t.readObject("text").readString("text") === text);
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
  public async endsOnlyItsOwnHoldWhenItIsCancelledWhileTheModuleThatWasTurnedOffLeaves(): Promise<void> {
    await QuittingWindows.runAsync(async windows => {
      for (const window of [windows.first, windows.second])
        windows.openPage(window);
      await windows.turnOffAsync(windows.first, "notes");
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      windows.type(windows.first);
      await windows.answerAsync(windows.second, "Save", 1);
      await windows.answerAsync(windows.first, "Keep", 1, true);
      await Condition.waitAsync(() => windows.notices.length > 0);

      Assert.isTrue(windows.choose("Cancel"));
      await Condition.waitAsync(() => windows.modulesOf(windows.second).split("|").length === 3);
      const cancelled = windows.modulesOf(windows.second);
      for (const window of [windows.first, windows.second])
        windows.noteApplied(window);

      Assert.areEqual("true notes|true notes|true notes", cancelled);
      Assert.areEqual(`${cancelled}|false `, windows.modulesOf(windows.second));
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
  @TestData(true)
  @TestData(false)
  public async asksAgainWhenADraftTheQuestionSaidIsKeptNoLongerIs(isBeforeTheAnswer: boolean): Promise<void> {
    await QuittingWindows.runInMemoryAsync(async windows => {
      const text = new Map([["A", "Ship it."]]);
      windows.report(windows.first, ["1 0", "2 0"]);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 1);
      await windows.copyAsync(windows.first, text, ["1 1", "2 0"]);
      await windows.answerAsync(windows.first, "Keep", 1, true);
      await Condition.waitAsync(() => windows.numbers.length === 1);
      const promised = windows.paragraphs.includes("Draft A is kept for next time.");
      const isTaken = !isBeforeTheAnswer && windows.choose("QuitNow", windows.numbers[0]);
      if (isBeforeTheAnswer)
        await windows.copyAsync(windows.first, new Map(), ["1 1", "2 0"]);
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Keep").length === 2);
      await windows.copyAsync(windows.first, new Map(), ["1 1", "2 0"]);
      await windows.answerAsync(windows.first, "Keep", 2, true);
      await Condition.waitAsync(() => windows.hasEnded || windows.numbers.length === 2);
      const isOpen = !windows.hasEnded;
      const isOldTaken = windows.choose("QuitNow", windows.numbers[0]);

      Assert.areEqual(`true ${!isBeforeTheAnswer} true false`, `${promised} ${isTaken} ${isOpen} ${isOldTaken}`);
      Assert.isTrue(windows.choose("Cancel"));
    }, 1);
  }

  @TestMethod
  @TestData(false, "false")
  @TestData(true, "false,true")
  public async asksAgainWhileTheRuntimeStopsOnlyForTextThePersonDidNotAgreeToLose(hasMore: boolean, warnings: string): Promise<void> {
    await QuittingWindows.runInMemoryAsync(async windows => {
      const stopped = Promise.withResolvers<Response>();
      windows.connection.deferred.set("desktop.stop", () => stopped.promise);
      windows.electron.answersCloseAsks = false;
      windows.type(windows.first);
      windows.quit();
      mock.timers.tick(5_000);
      await Condition.waitAsync(() => windows.electron.dialog.pendingBoxes.length > 0);
      windows.electron.dialog.pendingBoxes.shift()?.({ response: 1, checkboxChecked: false });
      await windows.answerAsync(windows.second, "Ask", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      mock.timers.tick(5_000);
      await Condition.waitAsync(() => windows.connection.calls.includes("desktop.stop"));
      mock.timers.tick(2_000);
      await Condition.waitAsync(() => windows.numbers.length > 0);
      windows.showQuestion(windows.first);
      windows.showQuestion(windows.second);
      if (hasMore) {
        windows.type(windows.second);
        Assert.isTrue(windows.choose("QuitNow"));
      }
      else
        stopped.resolve(Response.success("r", {}));
      for (let turn = 0; turn < 30 && !windows.hasEnded; turn++) {
        await QuittingWindows.takeTurnAsync();
        if (turn % 10 === 9)
          mock.timers.tick(5_000);
      }

      Assert.isTrue(windows.hasEnded);
      Assert.areEqual(warnings, windows.notices.split(",").map(t => t.split(" ").at(-1)).join(","));
    });
  }

  @TestMethod
  public async asksNoWindowAgainOnceTheQuitIsCancelledAndStillAsksBeforeAnOrdinaryCloseLosesText(): Promise<void> {
    await QuittingWindows.runInMemoryAsync(async windows => {
      windows.electron.silentKeeps.add(windows.first);
      windows.electron.silentKeeps.add(windows.second);
      windows.type(windows.first);
      windows.quit();
      await windows.answerAsync(windows.first, "Save", 1);
      await windows.answerAsync(windows.second, "Save", 1);
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.second, "Keep").length === 1);
      await windows.answerAsync(windows.first, "Keep", 1);
      windows.type(windows.first);
      mock.timers.tick(2_000);
      await Condition.waitAsync(() => windows.numbers.length > 0);
      Assert.isTrue(windows.choose("Cancel"));
      for (let turn = 0; turn < 10; turn++)
        await setImmediate();
      mock.timers.tick(10_000);
      for (let turn = 0; turn < 10; turn++)
        await setImmediate();
      const asked = [windows.first, windows.second].map(t => QuittingWindows.requestsOf(t, "Keep").length).join(",");
      for (const window of [windows.first, windows.second])
        for (const id of QuittingWindows.requestsOf(window, "Keep"))
          windows.answerLate(window, id);
      await setImmediate();
      const before = windows.numbers.length;
      windows.first.close();
      await Condition.waitAsync(() => QuittingWindows.requestsOf(windows.first, "Save").length === 2);
      mock.timers.tick(60_000);
      for (let turn = 0; turn < 10; turn++)
        await setImmediate();

      Assert.areEqual("1,1", asked);
      Assert.areEqual("true,false", QuittingWindows.holdsOf(windows.first));
      Assert.isFalse(windows.first.isGone);
      Assert.areEqual(before + 1, windows.numbers.length);
      Assert.isTrue(windows.notices.endsWith(" true"));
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
  @TestData(true, "wr")
  @TestData(true, "w,r")
  @TestData(false, "wr")
  @TestData(false, "w,w")
  public async losesNoDraftThatTheAnsweredQuestionDidNotNameInAnyOrderOfThreeSteps(isQuitNow: boolean, drafts: string): Promise<void> {
    const wrong: string[] = [];
    const pages = drafts.split(",");
    for (const steps of QuitTextsTests.ordersOf(["edit", "copy", "fail", "cancel", "close", "hold"], 3).filter(t => t.at(-1) !== "hold"))
      await QuittingWindows.runInMemoryAsync(async (windows, store) => {
        const person = new PersonInAnyOrder(windows, store, pages);
        await person.startAsync(isQuitNow);
        for (const step of steps)
          await person.takeAsync(step);
        await person.finishAsync();
        if (person.wrong.size > 0)
          wrong.push(`lost ${[...person.wrong].join(", ")} (${person.story.join(" ")})`);
      }, pages.length);

    Assert.areEqual(String.empty, wrong.slice(0, 5).join("\n"));
  }

  private static ordersOf(steps: readonly string[], count: number): readonly (readonly string[])[] {
    return count === 0 ? [[]] : steps.flatMap(t => QuitTextsTests.ordersOf(steps.filter(u => u !== t), count - 1).map(u => [t, ...u]));
  }
}
