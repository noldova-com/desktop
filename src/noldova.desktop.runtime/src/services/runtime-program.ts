/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { ExitGuard } from "./lifetime/exit-guard.js";
import { RuntimeEntry } from "./runtime-entry.js";

export class RuntimeProgram {
  public static async runAsync(limit: number = Resources.exitLimit): Promise<void> {
    await RuntimeEntry.settleAsync(
      RuntimeEntry.runAsync(process.argv.slice(Resources.entryArgumentsStart), process.platform, process.env, process, process.stderr), process.stderr, process);
    ExitGuard.start(process, limit);
  }
}
