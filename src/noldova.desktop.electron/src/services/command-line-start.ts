/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import { CommandLineResources } from "../command-line-resources.js";

export class CommandLineStart {
  public static isCommandLine(argv: readonly string[]): boolean {
    return argv.includes(CommandLineResources.commandLineArgument);
  }

  public static async runAsync(relayAsync: () => Promise<number>, error: Writable): Promise<number> {
    try {
      return await relayAsync();
    }
    catch (failure) {
      error.write(CommandLineResources.formatCommandLineNotLoaded(String(failure)));
      return CommandLineResources.failureExitCode;
    }
  }
}
