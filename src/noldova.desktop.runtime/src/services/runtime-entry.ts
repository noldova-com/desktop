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

import "@noldova/context.core";

import { DataDirectoryOwnedException } from "../exceptions/data-directory-owned.exception.js";
import { KeyFolderNotPrivateException } from "../exceptions/key-folder-not-private.exception.js";
import { UpdateInProgressException } from "../exceptions/update-in-progress.exception.js";
import { KeyFolderRefusal } from "../models/key-folder-refusal.js";
import { RuntimeOptions } from "../models/runtime-options.js";
import { Resources } from "../resources.js";
import { ErrorText } from "./diagnostics/error-text.js";
import { OutputGuard } from "./diagnostics/output-guard.js";
import { StartupTimeline } from "./diagnostics/startup-timeline.js";
import { ProcessPresence } from "./installation/process-presence.js";
import { RuntimeHost } from "./lifetime/runtime-host.js";
import { PosixResponsibilityApi } from "./process/posix-responsibility-api.js";
import { RuntimeProgram } from "./runtime-program.js";

export class RuntimeEntry {
  public static get entryPath(): string {
    return fileURLToPath(import.meta.url);
  }

  public static async runAsync(entryArguments: readonly string[], platform: string, environment: NodeJS.ProcessEnv, signals: EventEmitter, error: Writable,
    responsibility: PosixResponsibilityApi | null = PosixResponsibilityApi.create(platform)): Promise<number> {
    OutputGuard.protect(error);
    const timeline = StartupTimeline.take(environment);
    timeline.mark(Resources.startupEntryRun);
    let options: RuntimeOptions;
    try {
      options = RuntimeOptions.parse(entryArguments);
    }
    catch (failure) {
      error.write(Resources.formatUsageFailure(String(failure)));
      return Resources.usageExitCode;
    }

    let host: RuntimeHost;
    try {
      host = await RuntimeHost.startAsync(options, platform, environment, ProcessPresence.create(platform), timeline);
    }
    catch (failure) {
      if (failure instanceof DataDirectoryOwnedException)
        return Resources.ownedExitCode;
      error.write(Resources.formatFailureLine(String(failure)));
      if (failure instanceof KeyFolderNotPrivateException)
        error.write(Resources.formatFailureLine(KeyFolderRefusal.format(failure)));
      return failure instanceof UpdateInProgressException ? Resources.updatingExitCode : Resources.failureExitCode;
    }

    const note = RuntimeEntry.describeResponsibility(responsibility);
    if (!Object.isNull(note))
      host.log.writeLine(note);
    const stop = (): void => host.requestStop(Resources.stoppedBySignal);
    const report = (failure: unknown): void => host.log.writeLine(ErrorText.describe(failure));
    for (const signal of Resources.stopSignals)
      signals.on(signal, stop);
    signals.on(Resources.uncaughtExceptionEvent, report);
    try {
      if (await host.waitForStopAsync() !== Resources.stoppedByUnreached)
        return 0;
      error.write(Resources.formatUnreached(options.launchTimeoutMilliseconds));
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
      exit.exitCode = Resources.failureExitCode;
      RuntimeEntry.report(error, failure);
    }
  }

  private static report(error: Writable, failure: unknown): void {
    try {
      error.write(Resources.formatFailureLine(ErrorText.describe(failure)));
    }
    catch {
      return;
    }
  }

  private static describeResponsibility(responsibility: PosixResponsibilityApi | null): string | null {
    try {
      return responsibility?.describe(process.pid) ?? null;
    }
    catch (failure) {
      return ErrorText.describe(failure);
    }
  }
}

if (import.meta.main)
  void RuntimeProgram.runAsync();
