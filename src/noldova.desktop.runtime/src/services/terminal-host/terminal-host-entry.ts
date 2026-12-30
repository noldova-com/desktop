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
import { TerminalHostOptions } from "../../models/terminal-host-options.js";
import { Resources } from "../../resources.js";
import { OutputGuard } from "../diagnostics/output-guard.js";
import { ExitGuard } from "../lifetime/exit-guard.js";
import { RuntimePeerCheck } from "./runtime-peer-check.js";
import { TerminalHost } from "./terminal-host.js";

export class TerminalHostEntry {
  public static get entryPath(): string {
    return fileURLToPath(import.meta.url);
  }

  public static async runAsync(entryArguments: readonly string[], platform: string, environment: NodeJS.ProcessEnv, signals: EventEmitter, error: Writable,
    peers: IRuntimePeerCheck = RuntimePeerCheck.create(platform, process.execPath, environment)): Promise<number> {
    OutputGuard.protect(error);
    let options: TerminalHostOptions;
    try {
      options = TerminalHostOptions.parse(entryArguments);
    }
    catch (failure) {
      error.write(Resources.formatTerminalHostUsageFailure(String(failure)));
      return Resources.usageExitCode;
    }

    const asked = Promise.withResolvers<void>();
    const stop = (): void => asked.resolve();
    const report = (failure: unknown): void => {
      error.write(Resources.formatFailureLine(inspect(failure)));
    };
    for (const signal of Resources.stopSignals)
      signals.on(signal, stop);
    signals.on(Resources.uncaughtExceptionEvent, report);
    try {
      const host = await TerminalHost.startAsync(options, platform, peers, error);
      void asked.promise.then(() => host.requestStop());
      await host.waitForStopAsync();
      return 0;
    }
    catch (failure) {
      error.write(Resources.formatFailureLine(String(failure)));
      return Resources.failureExitCode;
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
}

if (import.meta.main)
  void TerminalHostEntry.settleAsync(TerminalHostEntry.runAsync(process.argv.slice(Resources.entryArgumentsStart), process.platform, process.env, process, process.stderr),
    process.stderr, process).then(() => ExitGuard.start(process, Resources.exitLimit, Resources.terminalHostRole));
