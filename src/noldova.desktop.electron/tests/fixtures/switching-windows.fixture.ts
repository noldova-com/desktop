/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { Condition } from "./condition.fixture.js";
import { FakeElectron } from "./fake-electron.fixture.js";
import { MainProcessStartFixture } from "./main-process-start.fixture.js";
import { SwitchingWindow } from "./switching-window.fixture.js";

export class SwitchingWindows {
  private readonly electron: FakeElectron;
  private readonly windows: readonly SwitchingWindow[];
  private readonly problems: string[] = [];
  private pages: number = 0;
  private isTurningOff: boolean = false;

  private constructor(electron: FakeElectron) {
    this.electron = electron;
    this.windows = electron.windows.map(t => new SwitchingWindow(t));
    for (const window of this.windows)
      this.openPage(window);
  }

  public static async startAsync(): Promise<SwitchingWindows> {
    const electron = new FakeElectron();
    await MainProcessStartFixture.startReadyAsync("linux", undefined, electron, undefined, undefined, undefined, undefined, null, true);
    electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent("linux"), "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 2);
    for (const window of electron.windows)
      await MainProcessStartFixture.showAsync(electron, "linux", window);
    return new SwitchingWindows(electron);
  }

  public get steps(): readonly string[] {
    return [...this.windows.flatMap((t, index) => t.steps.map(u => `${u} ${index}`)), ...this.windows.slice(1).some(t => t.isGone) ? [] : ["reload 1"]];
  }

  public takeProblems(): readonly string[] {
    return this.problems.splice(0);
  }

  public async runAsync(text: string): Promise<void> {
    const [step, index] = text.split(" ");
    const window = this.windows[Number(index)];
    if (Object.isUndefined(window))
      return;
    if (step === "off" || step === "on")
      this.ask(window, step === "off");
    else if (step === "start") {
      window.hasStarted = true;
      this.invoke(window, "desktop:startTurnOff", ["notes", "tasks"]);
    }
    else if (step === "write")
      this.write(window);
    else if (step === "fail") {
      window.forget();
      void this.invoke(window, "desktop:endSwitchTurn", false);
    }
    else if (step === "exit")
      this.exit(window);
    else if (step === "apply")
      this.apply(window);
    else
      this.reload(window);
    await new Promise(resolve => setImmediate(resolve));
    this.check();
  }

  public async endAsync(): Promise<void> {
    for (let step = this.findEnding(); !Object.isUndefined(step); step = this.findEnding())
      await this.runAsync(step);
    if (this.windows.some(t => t.isBehind || t.isAsking))
      this.problems.push("a window waits at the end");
    for (const window of this.windows) {
      if (window.isGone)
        this.reload(window);
      window.clear();
    }
  }

  private findEnding(): string | undefined {
    return this.steps.find(t => /^(start|write|apply)/u.test(t));
  }

  private ask(window: SwitchingWindow, isOff: boolean): void {
    const page = window.page;
    window.isAsking = true;
    window.isOff = isOff;
    void Promise.resolve(this.invoke(window, "desktop:takeSwitchTurn")).then(t => {
      if (window.page !== page)
        return;
      window.hasTurn = t === true;
      if (this.windows.some(u => u.isBehind) || this.windows.filter(u => u.hasTurn).length !== 1)
        this.problems.push("a turn starts before every window applied the last one");
    });
  }

  private write(window: SwitchingWindow): void {
    this.commit(window);
    window.forget();
    void this.invoke(window, "desktop:endSwitchTurn", true);
  }

  private commit(window: SwitchingWindow): void {
    if (this.invoke(window, "desktop:commitSwitch") !== true)
      this.problems.push("a switch can't be written in its own turn");
    for (const open of this.windows)
      open.isBehind = !open.isGone;
    this.isTurningOff = window.isOff;
  }

  private exit(window: SwitchingWindow): void {
    if (window.canWrite)
      this.commit(window);
    window.forget();
    window.isBehind = false;
    window.isGone = true;
    window.page = String.empty;
    window.exit();
  }

  private apply(window: SwitchingWindow): void {
    window.isBehind = false;
    this.send(window, "desktop:noteSwitchApplied", window.turn);
  }

  private reload(window: SwitchingWindow): void {
    window.forget();
    window.isGone = false;
    window.turn = null;
    this.openPage(window);
    window.isBehind = this.windows.some(t => t !== window && t.isBehind);
    window.turn = SwitchingWindows.turnOf(this.invoke(window, "desktop:readInputHold"));
  }

  private check(): void {
    const isHeld = this.windows.some(t => t.hasStarted) || (this.isTurningOff && this.windows.some(t => t.isBehind));
    for (const window of this.windows)
      if (window.isHeld !== isHeld)
        this.problems.push(isHeld ? "a window takes input before every window applied the switch to off" : "a window takes no input after the switch");
  }

  private openPage(window: SwitchingWindow): void {
    window.page = `page-${++this.pages}`;
    this.send(window, "desktop:page", window.page);
  }

  private static turnOf(hold: unknown): number | null {
    const turn = JsonReader.parse(JSON.stringify(hold)).readValue("turn");
    return Object.isNumber(turn) ? turn : null;
  }

  private send(window: SwitchingWindow, channel: string, value: unknown): void {
    this.electron.ipcMain.send(channel, MainProcessStartFixture.trustedEvent("linux", window.id), value);
  }

  private invoke(window: SwitchingWindow, channel: string, ...values: readonly unknown[]): unknown {
    return this.electron.ipcMain.invoke(channel, MainProcessStartFixture.trustedEvent("linux", window.id), ...values);
  }
}
