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

import { NpmStall } from "../../models/processes/npm-stall.ts";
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

  public async installAsync(npmArguments: readonly string[], directory: string, operation: string, output: Writable,
    pause: number = Resources.npmInstallRetryPause): Promise<ProcessResult> {
    const npm = this.locate();
    let timeouts = 0;
    for (let attempt = 1; ; attempt++) {
      const isLast = attempt === Resources.npmInstallAttempts;
      const logs = await FolderCreation.createTemporaryAsync(Resources.npmLogsPrefix);
      let isTimedOut = false;
      try {
        const result = await this.runner.captureAsync(process.execPath, [npm, ...npmArguments, ...Resources.npmInstallFetchArguments], directory, Resources.npmInstallAttemptTimeout,
          { ...process.env, [Resources.npmLogsVariable]: logs });
        if (result.isSuccessful || isLast || !NpmStall.isStalledRead(await NpmCommand.readLogsAsync(logs)))
          return result;
      }
      catch (error) {
        if (!(error instanceof ProcessTimeoutException))
          throw error;
        timeouts++;
        if (isLast)
          throw new BuildException(Resources.formatNpmInstallTimedOut(operation, timeouts), new ExceptionOptions(error));
        isTimedOut = true;
      }
      finally {
        await rm(logs, { recursive: true, force: true });
      }
      output.write(Resources.formatNpmInstallRetried(operation, isTimedOut, pause));
      await timers.setTimeout(pause);
    }
  }

  private locate(): string {
    const npm = this.environment[Resources.npmExecPathVariable];
    if (Object.isUndefined(npm) || npm.length === 0)
      throw new BuildException(Resources.npmUnavailable);
    return npm;
  }

  private static async readLogsAsync(folder: string): Promise<string> {
    const names = (await readdir(folder)).sort();
    const texts = await Promise.all(names.map(t => readFile(path.join(folder, t), Resources.textEncoding)));
    return texts.join(Resources.lineSeparator);
  }
}
