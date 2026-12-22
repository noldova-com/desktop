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
  public static start(program: IEndingProgram, limit: number = Resources.exitLimit): void {
    setTimeout(() => ExitGuard.end(program, limit), limit).unref();
  }

  private static end(program: IEndingProgram, limit: number): void {
    const resources = program.getActiveResourcesInfo();
    if (resources.some(t => Resources.threadRequests.includes(t))) {
      program.stderr.write(Resources.formatExitKilled(limit, String(program.exitCode), resources), () => program.kill(program.pid, Resources.killSignal));
      return;
    }
    try {
      program.stderr.write(Resources.formatExitForced(limit, resources));
    }
    finally {
      program.exit();
    }
  }
}
