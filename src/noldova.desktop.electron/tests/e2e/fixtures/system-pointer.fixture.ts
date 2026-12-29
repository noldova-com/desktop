/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import type { IPoint } from "./off-cursor-placement.ts";
import { SystemMouse } from "./system-mouse.ts";

export class SystemPointerFixture {
  private static readonly LISTEN: string = `globalThis.pointedAt = null;
    addEventListener("pointermove", event => { globalThis.pointedAt = [Math.round(event.clientX), Math.round(event.clientY)]; }, true);`;
  private static readonly FORGET: string = "globalThis.pointedAt = null";
  private static readonly READ: string = "globalThis.pointedAt && [...globalThis.pointedAt, document.fullscreenElement !== null]";

  private readonly mainProcess: MainProcessFixture;
  private readonly mouse: SystemMouse;
  private step: number = 0;

  private constructor(mainProcess: MainProcessFixture, mouse: SystemMouse) {
    this.mainProcess = mainProcess;
    this.mouse = mouse;
  }

  public static async watchAsync(mainProcess: MainProcessFixture, mouse: SystemMouse): Promise<SystemPointerFixture> {
    const pointer = new SystemPointerFixture(mainProcess, mouse);
    await pointer.runInPageAsync(`void (() => { ${SystemPointerFixture.LISTEN} })()`);
    await mainProcess.window.evaluate(SystemPointerFixture.LISTEN);
    return pointer;
  }

  public async expectPageFollowsAsync(isFilling: boolean): Promise<void> {
    await this.expectFollowsAsync({ x: 60, y: 150 }, isFilling, async () => {
      const box = isFilling ? null : await this.mainProcess.window.locator("webview").first().boundingBox();
      return { x: box?.x ?? 0, y: box?.y ?? 0 };
    }, script => this.runInPageAsync(script));
  }

  public async expectWindowFollowsAsync(selector: string): Promise<void> {
    const box = await this.mainProcess.window.locator(selector).first().boundingBox();
    const at = { x: Math.round((box?.x ?? 0) + 20), y: Math.round((box?.y ?? 0) + 20) };
    await this.expectFollowsAsync(at, false, () => Promise.resolve({ x: 0, y: 0 }), script => this.mainProcess.window.evaluate<unknown>(script));
  }

  private async expectFollowsAsync(at: IPoint, isFilling: boolean, readEdgeAsync: () => Promise<IPoint>, runAsync: (script: string) => Promise<unknown>): Promise<void> {
    await expect(async () => {
      this.step = 1 - this.step;
      const next = { x: at.x + this.step * 8, y: at.y };
      const edge = await readEdgeAsync();
      await runAsync(SystemPointerFixture.FORGET);
      await this.mouse.moveAsync({ x: edge.x + next.x, y: edge.y + next.y });
      const isThereAsync = async (): Promise<boolean> => {
        const seen = await runAsync(SystemPointerFixture.READ);
        return Array.isArray(seen) && Math.abs(Number(seen[0]) - next.x) <= 1 && Math.abs(Number(seen[1]) - next.y) <= 1 && seen[2] === isFilling;
      };
      await expect.poll(isThereAsync, { timeout: 1_000 }).toBe(true);
    }).toPass({ timeout: 20_000 });
  }

  private runInPageAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, code) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return await guest?.executeJavaScript(code) as unknown;
    }, script);
  }
}
