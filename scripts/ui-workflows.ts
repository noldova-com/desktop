/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { DevelopmentBinary } from "../src/noldova.desktop.build/src/services/desktop/development-binary.ts";
import { BuildRecord } from "../src/noldova.desktop.build/src/models/packages/build-record.ts";
import { ProcessTimeoutException } from "../src/noldova.desktop.build/src/exceptions/process-timeout.exception.ts";
import { ContentHash } from "../src/noldova.desktop.build/src/services/packages/content-hash.ts";
import { PackageInstaller } from "../src/noldova.desktop.build/src/services/packaging/package-installer.ts";
import { StartMenuEntry } from "../src/noldova.desktop.build/src/services/packaging/start-menu-entry.ts";
import { ProcessRunner } from "../src/noldova.desktop.build/src/services/processes/process-runner.ts";
import { Git } from "../src/noldova.desktop.build/src/services/repository/git.ts";
import { Resources } from "./resources.ts";
import { RepositoryFiles } from "./structure/repository-files.ts";
import { UiWorkflowBuild } from "./ui-workflow-build.ts";
import { UiWorkflowShard } from "./ui-workflow-shard.ts";
import { UiWorkflowsResources } from "./ui-workflows.resources.ts";

export class UiWorkflows {
  private readonly root: string;
  private readonly runner: ProcessRunner;
  private readonly files: RepositoryFiles;
  private readonly output: Writable;
  private readonly binary: DevelopmentBinary;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly platform: string;

  public constructor(root: string, runner: ProcessRunner, output: Writable, binary: DevelopmentBinary,
    environment: NodeJS.ProcessEnv = process.env, platform: string = process.platform) {
    this.root = root;
    this.runner = runner;
    this.files = new RepositoryFiles(root, new Git(root, runner));
    this.output = output;
    this.binary = binary;
    this.environment = environment;
    this.platform = platform;
  }

  public async runAsync(commandArguments: readonly string[]): Promise<number> {
    const requiresCurrent = commandArguments.includes(UiWorkflowsResources.requireCurrent);
    const isBuildOnly = commandArguments.includes(UiWorkflowsResources.buildOnly);
    const playwrightArguments = await this.splitAsync(commandArguments.filter(t => t !== UiWorkflowsResources.requireCurrent && t !== UiWorkflowsResources.buildOnly));
    const listing = isBuildOnly ? null : await this.listAsync(playwrightArguments);
    const builds = UiWorkflowBuild.choose(UiWorkflowsResources.builds, listing, t => existsSync(path.join(this.root, ...t.output)));
    const inputs = await this.hashInputsAsync(builds);
    const recordFile = path.join(this.root, ...UiWorkflowsResources.recordSegments);
    if (await this.isCurrentAsync(builds, inputs, recordFile))
      this.output.write(UiWorkflowsResources.current);
    else if (requiresCurrent) {
      this.output.write(UiWorkflowsResources.notCurrent);
      return Resources.failedExitCode;
    }
    else {
      this.output.write(UiWorkflowsResources.building);
      for (const build of builds) {
        const exitCode = await this.buildAsync(build, isBuildOnly);
        if (exitCode !== Resources.successExitCode)
          return exitCode ?? Resources.failedExitCode;
      }
      await (await this.hashOutputsAsync(builds, inputs)).writeAsync(recordFile);
    }
    const program = await this.binary.prepareAsync(this.output);
    if (isBuildOnly)
      return Resources.successExitCode;

    const typeScript = await this.runner.runAsync(process.execPath, [path.join(this.root, ...UiWorkflowsResources.typeScriptCli), UiWorkflowsResources.projectOption, UiWorkflowsResources.endToEndProject], this.root);
    if (typeScript !== Resources.successExitCode)
      return typeScript ?? Resources.failedExitCode;
    await this.cleanShortcutAsync(program);
    try {
      return await this.runner.runAsync(process.execPath, [...this.playwright(), ...playwrightArguments], this.root) ?? Resources.failedExitCode;
    }
    finally {
      await this.cleanShortcutAsync(program);
    }
  }

  private async cleanShortcutAsync(program: string): Promise<void> {
    if (this.platform === Resources.windowsPlatform) {
      const installer = new PackageInstaller(this.root, this.runner, this.environment);
      await StartMenuEntry.removeTestShortcutAsync(this.runner, installer.createInstallerEnvironment(), this.root, program);
    }
  }

