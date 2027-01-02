/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Page, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";

export class NewWindowFixture {
  private static readonly KEY: string = "ControlOrMeta+Shift+N";
  private static readonly TIMEOUT: number = 20_000;

  public static async openAsync(mainProcess: MainProcessFixture, openAsync: () => Promise<void> = () => mainProcess.window.keyboard.press(NewWindowFixture.KEY)): Promise<Page> {
    const before = new Set(mainProcess.application.windows());
    const find = (): Page | undefined => mainProcess.application.windows().find(t => !before.has(t) && t.url() === mainProcess.window.url());
    await openAsync();
    await expect.poll(() => find() !== undefined, { timeout: NewWindowFixture.TIMEOUT }).toBe(true);
    const opened = find();
    if (opened === undefined)
      throw new Error("The new window closed before the test could use it.");
    return opened;
  }
}
