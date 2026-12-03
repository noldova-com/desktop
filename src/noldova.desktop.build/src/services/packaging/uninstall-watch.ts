/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ProcessRunner } from "../processes/process-runner.ts";
import { Resources } from "../../resources.ts";

export class UninstallWatch {
  private readonly stopFile: string;
  private readonly watching: Promise<string>;

  private constructor(stopFile: string, watching: Promise<string>) {
    this.stopFile = stopFile;
    this.watching = watching;
  }

  public static start(runner: ProcessRunner, folder: string, environment: NodeJS.ProcessEnv, installFolder: string, program: string): UninstallWatch {
    const stopFile = path.join(folder, `${Resources.uninstallWatchStopPrefix}${randomUUID()}`);
    const command = Buffer.from(Resources.uninstallWatchScript, Resources.powershellScriptEncoding).toString(Resources.powershellCommandEncoding);
    const watching = runner.captureAsync(Resources.windowsPowershellCommand, [...Resources.powershellOptions, command], folder, Resources.uninstallWatchTimeout,
      { ...environment, [Resources.uninstallWatchFolderVariable]: installFolder, [Resources.uninstallWatchProgramVariable]: program,
        [Resources.uninstallWatchStopVariable]: stopFile })
      .then(t => t.isSuccessful ? Resources.formatUninstallWatch(t.output.trim()) : Resources.formatUninstallWatchFailed(t.exitCode, t.text),
        (error: unknown) => Resources.formatUninstallWatchNotRun(error));
    return new UninstallWatch(stopFile, watching);
  }

  public async stopAsync(): Promise<string> {
    await writeFile(this.stopFile, String.empty);
    const watched = await this.watching;
    await rm(this.stopFile, { force: true });
    return watched;
  }
}