  private async buildAsync(build: UiWorkflowBuild, isBuildOnly: boolean): Promise<number | null> {
    const commandArguments = [path.join(this.root, ...Resources.buildCommandLineSegments), Resources.buildCommand, ...build.buildArguments];
    if (!isBuildOnly)
      return await this.runner.runAsync(process.execPath, commandArguments, this.root);
    try {
      return await this.runner.runAsync(process.execPath, commandArguments, this.root, process.env, undefined, UiWorkflowsResources.buildOnlyTimeout);
    }
    catch (error) {
      if (!(error instanceof ProcessTimeoutException))
        throw error;
      this.output.write(UiWorkflowsResources.formatBuildTimedOut(build.buildArguments));
      return Resources.failedExitCode;
    }
  }

  private async splitAsync(playwrightArguments: readonly string[]): Promise<readonly string[]> {
    const specs = (await this.files.listAsync())
      .filter(t => t.startsWith(UiWorkflowsResources.specFolder) && t.endsWith(UiWorkflowsResources.specSuffix))
      .map(t => t.slice(UiWorkflowsResources.specFolder.length));
    const shard = UiWorkflowShard.find(playwrightArguments);
    if (Object.isNull(shard))
      return playwrightArguments.map((t, i) => specs.includes(t) && !UiWorkflowsResources.openOptionPattern.test(playwrightArguments[i - 1] ?? String.empty)
        ? UiWorkflowsResources.formatSpecFilter(t) : t);
    if (specs.length < shard.count)
      return playwrightArguments;
    const chosen = shard.choose(specs, UiWorkflowsResources.specSeconds, UiWorkflowsResources.builds);
    this.output.write(UiWorkflowsResources.formatShard(shard.part, shard.count, chosen));
    return chosen.map(t => UiWorkflowsResources.formatSpecFilter(t));
  }

  private async listAsync(playwrightArguments: readonly string[]): Promise<string | null> {
    if (UiWorkflowsResources.builds.every(t => Object.isNull(t.spec) || existsSync(path.join(this.root, ...t.output))))
      return String.empty;
    const result = await this.runner.captureAsync(process.execPath, [...this.playwright(), ...UiWorkflowsResources.listArguments, ...playwrightArguments], this.root, UiWorkflowsResources.listTimeout);
    if (result.isSuccessful)
      return result.output;
    this.output.write(UiWorkflowsResources.notListed);
    return null;
  }

  private playwright(): readonly string[] {
    return [path.join(this.root, ...UiWorkflowsResources.playwrightCli), UiWorkflowsResources.testCommand, UiWorkflowsResources.configOption, UiWorkflowsResources.playwrightConfig];
  }

  private async isCurrentAsync(builds: readonly UiWorkflowBuild[], inputs: string, recordFile: string): Promise<boolean> {
    return this.listOutputs(builds).every(t => existsSync(t)) && await (await this.hashOutputsAsync(builds, inputs)).isRecordedAsync(recordFile);
  }

  private async hashInputsAsync(builds: readonly UiWorkflowBuild[]): Promise<string> {
    const parts: string[] = [JSON.stringify(builds.map(t => t.buildArguments))];
    for (const file of await this.files.listAsync())
      parts.push(file, await ContentHash.ofFileAsync(path.join(this.root, file)));
    return ContentHash.ofParts(parts);
  }

  private async hashOutputsAsync(builds: readonly UiWorkflowBuild[], inputs: string): Promise<BuildRecord> {
    const outputs: string[] = [];
    for (const file of [UiWorkflowsResources.declarationsSegments, UiWorkflowsResources.productSegments])
      outputs.push(await ContentHash.ofFileAsync(path.join(this.root, ...file)));
    for (const build of builds)
      outputs.push(await ContentHash.ofTreeAsync(path.join(this.root, ...build.output)));
    return new BuildRecord(inputs, outputs);
  }

  private listOutputs(builds: readonly UiWorkflowBuild[]): readonly string[] {
    return [path.join(this.root, ...UiWorkflowsResources.declarationsSegments), path.join(this.root, ...UiWorkflowsResources.productSegments), ...builds.map(t => path.join(this.root, ...t.output))];
  }
}

if (import.meta.main) {
  const root = realpathSync(process.cwd());
  const runner = new ProcessRunner();
  process.exitCode = await new UiWorkflows(root, runner, process.stdout, new DevelopmentBinary(root, runner)).runAsync(process.argv.slice(2));
}
