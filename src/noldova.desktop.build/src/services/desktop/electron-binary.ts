/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import { TextFile } from "../files/text-file.ts";
import { Resources } from "../../resources.ts";
import { RetriedDownload } from "../processes/retried-download.ts";
import { EngineSelection } from "./engine-selection.ts";
import { NamedEngineInstall } from "./named-engine-install.ts";

export class ElectronBinary {
  private readonly directory: string;
  private readonly root: string;
  private readonly runner: ProcessRunner;
  private readonly architecture: string;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly platform: string;

  public constructor(root: string, runner: ProcessRunner, architecture: string = process.arch, environment: NodeJS.ProcessEnv = process.env,
    platform: string = process.platform) {
    this.root = root;
    this.directory = path.join(root, ...Resources.electronPackageSegments);
    this.runner = runner;
    this.architecture = architecture;
    this.environment = environment;
    this.platform = platform;
  }

  public async isInstalledAsync(): Promise<boolean> {
    const pathFile = path.join(this.directory, Resources.electronPathFile);
    return existsSync(pathFile) && existsSync(path.join(this.directory, Resources.electronDistributionFolder, await TextFile.readAsync(pathFile)));
  }

  public async installAsync(output: Writable): Promise<void> {
    const selection = await EngineSelection.readAsync(this.root, this.platform, this.architecture);
    if (!Object.isNull(selection.named)) {
      await new NamedEngineInstall(selection).runAsync(output);
      return;
    }

    const installer = path.join(this.directory, Resources.electronInstallerFile);
    if (!existsSync(installer) || await this.isInstalledAsync())
      return;

    const errors = new URL(`${Resources.electronDownloadErrors}${path.extname(import.meta.filename)}`, import.meta.url);
    output.write(Resources.electronInstalling);
    await RetriedDownload.runWithPausesAsync(Resources.electronSubject, output, async () => {
      const result = await this.runner.captureAsync(process.execPath, [Resources.electronImportOption, errors.href, installer], this.root, Resources.downloadAttemptTimeout,
        { ...this.environment, [Resources.electronArchitectureVariable]: this.architecture });
      if (!result.isSuccessful && Resources.downloadPermanentPattern.test(result.text))
        throw new BuildException(Resources.formatDownloadNotRetried(Resources.electronSubject, Resources.formatExitCodeProblem(result.exitCode, result.text)));
      if (result.isSuccessful && !await this.isInstalledAsync())
        throw new BuildException(Resources.formatDownloadNotRetried(Resources.electronSubject, Resources.electronStillMissing));
      return RetriedDownload.describeInstall(Resources.electronSubject, result);
    }, Resources.electronRetryPauses, Resources.formatElectronRetry);
  }
}
