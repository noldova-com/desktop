/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BuildException } from "../../exceptions/build.exception.ts";
import { ProductIdentity } from "../../models/packages/product-identity.ts";
import { PackageContents } from "../../models/packaging/package-contents.ts";
import { PackageTarget } from "../../models/packaging/package-target.ts";
import { PackageDigest } from "../../models/release/package-digest.ts";
import { PackageLayout } from "../packaging/package-layout.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import type { TemporaryFolder } from "../processes/temporary-folder.ts";
import { PackageSmoke } from "./package-smoke.ts";
import { Resources } from "../../resources.ts";

export class ReleaseInstall {
  private readonly root: string;
  private readonly platform: string;
  private readonly architecture: string;
  private readonly runner: ProcessRunner;
  private readonly temporaryFolder: TemporaryFolder;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly output: Writable;

  public constructor(root: string, platform: string, architecture: string, runner: ProcessRunner, temporaryFolder: TemporaryFolder, environment: NodeJS.ProcessEnv,
    output: Writable) {
    this.root = root;
    this.platform = platform;
    this.architecture = architecture;
    this.runner = runner;
    this.temporaryFolder = temporaryFolder;
    this.environment = environment;
    this.output = output;
  }

  public async runAsync(installArguments: readonly string[]): Promise<number> {
    if (installArguments.length > 0) {
      this.output.write(Resources.releaseInstallUsage);
      return Resources.usageExitCode;
    }
    try {
      const contents = await PackageContents.readAsync(new PackageLayout(this.root).contents);
      await this.checkFileAsync(contents.version);
      return await new PackageSmoke(this.root, this.platform, this.architecture, this.runner, this.temporaryFolder, Resources.procFolder, this.environment, this.output, contents)
        .runAsync([Resources.smokeMacInstallerOption]);
    }
    catch (error) {
      if (!(error instanceof BuildException))
        throw error;
      this.output.write(Resources.formatOutputLine(error.message));
      return Resources.failureExitCode;
    }
  }

  private async checkFileAsync(version: string): Promise<void> {
    const product = await ProductIdentity.readAsync(this.root);
    const target = PackageTarget.fromProcess(this.platform, this.architecture).withInstallFolder(product.installFolder);
    if (target.platform !== Resources.macosTarget || !target.isFoldered)
      throw new BuildException(Resources.smokeMacInstallerNotFoldered);
    const name = target.formatFileName(product.name, version, Resources.macInstallerTarget);
    const folder = new PackageLayout(this.root).output;
    const checksum = Resources.formatChecksumName(name);
    const [expected, digest] = await Promise.all([readFile(path.join(folder, checksum), Resources.textEncoding), PackageDigest.readAsync(path.join(folder, name))])
      .catch((error: unknown) => {
        throw new BuildException(Resources.formatReleaseInstallFilesUnreadable(name, folder), new ExceptionOptions(error));
      });
    if (expected !== Resources.formatChecksumLine(digest.sha256, name))
      throw new BuildException(Resources.formatChecksumMismatch(checksum, name));
    this.output.write(Resources.formatReleaseInstallChecked(name, digest.sha256));
  }
}
