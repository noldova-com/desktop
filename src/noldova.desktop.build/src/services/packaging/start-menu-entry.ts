/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { constants, existsSync } from "node:fs";
import { copyFile, readdir, readFile, rm, rmdir, writeFile } from "node:fs/promises";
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
  private readonly pins: string;
  private readonly oldProgram: string;

  public constructor(runner: ProcessRunner, environment: NodeJS.ProcessEnv, appData: string, name: string, menuFolder: string | null, folder: string,
    oldProgram: string) {
    const programs = path.join(appData, ...Resources.startMenuProgramsSegments);
    const file = `${name}${Resources.shortcutExtension}`;
    this.runner = runner;
    this.environment = environment;
    this.folder = folder;
    this.shortcut = path.join(programs, file);
    this.earlier = Object.isNull(menuFolder) ? null : path.join(programs, menuFolder, file);
    this.pins = path.join(appData, ...Resources.taskbarPinsSegments);
    this.oldProgram = oldProgram;
  }

  private get shortcuts(): readonly string[] {
    return Object.isNull(this.earlier) ? [this.shortcut] : [this.shortcut, this.earlier];
  }

  public static async removeTestShortcutAsync(runner: ProcessRunner, environment: NodeJS.ProcessEnv, folder: string, program: string): Promise<void> {
    const appData = environment[Resources.appDataVariable];
    if (Object.isUndefined(appData) || !path.isAbsolute(appData))
      throw new BuildException(Resources.appDataMissing);
    const entry = new StartMenuEntry(runner, environment, appData, path.basename(program, Resources.windowsProgramExtension), null, folder, program);
    await entry.removeStartingAsync(entry.shortcut, program);
  }

  public async requireNoOtherProgramAsync(program: string): Promise<void> {
    for (const shortcut of this.shortcuts) {
      if (!existsSync(shortcut))
        continue;
      const target = await this.readTargetAsync(shortcut);
      if (!StartMenuEntry.sameTarget(target, program) && !StartMenuEntry.sameTarget(target, this.oldProgram))
        throw new BuildException(Resources.formatShortcutOccupied(shortcut, target));
    }
  }

  public async removeMadeUpAsync(): Promise<readonly string[]> {
    const program = path.win32.join(Resources.smokeOfflineFolder, path.basename(this.oldProgram));
    const removed: string[] = [];
    for (const shortcut of this.shortcuts)
      if (await this.removeStartingAsync(shortcut, program))
        removed.push(shortcut);
    if (removed.length > 0)
      await this.removeEmptyFolderAsync();
    return removed;
  }

  public async placeEarlierAsync(): Promise<void> {
    if (Object.isNull(this.earlier))
      return;
    this.requireShortcut();
    await FolderCreation.createAsync(path.dirname(this.earlier));
    await copyFile(this.shortcut, this.earlier, constants.COPYFILE_EXCL);
  }

  public async requireAsync(program: string): Promise<void> {
    this.requireShortcut();
    if (!Object.isNull(this.earlier) && existsSync(this.earlier))
      throw new BuildException(Resources.formatShortcutKept(this.shortcuts, Resources.shortcutMomentInstalled));
    if (!Object.isNull(this.earlier) && existsSync(path.dirname(this.earlier)) && (await readdir(path.dirname(this.earlier))).length === 0)
      throw new BuildException(Resources.formatMenuFolderKept(path.dirname(this.earlier)));
    await this.requireTargetAsync(this.shortcut, program);
  }

  public async requireUpdateAsync(program: string, updateAsync: () => Promise<void>, updateWhileHeldAsync: (shortcut: string) => Promise<void>): Promise<string> {
    const file = `${Resources.smokeNeighbourName} ${randomUUID()}${Resources.shortcutExtension}`;
    const neighbour = path.join(path.dirname(this.earlier ?? this.shortcut), file);
    const pinned = path.join(this.pins, file);
    const created: string[] = [];
    try {
      await FolderCreation.createAsync(path.dirname(neighbour));
      await writeFile(neighbour, String.empty, { flag: Resources.exclusiveCreateFlag });
      created.push(neighbour);
      await FolderCreation.createAsync(this.pins);
      await copyFile(this.shortcut, pinned, constants.COPYFILE_EXCL);
      created.push(pinned);
      if (!Object.isNull(this.earlier))
        await this.requireHeldUpdateAsync(this.earlier, program, updateWhileHeldAsync);
      await updateAsync();
      await this.requireAsync(program);
      const missing = created.filter(t => !existsSync(t));
      if (missing.length > 0)
        throw new BuildException(Resources.formatShortcutsTaken(missing));
      await this.requireTargetAsync(pinned, program);
    }
    finally {
      for (const shortcut of created)
        await rm(shortcut, { force: true });
    }
    return Resources.formatShortcutUpdated(this.shortcut);
  }

  public async requireOthersKeptAsync(program: string, changeAsync: () => Promise<void>): Promise<string> {
    const others = new Map<string, Buffer>();
    const left: string[] = [];
    await rm(this.shortcut);
    try {
      for (const shortcut of this.shortcuts) {
        await FolderCreation.createAsync(path.dirname(shortcut));
        await this.createAsync(shortcut, program);
        others.set(shortcut, await readFile(shortcut));
      }
      await changeAsync();
      const taken: string[] = [];
      for (const [shortcut, content] of others)
        if (!existsSync(shortcut) || !content.equals(await readFile(shortcut)))
          taken.push(shortcut);
      if (taken.length > 0)
        throw new BuildException(Resources.formatOtherShortcutsTaken(taken));
    }
    finally {
      for (const shortcut of others.keys())
        if (!await this.removeStartingAsync(shortcut, program) && existsSync(shortcut))
          left.push(shortcut);
      await this.removeEmptyFolderAsync();
    }
    return [Resources.formatOtherShortcutsKept([...others.keys()]), ...left.map(t => Resources.formatShortcutLeft(t))].join(Resources.lineSeparator);
  }

  public async requireRestoredAsync(program: string, mainProcess: StartedProcess, pauseAsync: (delay: number) => Promise<unknown>, readTailAsync: () => Promise<string>): Promise<string> {
    await this.requireAsync(program);
    await rm(this.shortcut);
    const failure = await this.closeWindowAsync(mainProcess);
    if (!Object.isNull(failure))
      throw new BuildException(Resources.formatShortcutNotRestored(this.shortcut, failure, await readTailAsync()));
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

  public async closeLastWindowAsync(program: string, mainProcess: StartedProcess, readTailAsync: () => Promise<string>): Promise<void> {
    await this.requireAsync(program);
    const failure = await this.closeWindowAsync(mainProcess);
    if (!Object.isNull(failure))
      throw new BuildException(Resources.formatLastWindowNotClosed(failure, await readTailAsync()));
  }

  public requireGone(): string {
    const left = this.shortcuts.filter(t => existsSync(t));
    if (left.length > 0)
      throw new BuildException(Resources.formatShortcutKept(left, Resources.shortcutMomentUninstalled));
    return Resources.formatShortcutRemoved(this.shortcut);
  }

  private async closeWindowAsync(mainProcess: StartedProcess): Promise<string | null> {
    const closed = await this.runAsync(Resources.closeWindowScript, { [Resources.mainProcessVariable]: String(mainProcess.id) });
    return closed.output.trim() === Resources.windowClosedAnswer ? null : Resources.formatWindowNotClosed(closed.exitCode, closed.text);
  }

  private async requireHeldUpdateAsync(earlier: string, program: string, updateWhileHeldAsync: (shortcut: string) => Promise<void>): Promise<void> {
    await this.placeEarlierAsync();
    await rm(this.shortcut);
    await this.createAsync(this.shortcut, this.oldProgram);
    const held = await readFile(this.shortcut);
    await updateWhileHeldAsync(this.shortcut);
    if (!held.equals(await readFile(this.shortcut)))
      throw new BuildException(Resources.formatHeldShortcutChanged(this.shortcut));
    if (!existsSync(earlier))
      throw new BuildException(Resources.formatHeldUpdateTookEntry(earlier, this.shortcut));
    await this.requireTargetAsync(earlier, program);
  }

  private async removeStartingAsync(shortcut: string, program: string): Promise<boolean> {
    if (!existsSync(shortcut) || !StartMenuEntry.sameTarget(await this.readTargetAsync(shortcut), program))
      return false;
    const result = await this.runAsync(Resources.shortcutRemoveScript,
      { [Resources.removedShortcutVariable]: shortcut, [Resources.expectedTargetVariable]: program });
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatShortcutNotRemoved(shortcut, result.exitCode, result.text));
    return result.output.trim() === Resources.shortcutRemovedAnswer;
  }

  private async removeEmptyFolderAsync(): Promise<void> {
    if (!Object.isNull(this.earlier) && existsSync(path.dirname(this.earlier)) && (await readdir(path.dirname(this.earlier))).length === 0)
      await rmdir(path.dirname(this.earlier));
  }

  private async createAsync(shortcut: string, program: string): Promise<void> {
    const result = await this.runAsync(Resources.shortcutCreateScript, { [Resources.shortcutCreatedVariable]: shortcut, [Resources.shortcutTargetVariable]: program });
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatShortcutNotCreated(shortcut, result.exitCode, result.text));
  }

  private requireShortcut(): void {
    if (!existsSync(this.shortcut))
      throw new BuildException(Resources.formatInstalledFilesMissing([this.shortcut]));
  }

  private static sameTarget(target: string, program: string): boolean {
    return target.toUpperCase() === program.toUpperCase();
  }

  private async readTargetAsync(shortcut: string): Promise<string> {
    const result = await this.runAsync(Resources.shortcutScript, { [Resources.shortcutVariable]: shortcut });
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatShortcutReadFailed(shortcut, result.exitCode, result.text));
    return result.output.trim();
  }

  private async requireTargetAsync(shortcut: string, program: string): Promise<void> {
    const target = await this.readTargetAsync(shortcut);
    if (!StartMenuEntry.sameTarget(target, program))
      throw new BuildException(Resources.formatShortcutElsewhere(shortcut, target, program));
  }

  private runAsync(script: string, variables: NodeJS.ProcessEnv): Promise<ProcessResult> {
    const command = Buffer.from(script, Resources.powershellScriptEncoding).toString(Resources.powershellCommandEncoding);
    return this.runner.captureAsync(Resources.windowsPowershellCommand, [...Resources.powershellOptions, command], this.folder, Resources.shortcutTimeout,
      { ...this.environment, ...variables });
  }
}
