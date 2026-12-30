/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IEndingProgram } from "../../interfaces/i-ending-program.js";
import { Resources } from "../../resources.js";

export class ExitGuard {
  public static start(program: IEndingProgram, limit: number, role: string): void {
    setTimeout(() => ExitGuard.end(program, limit, role), limit).unref();
  }

  private static end(program: IEndingProgram, limit: number, role: string): void {
    program.stderr.write(Resources.formatExitForced(role, limit, String(program.exitCode), program.getActiveResourcesInfo()),
      () => program.kill(program.pid, Resources.killSignal));
  }
}
