/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import type { ProcessRunner } from "../processes/process-runner.ts";
import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";

export class VisualStudio {
  private readonly runner: ProcessRunner;
  private readonly environment: NodeJS.ProcessEnv;

  public constructor(runner: ProcessRunner, environment: NodeJS.ProcessEnv) {
    this.runner = runner;
    this.environment = environment;
  }

  public async describeAsync(): Promise<readonly string[]> {
    const programs = this.environment[Resources.windowsProgramsVariable] ?? String.empty;
    const locator = path.join(programs, ...Resources.visualStudioLocatorSegments);
    if (programs.length === 0 || !existsSync(locator))
      throw new BuildException(Resources.formatVisualStudioLocatorMissing(locator));
    const result = await this.runner.captureAsync(locator, Resources.visualStudioLocatorArguments, path.dirname(locator), Resources.visualStudioLocatorTimeout);
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatVisualStudioLocatorFailed(result.exitCode, result.text));

    const installations = JSON.parse(result.output) as readonly { readonly installationPath: string }[];
    const compilers: string[] = [];
    for (const { installationPath } of installations) {
      const version = path.join(installationPath, ...Resources.visualStudioCompilerVersionSegments);
      compilers.push(existsSync(version) ? await readFile(version, Resources.textEncoding) : Resources.missingInputHash);
    }
    if (compilers.every(t => t === Resources.missingInputHash))
      throw new BuildException(Resources.visualStudioWithoutCompiler);
    return [result.output, ...compilers, ...(await readdir(path.join(programs, ...Resources.windowsKitsSegments))).sort()];
  }
}
