/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";
import type { ElectronBinary } from "../desktop/electron-binary.ts";

export class InstallElectron {
  private readonly electron: ElectronBinary;
  private readonly output: Writable;

  public constructor(electron: ElectronBinary, output: Writable) {
    this.electron = electron;
    this.output = output;
  }

  public async runAsync(commandArguments: readonly string[]): Promise<number> {
    if (commandArguments.length > 0) {
      this.output.write(Resources.installElectronUsage);
      return Resources.usageExitCode;
    }
    try {
      await this.electron.installAsync(this.output);
      return 0;
    }
    catch (error) {
      if (!(error instanceof BuildException))
        throw error;
      this.output.write(Resources.formatOutputLine(error.message));
      return Resources.failureExitCode;
    }
  }
}
