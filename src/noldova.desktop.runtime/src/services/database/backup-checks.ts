/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { text } from "node:stream/consumers";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { IBackupCheckStarter } from "../../interfaces/i-backup-check-starter.js";
import { DamagedBackup } from "../../models/damaged-backup.js";
import { ProcessRequest } from "../../models/process-request.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupRecord } from "./backup-record.js";
import { BackupRetention } from "./backup-retention.js";
import { UncheckedBackup } from "./unchecked-backup.js";

export class BackupChecks {
  private readonly folder: string;
  private readonly processes: IBackupCheckStarter;
  private readonly diagnostics: Writable;
  private readonly report: (damaged: DamagedBackup) => void;
  private readonly trimAsync: () => Promise<void>;
  private readonly ending: AbortController = new AbortController();
  private runningValue: Promise<void> = Promise.resolve();

  public constructor(
    folder: string,
    processes: IBackupCheckStarter,
    diagnostics: Writable,
    report: (damaged: DamagedBackup) => void,
    trimAsync: () => Promise<void>) {
    this.folder = folder;
    this.processes = processes;
    this.diagnostics = diagnostics;
    this.report = report;
    this.trimAsync = trimAsync;
  }

  public get running(): Promise<void> {
    return this.runningValue;
  }

  public start(): void {
    this.runningValue = this.runningValue.then(() => this.runAsync());
  }

  public async endAsync(): Promise<void> {
    this.ending.abort();
    await this.runningValue;
  }

  private async runAsync(): Promise<void> {
    const tried = new Set<string>();
    try {
      for (let backup = await this.findNextAsync(tried); !Object.isNull(backup); backup = await this.findNextAsync(tried)) {
        tried.add(backup.name);
        await this.checkAsync(backup);
      }
    }
    catch (error) {
      if (!this.ending.signal.aborted)
        this.diagnostics.write(Resources.formatBackupsNotChecked(this.folder, String(error)));
    }
  }

  private async findNextAsync(tried: ReadonlySet<string>): Promise<UncheckedBackup | null> {
    if (this.ending.signal.aborted)
      return null;
    const names = await FilePresence.unlessMissingAsync(readdir(this.folder)) ?? [];
    return names.map(t => UncheckedBackup.parse(t)).filter(t => !Object.isNull(t)).filter(t => names.includes(t.name) && !tried.has(t.name)).sort((a, b) => b.compare(a)).at(0) ?? null;
  }

  private async checkAsync(backup: UncheckedBackup): Promise<void> {
    const file = path.join(this.folder, backup.name);
    const status = await lstat(file, { bigint: true });
    if (!await BackupRecord.matchesAsync(file, status)) {
      const result = await this.readResultAsync(file);
      if (Object.isNull(result))
        return;
      if (result !== Resources.integrityOk) {
        await this.reportDamageAsync(backup.owner, file, result);
        return;
      }
      if (!BackupRecord.areSame(status, await lstat(file, { bigint: true }))) {
        this.diagnostics.write(Resources.formatBackupChangedDuringCheck(file));
        return;
      }
      if (!await this.recordAsync(file))
        return;
    }
    await rm(`${file}${Resources.uncheckedSuffix}`, { force: true });
    await BackupRetention.trimSeriesAsync(file, backup.series, this.diagnostics);
    await this.trimAsync();
  }

  private async reportDamageAsync(owner: string, file: string, problem: string): Promise<void> {
    const checkedFile = await BackupRetention.findNewestAsync(this.folder, owner);
    this.diagnostics.write(Resources.formatBackupDamaged(file, checkedFile, problem.split(Resources.lineSeparator, Resources.loggedProblemLines).join(Resources.problemSeparator)));
    this.report(new DamagedBackup(owner, file, checkedFile));
    await rename(`${file}${Resources.uncheckedSuffix}`, `${file}${Resources.damagedSuffix}`);
  }

  private async readResultAsync(file: string): Promise<string | null> {
    const request = new ProcessRequest(process.execPath, [Resources.nodeEvaluateArgument, Resources.backupCheckScript, file], this.folder,
      { [Resources.runAsNodeVariable]: Resources.runAsNodeValue }, [], this.ending.signal);
    const check = await this.processes.startAsync(Resources.reservedModuleId, request);
    const [output, errors, exit] = await Promise.all([text(check.output), text(check.errors), check.exited]);
    if (exit.isClean && output.length > 0)
      return output;
    if (!this.ending.signal.aborted)
      this.diagnostics.write(Resources.formatBackupCheckUnfinished(file, errors.trim()));
    return null;
  }

  private async recordAsync(file: string): Promise<boolean> {
    const guard = await BackupGuard.holdAsync(this.folder);
    try {
      await BackupRecord.writeAsync(file, this.diagnostics);
      return await BackupRecord.matchesAsync(file, await lstat(file, { bigint: true }));
    }
    finally {
      guard.release();
    }
  }
}
