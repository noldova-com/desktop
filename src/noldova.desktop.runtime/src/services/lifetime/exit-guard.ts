/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../resources.js";

export class ExitGuard {
  public static start(program: NodeJS.Process): void {
    setTimeout(() => ExitGuard.end(program), Resources.exitLimit).unref();
  }

  private static end(program: NodeJS.Process): void {
    try {
      program.stderr.write(Resources.formatExitForced(Resources.exitLimit, program.getActiveResourcesInfo()));
    }
    finally {
      program.exit();
    }
  }
}
