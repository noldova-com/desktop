/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class ProcessSignals {
  public static send(processId: number, signal: NodeJS.Signals): void {
    try {
      process.kill(processId, signal);
    }
    catch (error) {
      if (!ProcessSignals.isMissing(error))
        throw error;
    }
  }

  public static isRunning(processId: number): boolean {
    try {
      process.kill(processId, Resources.probeSignal);
      return true;
    }
    catch (error) {
      return !ProcessSignals.isMissing(error);
    }
  }

  public static async waitAsync(condition: () => boolean | Promise<boolean>, milliseconds: number): Promise<boolean> {
    const deadline = Date.now() + milliseconds;
    while (!await condition()) {
      if (Date.now() >= deadline)
        return false;
      await delay(Resources.processPollMilliseconds);
    }
    return true;
  }

  public static async waitForAsync<T>(promise: Promise<T>, milliseconds: number): Promise<T | undefined> {
    const timeout = new AbortController();
    try {
      return await Promise.race([promise, delay(milliseconds, undefined, { signal: timeout.signal })]);
    }
    finally {
      timeout.abort();
    }
  }

  public static isRefused(error: unknown): boolean {
    return SystemErrorCode.is(error, Resources.refusedProcessCode);
  }

  private static isMissing(error: unknown): boolean {
    return SystemErrorCode.is(error, Resources.missingProcessCode);
  }
}
