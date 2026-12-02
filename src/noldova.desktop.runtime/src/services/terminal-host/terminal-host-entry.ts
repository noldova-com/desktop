/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { EventEmitter } from "node:events";
import type { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";

import "@noldova/context.core";

import type { IRuntimePeerCheck } from "../../interfaces/i-runtime-peer-check.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { TerminalHostOptions } from "../../models/terminal-host-options.js";
import { Resources } from "../../resources.js";
import { RuntimePeerCheck } from "./runtime-peer-check.js";
import { TerminalHost } from "./terminal-host.js";

export class TerminalHostEntry {
  public static get entryPath(): string {
    return fileURLToPath(import.meta.url);
  }

  public static async runAsync(entryArguments: readonly string[], platform: string, environment: NodeJS.ProcessEnv, signals: EventEmitter, error: Writable,
    peers: IRuntimePeerCheck = RuntimePeerCheck.create(platform, process.execPath, environment)): Promise<number> {
    TerminalHostEntry.guard(error);
    let options: TerminalHostOptions;
    try {
      options = TerminalHostOptions.parse(entryArguments);
    }
    catch (failure) {
      error.write(Resources.formatTerminalHostUsageFailure(String(failure)));
      return Resources.usageExitCode;
    }

    let host: TerminalHost;
    try {
      host = await TerminalHost.startAsync(options, platform, peers, error);
    }
    catch (failure) {
      error.write(Resources.formatFailureLine(String(failure)));
      return Resources.failureExitCode;
    }

    const stop = (): void => host.requestStop();
    const report = (failure: unknown): void => {
      error.write(Resources.formatFailureLine(inspect(failure)));
    };
    for (const signal of Resources.stopSignals)
      signals.on(signal, stop);
    signals.on(Resources.uncaughtExceptionEvent, report);
    try {
      await host.waitForStopAsync();
      return 0;
    }
    finally {
      for (const signal of Resources.stopSignals)
        signals.off(signal, stop);
      signals.off(Resources.uncaughtExceptionEvent, report);
    }
  }

  public static async settleAsync(run: Promise<number>, error: Writable, exit: Pick<NodeJS.Process, "exitCode">): Promise<void> {
    try {
      exit.exitCode = await run;
    }
    catch (failure) {
      error.write(Resources.formatFailureLine(inspect(failure)));
      exit.exitCode = Resources.failureExitCode;
    }
  }

  private static guard(error: Writable): void {
    error.on(Resources.errorEvent, (failure: Error) => {
      if (!SystemErrorCode.isAny(failure, Resources.unwritableStreamCodes))
        throw failure;
    });
  }
}

if (import.meta.main)
  void TerminalHostEntry.settleAsync(TerminalHostEntry.runAsync(process.argv.slice(Resources.entryArgumentsStart), process.platform, process.env, process, process.stderr),
    process.stderr, process);
