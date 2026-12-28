/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import { RootManifest } from "../../models/packages/root-manifest.ts";
import { PackageTarget } from "../../models/packaging/package-target.ts";
import { Resources } from "../../resources.ts";
import { LockedInstallCheck } from "../packages/locked-install-check.ts";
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
      await StageBundle.requireOwnFilesAsync(this.root);
      const target = PackageTarget.fromProcess(this.platform, this.architecture);
      const packages = (await StageBundle.bundleAsync(this.root, new Set(await UnpackedFiles.listAsync(this.root, target)), this.output)).filter(t => t.before > 0);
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
      return 0;
    }
    catch (error) {
      if (!(error instanceof BuildException))
        throw error;
      this.output.write(Resources.formatOutputLine(error.message));
      return Resources.failureExitCode;
    }
  }
}
