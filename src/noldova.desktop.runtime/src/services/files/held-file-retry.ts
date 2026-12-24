/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setTimeout as delay } from "node:timers/promises";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class HeldFileRetry {
  public static async runAsync(action: () => Promise<void>, pauseMilliseconds: number = Resources.replaceRetryDelay): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await action();
        return;
      }
      catch (error) {
        if (attempt >= Resources.replaceAttempts || !SystemErrorCode.isAny(error, Resources.busyFileErrorCodes))
          throw error;
      }
      await delay(pauseMilliseconds);
    }
  }
}
