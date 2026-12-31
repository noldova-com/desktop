/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import timers from "node:timers/promises";

import "@noldova/context.core";

import type { NodeGyp } from "../toolchain/node-gyp.ts";
import { ProcessRunner } from "../processes/process-runner.ts";
import type { BuildLayout } from "./build-layout.ts";
import type { KeptAddons } from "./kept-addons.ts";
import type { PackageManifest } from "../../models/packages/package-manifest.ts";
import { BuildException } from "../../exceptions/build.exception.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { Resources } from "../../resources.ts";

export class AddonBuilder {
  private readonly layout: BuildLayout;
  private readonly nodeGyp: NodeGyp;
  private readonly platform: string;
  private readonly architecture: string;
  private readonly releaseAddons: string;
  private readonly machineArchitecture: string;
  private readonly nodeFolder: string;
  private readonly log: Writable;
  private readonly pause: number;
  private readonly kept: KeptAddons | null;

  public constructor(layout: BuildLayout, nodeGyp: NodeGyp, platform: string, architecture: string, releaseAddons: string = String.empty, machineArchitecture: string = process.arch,
    nodeFolder: string = path.dirname(path.dirname(process.execPath)), log: Writable = process.stderr, pause: number = Resources.downloadRetryPause,
    kept: KeptAddons | null = null) {
    this.layout = layout;
    this.nodeGyp = nodeGyp;
    this.platform = platform;
    this.architecture = architecture;
    this.releaseAddons = releaseAddons;
    this.machineArchitecture = machineArchitecture;
    this.nodeFolder = nodeFolder;
    this.log = log;
    this.pause = pause;
    this.kept = kept;
  }

  public static listReleaseBuilds(manifest: PackageManifest): readonly string[] {
    return [
      ...manifest.windowsAddons.flatMap(t => Resources.addonWindowsTargets.map(u => Resources.formatFolderPath(u, Resources.formatAddonFile(t)))),
      ...manifest.posixAddons.flatMap(t => Resources.addonPosixTargets.map(u => Resources.formatFolderPath(u, Resources.formatAddonFile(t)))),
      ...manifest.macosPrograms.flatMap(t => Resources.macosProgramTargets.map(u => Resources.formatFolderPath(u, t)))
    ];
  }

  public async buildAsync(manifest: PackageManifest, output: string, runner: ProcessRunner = new ProcessRunner()): Promise<void> {
    if (this.releaseAddons.length > 0)
      return await this.copyReleaseAddonsAsync(manifest, output);
    const addons = this.isWindows ? manifest.windowsAddons : manifest.posixAddons;
    const programs = this.platform === Resources.macPlatform ? manifest.macosPrograms : [];
    if ((addons.length > 0 || programs.length > 0) && this.architecture !== this.machineArchitecture)
      throw new BuildException(Resources.formatAddonArchitectureRefused(manifest.name, this.architecture, this.machineArchitecture));
    for (const program of programs) {
      const folder = path.join(output, Resources.addonOutputFolder, Resources.formatAddonTarget(this.platform, this.architecture));
      await FolderCreation.createAsync(folder);
      const source = this.layout.locateSource(manifest, ...Resources.addonSourceSegments, program + Resources.addonSourceExtension);
      const args = Resources.formatMacosProgramArguments(this.architecture, path.join(folder, program), source);
      const result = await runner.captureAsync(Resources.xcrunCommand, args, this.layout.root, Resources.buildScriptTimeout);
      if (!result.isSuccessful)
        throw new BuildException(Resources.formatProgramBuildFailed(manifest.name, program, result.text));
    }
    let hasHeaders = this.hasLocalHeaders;
    for (const addon of addons) {
      const folder = path.join(output, Resources.addonOutputFolder, Resources.formatAddonTarget(this.platform, this.architecture));
      await FolderCreation.createAsync(folder);
      const built = path.join(folder, Resources.formatAddonFile(addon));
      const work = await this.prepareAddonAsync(manifest, addon);
      const key = await this.identifyAsync(work, addon);
      if (!Object.isNull(key) && await this.kept?.takeAsync(key, built) === true) {
        this.log.write(Resources.formatAddonTaken(manifest.name, addon));
        continue;
      }
      if (!hasHeaders)
        await this.installHeadersAsync();
      hasHeaders = true;
      await this.buildAddonAsync(manifest, addon, work, built);
      if (!Object.isNull(key))
        await this.kept?.keepAsync(key, built);
    }
  }

  private get isWindows(): boolean {
    return this.platform === Resources.windowsPlatform;
  }

