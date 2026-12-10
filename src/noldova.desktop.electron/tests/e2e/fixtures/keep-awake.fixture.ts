/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { expect } from "@playwright/test";

import { CliFixture } from "./cli.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";

export class KeepAwakeFixture {
  public static readonly BLOCK_IDS: number = 64;
  public static readonly TIMEOUT: number = 20_000;
  public static readonly INTERVAL: number = 500;

  public static async isHeldAsync(mainProcess: MainProcessFixture): Promise<boolean> {
    return await mainProcess.application.evaluate(
      ({ powerSaveBlocker }, count) => [...Array(count).keys()].some(t => powerSaveBlocker.isStarted(t)),
      KeepAwakeFixture.BLOCK_IDS
    );
  }

  public static async waitHeldAsync(mainProcess: MainProcessFixture, held: boolean): Promise<void> {
    await expect.poll(() => KeepAwakeFixture.isHeldAsync(mainProcess), { timeout: KeepAwakeFixture.TIMEOUT, intervals: [KeepAwakeFixture.INTERVAL] })
      .toBe(held);
  }

  public static async runAsync(mainProcess: MainProcessFixture, command: string): Promise<void> {
    await CliFixture.runAsync("run", command, "--data-dir", mainProcess.dataDirectory);
  }
}
