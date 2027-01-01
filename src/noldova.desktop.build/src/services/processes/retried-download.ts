/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";
import timers from "node:timers/promises";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { ProcessResult } from "../../models/processes/process-result.ts";
import { Resources } from "../../resources.ts";

export class RetriedDownload {
  public static describeInstall(subject: string, result: ProcessResult): string | null {
    if (result.isSuccessful)
      return null;
    const failure = Resources.formatExitCodeProblem(result.exitCode, result.errorOutput);
    if (!Resources.downloadTransientPattern.test(result.text))
      throw new BuildException(Resources.formatDownloadNotRetried(subject, failure));
    return failure;
  }

  public static runAsync(subject: string, output: Writable, attemptAsync: () => Promise<string | null>, pause: number = Resources.downloadRetryPause): Promise<void> {
    return RetriedDownload.runWithPausesAsync(subject, output, attemptAsync, Array<number>(Resources.downloadAttempts - 1).fill(pause),
      attempt => Resources.formatDownloadRetry(subject, attempt));
  }

  public static async runWithPausesAsync(subject: string, output: Writable, attemptAsync: () => Promise<string | null>, pauses: readonly number[],
    describe: (attempt: number, delay: number, failure: string) => string): Promise<void> {
    for (const [index, delay] of pauses.entries()) {
      const failure = await attemptAsync();
      if (Object.isNull(failure))
        return;
      output.write(describe(index + 1, delay, failure));
      await timers.setTimeout(delay);
    }
    const last = await attemptAsync();
    if (!Object.isNull(last))
      throw new BuildException(Resources.formatDownloadGaveUp(subject, last, pauses.length + 1));
  }
}