  private get hasLocalHeaders(): boolean {
    return !this.isWindows && existsSync(path.join(this.nodeFolder, ...Resources.addonLocalHeadersSegments));
  }

  private locateHeaders(): readonly string[] {
    return this.hasLocalHeaders ? [Resources.addonLocalHeadersOption, this.nodeFolder] : [Resources.addonHeadersDownloadOption, this.layout.nodeGypFolder];
  }

  private async installHeadersAsync(): Promise<void> {
    await FolderCreation.createAsync(this.layout.nodeGypFolder);
    for (let attempt = 1; ; attempt++) {
      const result = await this.nodeGyp.runAsync([...Resources.addonHeadersInstallArguments, ...this.locateHeaders()], this.layout.nodeGypFolder);
      if (result.isSuccessful)
        return;
      if (attempt === Resources.addonHeadersAttempts || result.exitCode !== Resources.addonHeadersStalledExitCode || !result.text.includes(Resources.addonHeadersStalledText))
        throw new BuildException(Resources.formatAddonHeadersFailed(this.layout.nodeGypFolder, attempt, result.exitCode, result.text));
      this.log.write(Resources.formatAddonHeadersRetried(this.layout.nodeGypFolder, attempt, this.pause, result.text));
      await timers.setTimeout(this.pause);
    }
  }

  private async identifyAsync(work: string, addon: string): Promise<string | null> {
    if (Object.isNull(this.kept) || !this.isWindows)
      return null;
    return await this.kept.identifyAsync(Resources.formatAddonTarget(this.platform, this.architecture), path.join(work, `${addon}${Resources.addonSourceExtension}`),
      path.join(work, Resources.addonProjectFile));
  }

  private async prepareAddonAsync(manifest: PackageManifest, addon: string): Promise<string> {
    const work = this.layout.locateAddonWork(manifest, addon);
    const source = `${addon}${Resources.addonSourceExtension}`;
    await rm(work, { recursive: true, force: true });
    await FolderCreation.createAsync(work);
    await copyFile(this.layout.locateSource(manifest, ...Resources.addonSourceSegments, source), path.join(work, source));
    await writeFile(path.join(work, Resources.addonProjectFile), Resources.formatJsonFile({
      targets: [{ target_name: AddonBuilder.nameTarget(addon), sources: [source], defines: [Resources.addonNodeApiDefine] }]
    }));
    return work;
  }

  private async buildAddonAsync(manifest: PackageManifest, addon: string, work: string, built: string): Promise<void> {
    const kind = this.isWindows ? Resources.addonKindWindows : Resources.addonKindPosix;
    const result = await this.nodeGyp.runAsync([...Resources.addonRebuildArguments, ...this.locateHeaders()], work);
    if (!result.isSuccessful)
      throw new BuildException(this.isWindows && result.text.includes(Resources.addonNoToolchainText)
        ? Resources.formatAddonToolchainMissing(manifest.name, addon, this.describeToolchain())
        : Resources.formatAddonBuildFailed(manifest.name, kind, addon, result.exitCode, result.text));
    await copyFile(path.join(work, ...Resources.addonBuiltSegments, Resources.formatAddonFile(AddonBuilder.nameTarget(addon))), built);
  }

  private static nameTarget(addon: string): string {
    return addon.replaceAll(Resources.kebabSeparator, Resources.snakeSeparator);
  }

  private async copyReleaseAddonsAsync(manifest: PackageManifest, output: string): Promise<void> {
    const builds = AddonBuilder.listReleaseBuilds(manifest);
    const missing = builds.filter(t => !existsSync(this.locateReleaseBuild(manifest, t)));
    if (missing.length > 0)
      throw new BuildException(Resources.formatLines(missing.map(t => {
        const [target = String.empty, file = String.empty] = t.split(Resources.pathSegmentSeparator);
        return Resources.formatReleaseAddonMissing(target, manifest.name, path.basename(file, Resources.addonExtension), manifest.directory, t);
      })));

    for (const build of builds) {
      const file = path.join(output, Resources.addonOutputFolder, ...build.split(Resources.pathSegmentSeparator));
      await FolderCreation.createAsync(path.dirname(file));
      await copyFile(this.locateReleaseBuild(manifest, build), file);
    }
  }

  private locateReleaseBuild(manifest: PackageManifest, build: string): string {
    return path.join(this.releaseAddons, ...manifest.directory.split(Resources.pathSegmentSeparator), ...build.split(Resources.pathSegmentSeparator));
  }

  private describeToolchain(): string {
    return this.architecture === Resources.architectureArm64 ? Resources.addonToolchainWorkloadArm64 : Resources.addonToolchainWorkload;
  }
}
