/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JSHandle } from "@playwright/test";

import type { IPressEntry } from "./i-press-entry.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";

export class PressRecordFixture {
  public static readonly pageScript = "globalThis.record = []; for (const type of [\"pointerdown\", \"mousedown\", \"mouseup\", \"keydown\", \"focus\", \"blur\"]) addEventListener(type, event => { globalThis.record.push({ name: type, time: performance.timeOrigin + event.timeStamp }); }, true); document.addEventListener(\"visibilitychange\", event => { globalThis.record.push({ name: document.visibilityState, time: performance.timeOrigin + event.timeStamp }); });";

  private readonly mainProcess: MainProcessFixture;
  private readonly inWindow: JSHandle<IPressEntry[]>;
  private readonly atView: JSHandle<IPressEntry[]>;

  private constructor(mainProcess: MainProcessFixture, inWindow: JSHandle<IPressEntry[]>, atView: JSHandle<IPressEntry[]>) {
    this.mainProcess = mainProcess;
    this.inWindow = inWindow;
    this.atView = atView;
  }

  public static async startAsync(mainProcess: MainProcessFixture): Promise<PressRecordFixture> {
    const inWindow = await mainProcess.window.evaluateHandle(() => {
      const entries: IPressEntry[] = [];
      for (const type of ["pointerdown", "mousedown", "mouseup", "keydown"])
        addEventListener(type, event => {
          entries.push({ name: `${type} on ${event.target instanceof Element ? event.target.localName : "no element"}`, time: performance.timeOrigin + event.timeStamp });
        }, true);
      return entries;
    });
    const atView = await mainProcess.application.evaluateHandle(({ webContents }) => {
      const entries: IPressEntry[] = [];
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      first?.on("input-event", (_event, input) => {
        if (["mouseDown", "mouseUp", "rawKeyDown", "keyDown"].includes(input.type))
          entries.push({ name: input.type, time: Date.now() });
      });
      return entries;
    });
    return new PressRecordFixture(mainProcess, inWindow, atView);
  }

  public async clearAsync(): Promise<void> {
    await this.inWindow.evaluate(entries => { entries.length = 0; });
    await this.atView.evaluate(entries => { entries.length = 0; });
  }

  public async readAsync(pressedAt: number): Promise<string> {
    const inWindow = await this.inWindow.evaluate((entries, at) =>
      JSON.stringify({ got: entries.map(t => `${t.name} ${String(Math.round(t.time - at))}`), box: document.querySelector("webview")?.getBoundingClientRect(), hasFocus: document.hasFocus() }), pressedAt);
    const atView = await this.atView.evaluate((entries, at) => entries.map(t => `${t.name} ${String(Math.round(t.time - at))}`), pressedAt);
    const [isFocused, inPage] = await this.mainProcess.application.evaluate(async ({ webContents }, at) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const page: unknown = await first?.executeJavaScript(`JSON.stringify({ got: globalThis.record.map(t => t.name + " " + Math.round(t.time - ${String(at)})), start: Math.round(performance.timeOrigin - ${String(at)}), paints: performance.getEntriesByType("paint").map(t => t.name + " " + Math.round(performance.timeOrigin + t.startTime - ${String(at)})), visibility: document.visibilityState, hasFocus: document.hasFocus() })`);
      return [first?.isFocused(), String(page)];
    }, pressedAt);
    return `window ${inWindow}, view ${JSON.stringify({ got: atView, isFocused })}, page ${String(inPage)}`;
  }
}
