/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import timers from "node:timers/promises";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { NpmAttempt } from "../../models/processes/npm-attempt.ts";
import type { ProcessResult } from "../../models/processes/process-result.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import { BuildException } from "../../exceptions/build.exception.ts";
import { ProcessTimeoutException } from "../../exceptions/process-timeout.exception.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { Resources } from "../../resources.ts";

export class NpmCommand {
  private readonly runner: ProcessRunner;
  private readonly environment: NodeJS.ProcessEnv;

  public constructor(runner: ProcessRunner, environment: NodeJS.ProcessEnv) {
    this.runner = runner;
    this.environment = environment;
  }

  public async runAsync(npmArguments: readonly string[], directory: string): Promise<ProcessResult> {
    return this.runner.captureAsync(process.execPath, [this.locate(), ...npmArguments], directory, Resources.npmCommandTimeout);
  }

  public async ciAsync(npmArguments: readonly string[], directory: string, output: Writable, now: () => number = Date.now): Promise<ProcessResult> {
    const npm = this.locate();
    const start = now();
    let last = await this.captureLoggedAsync(npm, npmArguments, directory, Resources.npmCommandTimeout);
    for (const pause of Resources.npmCiRetryPauses) {
      if (!last.isRetriable)
        break;
      if (now() - start + pause > Resources.npmCiRetryLimit) {
        output.write(Resources.npmCiOutOfTime);
        break;
      }
      await NpmCommand.removeAsync(last.logs);
      output.write(Resources.formatNpmCiRetried(pause));
      await timers.setTimeout(pause);
      last = await this.captureLoggedAsync(npm, npmArguments, directory, Resources.npmCommandTimeout);
    }
    if (last.result.isSuccessful)
      await NpmCommand.removeAsync(last.logs);
    return last.result;
  }

  public async installAsync(npmArguments: readonly string[], directory: string, operation: string, output: Writable,
    pause: number = Resources.npmInstallRetryPause): Promise<ProcessResult> {
    const npm = this.locate();
    let timeouts = 0;
    for (let attempt = 1; ; attempt++) {
      const isLast = attempt === Resources.npmInstallAttempts;
      let isTimedOut = false;
      try {
        const last = await this.captureLoggedAsync(npm, [...npmArguments, ...Resources.npmInstallFetchArguments], directory, Resources.npmInstallAttemptTimeout);
        await NpmCommand.removeAsync(last.logs);
        if (isLast || !last.isRetriable)
          return last.result;
      }
      catch (error) {
        if (!(error instanceof ProcessTimeoutException))
          throw error;
        timeouts++;
        if (isLast)
          throw new BuildException(Resources.formatNpmInstallTimedOut(operation, timeouts), new ExceptionOptions(error));
        isTimedOut = true;
      }
      output.write(Resources.formatNpmInstallRetried(operation, isTimedOut, pause));
      await timers.setTimeout(pause);
    }
  }

  private async captureLoggedAsync(npm: string, npmArguments: readonly string[], directory: string, timeout: number): Promise<NpmAttempt> {
    const logs = await FolderCreation.createTemporaryAsync(Resources.npmLogsPrefix);
    try {
      const result = await this.runner.captureAsync(process.execPath, [npm, ...npmArguments], directory, timeout, { ...process.env, [Resources.npmLogsVariable]: logs });
      return new NpmAttempt(result, logs, await NpmCommand.readLogsAsync(logs));
    }
    catch (error) {
      await NpmCommand.removeAsync(logs);
      throw error;
    }
  }

  private locate(): string {
    const npm = this.environment[Resources.npmExecPathVariable];
    if (Object.isUndefined(npm) || npm.length === 0)
      throw new BuildException(Resources.npmUnavailable);
    return npm;
  }

  private static removeAsync(folder: string): Promise<void> {
    return rm(folder, { recursive: true, force: true });
  }

  private static async readLogsAsync(folder: string): Promise<string> {
    const names = (await readdir(folder)).sort();
    const texts = await Promise.all(names.map(t => readFile(path.join(folder, t), Resources.textEncoding)));
    return texts.join(Resources.lineSeparator);
  }
}
