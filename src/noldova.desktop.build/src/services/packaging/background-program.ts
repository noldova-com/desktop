/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { PackageTarget } from "../../models/packaging/package-target.ts";
import { Resources } from "../../resources.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import { ProgramGate } from "./program-gate.ts";

export class BackgroundProgram {
  private static readonly ENTRY: string = fileURLToPath(new URL(`${Resources.programGateEntryName}${path.extname(import.meta.filename)}`, import.meta.url));

  private readonly folder: string;
  private readonly target: PackageTarget;
  private readonly runner: ProcessRunner;
  private readonly node: string;

  public readonly file: string;

  public constructor(folder: string, slug: string, target: PackageTarget, runner: ProcessRunner, node: string = process.execPath) {
    this.folder = folder;
    this.target = target;
    this.runner = runner;
    this.node = node;
    this.file = path.join(folder, target.nameBackgroundProgram(slug));
  }

  public static requireArchitecture(target: PackageTarget, architecture: string = process.arch): void {
    if (target.architecture !== architecture)
      throw new BuildException(Resources.formatBackgroundProgramArchitecture(target.architecture, architecture));
  }

  public async buildAsync(stage: string, outsideFiles: readonly string[], output: Writable): Promise<void> {
    await rm(this.folder, { recursive: true, force: true });
    await FolderCreation.createAsync(this.folder);
    const main = path.join(this.folder, Resources.programGateFile);
    const list = path.join(this.folder, ProgramGate.LIST);
    const configuration = path.join(this.folder, Resources.backgroundProgramConfigurationFile);
    const { build } = await import("esbuild");
    await build({ entryPoints: [BackgroundProgram.ENTRY], outfile: main, bundle: true, format: "esm", platform: "node", target: "esnext", legalComments: "inline", logLevel: "silent" });
    await writeFile(list, JSON.stringify(outsideFiles));
    const files = (await readdir(stage, { recursive: true, withFileTypes: true })).filter(t => t.isFile()).map(t => path.join(t.parentPath, t.name));
    await writeFile(configuration, JSON.stringify({
      main,
      mainFormat: "module",
      executable: this.node,
      output: this.file,
      disableExperimentalSEAWarning: true,
      useVfs: true,
      execArgv: Resources.backgroundProgramNodeOptions,
      execArgvExtension: "none",
      assets: Object.fromEntries([...files.map(t => [path.relative(stage, t).split(path.sep).join(Resources.pathSegmentSeparator), t] as const), [ProgramGate.LIST, list] as const])
    }));
    await this.runner.requireAsync(process.execPath, [Resources.buildProgramOption, configuration], this.folder, Resources.backgroundProgramLimit);
    if (!existsSync(this.file))
      throw new BuildException(Resources.formatBackgroundProgramMissing(this.file));
    if (this.target.platform === Resources.macosTarget)
      await this.runner.requireAsync(Resources.codesignCommand, [...Resources.codesignAdHocArguments, this.file], this.folder, Resources.backgroundProgramLimit);
    const checksum = createHash(Resources.hashAlgorithm).update(await readFile(this.node)).digest(Resources.hashEncoding);
    output.write(Resources.formatBackgroundProgramBuilt(path.basename(this.file), (await stat(this.file)).size, files.length, outsideFiles.length, process.version, checksum));
  }
}
