/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import { CommandLineResources } from "../command-line.resources.js";

export class CommandLineStart {
  public static readArguments(argv: readonly string[]): readonly string[] | null {
    const index = CommandLineStart.findFlag(argv);
    return index < 0 ? null : argv.slice(index + 1);
  }

  public static async startAsync(argv: readonly string[], relayAsync: (commandArguments: readonly string[]) => Promise<number>, startAppAsync: () => Promise<void>,
    exit: (code: number) => void, error: Writable): Promise<void> {
    const index = CommandLineStart.findFlag(argv);
    if (index < 0) {
      await startAppAsync();
      return;
    }
    exit(await CommandLineStart.relayAsync(argv.slice(index + 1), relayAsync, error));
  }

  private static findFlag(argv: readonly string[]): number {
    const index = argv.indexOf(CommandLineResources.commandLineArgument);
    const link = argv.indexOf(CommandLineResources.webLinkArgument);
    return link >= 0 && link < index ? -1 : index;
  }

  private static async relayAsync(commandArguments: readonly string[], relayAsync: (commandArguments: readonly string[]) => Promise<number>, error: Writable): Promise<number> {
    try {
      return await relayAsync(commandArguments);
    }
    catch (failure) {
      error.write(CommandLineResources.formatCommandLineNotLoaded(String(failure)));
      return CommandLineResources.failureExitCode;
    }
  }
}
