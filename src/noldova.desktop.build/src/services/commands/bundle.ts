/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { realpath } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import { RootManifest } from "../../models/packages/root-manifest.ts";
import type { BundledPackage } from "../../models/packaging/bundled-package.ts";
import { PackageTarget } from "../../models/packaging/package-target.ts";
import { Resources } from "../../resources.ts";
import { LockedInstallCheck } from "../packages/locked-install-check.ts";
import { InstalledBundle } from "../packaging/installed-bundle.ts";
import { StageBundle } from "../packaging/stage-bundle.ts";
import { UnpackedFiles } from "../packaging/unpacked-files.ts";

export class Bundle {
  private readonly root: string;
  private readonly platform: string;
  private readonly architecture: string;
  private readonly output: Writable;

  public constructor(root: string, platform: string, architecture: string, output: Writable) {
    this.root = root;
    this.platform = platform;
    this.architecture = architecture;
    this.output = output;
  }

  public async runAsync(bundleArguments: readonly string[]): Promise<number> {
    if (bundleArguments.length > 0) {
      this.output.write(Resources.bundleUsage);
      return Resources.usageExitCode;
    }
    try {
      const named = await RootManifest.readUnbundledPackagesAsync(this.root);
      const installed = new InstalledBundle(await realpath(this.root));
      const stage = await installed.copyAsync();
      try {
        const unpacked = new Set(await UnpackedFiles.listAsync(stage, PackageTarget.fromProcess(this.platform, this.architecture)));
        const packages = (await StageBundle.bundleAsync(stage, unpacked, this.output)).filter(t => t.before > 0);
        await this.checkAsync(packages, named);
        await installed.replaceAsync(stage, packages.filter(t => Object.isNull(t.reason)).map(t => t.name));
      }
      finally {
        await installed.removeAsync(stage);
      }
      return 0;
    }
    catch (error) {
      if (!(error instanceof BuildException))
        throw error;
      this.output.write(Resources.formatOutputLine(error.message));
      return Resources.failureExitCode;
    }
  }

  private async checkAsync(packages: readonly BundledPackage[], named: readonly string[]): Promise<void> {
    if (packages.length === 0)
      throw new BuildException(Resources.bundleNothingInstalled);
    const left = packages.filter(t => !Object.isNull(t.reason)).map(t => t.name);
    const unnamed = left.filter(t => !named.includes(t));
    if (unnamed.length > 0)
      throw new BuildException(Resources.formatBundleUnnamed(unnamed));
    const others = await LockedInstallCheck.listForOtherSystemsAsync(this.root, this.platform, this.architecture);
    const unmatched = named.filter(t => !left.includes(t) && !others.has(t));
    if (unmatched.length > 0)
      throw new BuildException(Resources.formatBundleUnmatched(unmatched));
  }
}
