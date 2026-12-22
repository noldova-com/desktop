/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MainProcessFixture } from "./main-process.fixture.ts";

export class PressRecordFixture {
  public static readonly pageScript = "globalThis.record = []; for (const type of [\"pointerdown\", \"mousedown\", \"mouseup\", \"keydown\", \"focus\", \"blur\"]) addEventListener(type, event => { globalThis.record.push([type, performance.timeOrigin + event.timeStamp]); }, true); document.addEventListener(\"visibilitychange\", event => { globalThis.record.push([document.visibilityState, performance.timeOrigin + event.timeStamp]); });";

  private readonly mainProcess: MainProcessFixture;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public static async startAsync(mainProcess: MainProcessFixture): Promise<PressRecordFixture> {
    await mainProcess.window.evaluate(() => {
      const record: [string, number][] = [];
      Object.assign(globalThis, { pressRecord: record });
      for (const type of ["pointerdown", "mousedown", "mouseup", "keydown"])
        addEventListener(type, event => { record.push([`${type} on ${event.target instanceof Element ? event.target.localName : "no element"}`, performance.timeOrigin + event.timeStamp]); }, true);
    });
    await mainProcess.application.evaluate(({ webContents }) => {
      const record: [string, number][] = [];
      Object.assign(globalThis, { pressRecord: record });
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      first?.on("input-event", (_event, input) => {
        if (["mouseDown", "mouseUp", "rawKeyDown", "keyDown"].includes(input.type))
          record.push([input.type, Date.now()]);
      });
    });
    return new PressRecordFixture(mainProcess);
  }

  public async clearAsync(): Promise<void> {
    await this.mainProcess.window.evaluate(() => { Reflect.get(globalThis, "pressRecord").length = 0; });
    await this.mainProcess.application.evaluate(() => { Reflect.get(globalThis, "pressRecord").length = 0; });
  }

  public async readAsync(pressedAt: number): Promise<string> {
    const inWindow = await this.mainProcess.window.evaluate(at => {
      const record: readonly (readonly [string, number])[] = Reflect.get(globalThis, "pressRecord");
      const box = document.querySelector("webview")?.getBoundingClientRect();
      return JSON.stringify({ got: record.map(([name, time]) => `${name} ${String(Math.round(time - at))}`), box, hasFocus: document.hasFocus() });
    }, pressedAt);
    const [atView, inPage] = await this.mainProcess.application.evaluate(async ({ webContents }, at) => {
      const record: readonly (readonly [string, number])[] = Reflect.get(globalThis, "pressRecord");
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const page: unknown = await first?.executeJavaScript(`JSON.stringify({ got: globalThis.record.map(([name, time]) => name + " " + Math.round(time - ${String(at)})), start: Math.round(performance.timeOrigin - ${String(at)}), paints: performance.getEntriesByType("paint").map(t => t.name + " " + Math.round(performance.timeOrigin + t.startTime - ${String(at)})), visibility: document.visibilityState, hasFocus: document.hasFocus() })`);
      return [JSON.stringify({ got: record.map(([name, time]) => `${name} ${String(Math.round(time - at))}`), isFocused: first?.isFocused() }), String(page)];
    }, pressedAt);
    return `window ${inWindow}, view ${String(atView)}, page ${String(inPage)}`;
  }
}
