/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { ProcessResult } from "../../models/processes/process-result.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import type { StartedProcess } from "../processes/started-process.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { Resources } from "../../resources.ts";

export class StartMenuEntry {
  private readonly runner: ProcessRunner;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly folder: string;
  private readonly shortcut: string;
  private readonly earlier: string | null;
  private readonly pinned: string;
  private other: Buffer | null = null;

  public constructor(runner: ProcessRunner, environment: NodeJS.ProcessEnv, appData: string, name: string, menuFolder: string | null, folder: string) {
    const programs = path.join(appData, ...Resources.startMenuProgramsSegments);
    const file = `${name}${Resources.shortcutExtension}`;
    this.runner = runner;
    this.environment = environment;
    this.folder = folder;
    this.shortcut = path.join(programs, file);
    this.earlier = Object.isNull(menuFolder) ? null : path.join(programs, menuFolder, file);
    this.pinned = path.join(appData, ...Resources.taskbarPinsSegments, `${Resources.smokeNeighbourName}${Resources.shortcutExtension}`);
  }

  private get shortcuts(): readonly string[] {
    return Object.isNull(this.earlier) ? [this.shortcut] : [this.shortcut, this.earlier];
  }

  public async placeEarlierAsync(): Promise<void> {
    if (Object.isNull(this.earlier))
      return;
    this.requireShortcut();
    await FolderCreation.createAsync(path.dirname(this.earlier));
    await copyFile(this.shortcut, this.earlier);
  }

  public async requireAsync(program: string): Promise<void> {
    this.requireShortcut();
    if (!Object.isNull(this.earlier) && existsSync(this.earlier))
      throw new BuildException(Resources.formatShortcutKept(this.shortcuts, Resources.shortcutMomentInstalled));
    if (!Object.isNull(this.earlier) && existsSync(path.dirname(this.earlier)) && (await readdir(path.dirname(this.earlier))).length === 0)
      throw new BuildException(Resources.formatMenuFolderKept(path.dirname(this.earlier)));
    await this.requireTargetAsync(this.shortcut, program);
  }

  public async requireUpdateAsync(program: string, updateAsync: () => Promise<ProcessResult>): Promise<string> {
    await this.placeEarlierAsync();
    const neighbour = path.join(path.dirname(this.earlier ?? this.shortcut), path.basename(this.pinned));
    await writeFile(neighbour, String.empty);
    await FolderCreation.createAsync(path.dirname(this.pinned));
    await copyFile(this.shortcut, this.pinned);
    try {
      const update = await updateAsync();
      if (!update.isSuccessful)
        throw new BuildException(Resources.formatSmokeReinstallRefused(update.exitCode, update.text));
      await this.requireAsync(program);
      const missing = [neighbour, this.pinned].filter(t => !existsSync(t));
      if (missing.length > 0)
        throw new BuildException(Resources.formatShortcutsTaken(missing));
      await this.requireTargetAsync(this.pinned, program);
    }
    finally {
      await rm(neighbour, { force: true });
      await rm(this.pinned, { force: true });
    }
    return Resources.formatShortcutUpdated(this.shortcut);
  }

  public async placeOtherAsync(program: string): Promise<void> {
    const result = await this.runAsync(Resources.shortcutCreateScript, { [Resources.shortcutCreatedVariable]: this.shortcut, [Resources.shortcutTargetVariable]: program });
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatShortcutNotCreated(this.shortcut, result.exitCode, result.text));
    this.other = await readFile(this.shortcut);
  }

  public async requireOtherKeptAsync(): Promise<void> {
    if (Object.isNull(this.other))
      return;
    if (!existsSync(this.shortcut) || !this.other.equals(await readFile(this.shortcut)))
      throw new BuildException(Resources.formatOtherShortcutTaken(this.shortcut));
    await rm(this.shortcut);
  }

  public async requireRestoredAsync(program: string, mainProcess: StartedProcess, pauseAsync: (delay: number) => Promise<unknown>, readTailAsync: () => Promise<string>): Promise<string> {
    await this.requireAsync(program);
    await rm(this.shortcut);
    const closed = await this.runAsync(Resources.closeWindowScript, { [Resources.mainProcessVariable]: String(mainProcess.id) });
    if (closed.output.trim() !== Resources.windowClosedAnswer)
      throw new BuildException(Resources.formatShortcutNotRestored(this.shortcut, Resources.formatWindowNotClosed(closed.exitCode, closed.text), await readTailAsync()));
    for (let poll = 0; !existsSync(this.shortcut); poll++) {
      if (mainProcess.hasExited)
        throw new BuildException(Resources.formatShortcutNotRestored(this.shortcut, Resources.formatMainEndedWithWindow(mainProcess.ending), await readTailAsync()));
      if (poll === Resources.shortcutPolls)
        throw new BuildException(Resources.formatShortcutNotRestored(this.shortcut, Resources.formatShortcutWaitOver(Resources.shortcutWait / Resources.millisecondsPerSecond),
          await readTailAsync()));
      await pauseAsync(Resources.smokePollInterval);
    }
    await pauseAsync(Resources.smokePollInterval);
    await this.requireAsync(program);
    return Resources.formatShortcutRestored(this.shortcut);
  }

  public requireGone(): void {
    const left = this.shortcuts.filter(t => existsSync(t));
    if (left.length > 0)
      throw new BuildException(Resources.formatShortcutKept(left, Resources.shortcutMomentUninstalled));
  }

  private requireShortcut(): void {
    if (!existsSync(this.shortcut))
      throw new BuildException(Resources.formatInstalledFilesMissing([this.shortcut]));
  }

  private async requireTargetAsync(shortcut: string, program: string): Promise<void> {
    const result = await this.runAsync(Resources.shortcutScript, { [Resources.shortcutVariable]: shortcut });
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatShortcutReadFailed(shortcut, result.exitCode, result.text));
    const target = result.output.trim();
    if (target.toUpperCase() !== program.toUpperCase())
      throw new BuildException(Resources.formatShortcutElsewhere(shortcut, target, program));
  }

  private runAsync(script: string, variables: NodeJS.ProcessEnv): Promise<ProcessResult> {
    const command = Buffer.from(script, Resources.powershellScriptEncoding).toString(Resources.powershellCommandEncoding);
    return this.runner.captureAsync(Resources.windowsPowershellCommand, [...Resources.powershellOptions, command], this.folder, Resources.shortcutTimeout,
      { ...this.environment, ...variables });
  }
}
