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

export class KeyOrderFixture {
  private readonly mainProcess: MainProcessFixture;
  private readonly atHost: JSHandle<IPressEntry[]>;

  private constructor(mainProcess: MainProcessFixture, atHost: JSHandle<IPressEntry[]>) {
    this.mainProcess = mainProcess;
    this.atHost = atHost;
  }

  public static async startAsync(mainProcess: MainProcessFixture): Promise<KeyOrderFixture> {
    const atHost = await mainProcess.application.evaluateHandle(async ({ webContents }) => {
      const entries: IPressEntry[] = [];
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (first === undefined)
        return entries;
      const send = first.sendInputEvent.bind(first);
      first.sendInputEvent = event => {
        entries.push({ name: `sent ${event.type}${"keyCode" in event ? ` ${event.keyCode}` : ""}`, time: Date.now() });
        send(event);
      };
      first.on("before-input-event", (_event, input) => {
        entries.push({ name: `saw ${input.type} ${input.key}`, time: Date.now() });
      });
      await first.executeJavaScript("globalThis.keyOrder = []; addEventListener(\"keydown\", event => { globalThis.keyOrder.push({ name: `got ${event.key}, made at ${Math.round(performance.timeOrigin + event.timeStamp)}`, time: Date.now() }); }, true);");
      return entries;
    });
    return new KeyOrderFixture(mainProcess, atHost);
  }

  public async sendDuringCopyAsync(shortcut: string, key: string): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, [copied, sent]) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      let presses = 0;
      first?.on("before-input-event", (_event, input) => {
        if (input.type !== "keyDown" || input.key.toUpperCase() !== copied)
          return;
        presses += 1;
        if (presses === 2)
          for (const type of ["keyDown", "keyUp"] as const)
            first.sendInputEvent({ type, keyCode: sent });
      });
    }, [shortcut, key] as const);
  }

  public async readAsync(): Promise<string> {
    const atHost = await this.atHost.evaluate(entries => entries.map(t => `${t.name} at ${String(t.time)}`));
    const inPage = await this.mainProcess.application.evaluate(async ({ webContents }) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return String(await first?.executeJavaScript("JSON.stringify(globalThis.keyOrder.map(t => `${t.name} at ${t.time}`))"));
    });
    return `host ${JSON.stringify(atHost)}, page ${inPage}`;
  }
}
