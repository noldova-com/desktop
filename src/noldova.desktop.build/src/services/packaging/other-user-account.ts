/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import { randomBytes } from "node:crypto";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { ProcessResult } from "../../models/processes/process-result.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import { Resources } from "../../resources.ts";

export class OtherUserAccount {
  private readonly runner: ProcessRunner;
  private readonly folder: string;

  public readonly name: string;
  public readonly environment: NodeJS.ProcessEnv;

  private constructor(runner: ProcessRunner, folder: string, name: string, environment: NodeJS.ProcessEnv) {
    this.runner = runner;
    this.folder = folder;
    this.name = name;
    this.environment = environment;
  }

  public static async createAsync(runner: ProcessRunner, folder: string, environment: NodeJS.ProcessEnv): Promise<OtherUserAccount> {
    const password = `${randomBytes(Resources.smokeOtherPasswordBytes).toString("base64")}${Resources.smokeOtherPasswordSuffix}`;
    const account = new OtherUserAccount(runner, folder, Resources.smokeOtherUserName,
      { ...environment, [Resources.smokeOtherUserVariable]: Resources.smokeOtherUserName, [Resources.smokeOtherPasswordVariable]: password });
    const created = await account.runAsync(Resources.smokeOtherAccountCreateScript);
    if (created.isSuccessful)
      return account;
    const failure = Resources.formatSmokeOtherAccountNotCreated(account.name, created.exitCode, created.text);
    const removal = await account.removeAsync();
    throw new BuildException(Object.isNull(removal) ? failure : `${failure}${Resources.lineSeparator}${removal}`);
  }

  public async removeAsync(): Promise<string | null> {
    const removed = await this.runAsync(Resources.smokeOtherAccountRemoveScript);
    return removed.isSuccessful ? null : Resources.formatSmokeOtherAccountNotRemoved(this.name, removed.exitCode, removed.text);
  }

  private runAsync(script: string): Promise<ProcessResult> {
    const command = Buffer.from(script, Resources.powershellScriptEncoding).toString(Resources.powershellCommandEncoding);
    return this.runner.captureAsync(Resources.windowsPowershellCommand, [...Resources.powershellOptions, command], this.folder, Resources.smokeOtherAccountLimit,
      this.environment);
  }
}
