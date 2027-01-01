/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { lstat, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { text } from "node:stream/consumers";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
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
  private readonly takeTurnAsync: (action: () => Promise<void>) => Promise<void>;
  private readonly ending: AbortController = new AbortController();
  private readonly reported: Map<string, string> = new Map<string, string>();
  private runningValue: Promise<void> = Promise.resolve();
  private settlingValue: Promise<void> = Promise.resolve();

  public constructor(
    folder: string,
    processes: IBackupCheckStarter,
    diagnostics: Writable,
    report: (damaged: DamagedBackup) => void,
    trimAsync: () => Promise<void>,
    takeTurnAsync: (action: () => Promise<void>) => Promise<void> = t => t()) {
    this.folder = folder;
    this.processes = processes;
    this.diagnostics = diagnostics;
    this.report = report;
    this.trimAsync = trimAsync;
    this.takeTurnAsync = takeTurnAsync;
  }

  public get running(): Promise<void> {
    return this.runningValue;
  }

  public start(): void {
    this.runningValue = this.runningValue.then(() => this.runAsync());
  }

  public checkDatabase(file: string, finishAsync: (problem: string | null) => Promise<void>): void {
    this.runningValue = this.runningValue.then(() => this.checkDatabaseAsync(file, finishAsync));
  }

  public get signal(): AbortSignal {
    return this.ending.signal;
  }

  public run(actionAsync: () => Promise<void>): void {
    this.runningValue = this.runningValue.then(() => actionAsync());
  }

  public runInTurnAsync(actionAsync: () => Promise<void>): Promise<void> {
    return this.takeTurnAsync(actionAsync);
  }

  public async checkCopyAsync(file: string, signal: AbortSignal): Promise<string | null> {
    const result = await this.readResultAsync(file, Resources.formatDailyBackupCheckUnfinished, AbortSignal.any([this.ending.signal, signal]));
    if (Object.isNull(result))
      throw new BackupVerificationException();
    return result === Resources.integrityOk ? null : BackupChecks.shorten(result);
  }

  public compareAsync(script: string, copy: string, older: string, signal: AbortSignal): Promise<string | null> {
    return this.readAsync([script, copy, older], older, t => Resources.formatDailyBackupNotCompared(t), AbortSignal.any([this.ending.signal, signal]), true);
  }

  public digestAsync(file: string, signal: AbortSignal = this.ending.signal): Promise<string | null> {
    return this.readAsync([Resources.contentDigestScript, file], file, Resources.formatDailyBackupNotRead, AbortSignal.any([this.ending.signal, signal]), false);
  }

  public get settling(): Promise<void> {
    return this.settlingValue;
  }

  public settle(owner: string | null): void {
    const files = [...this.reported].filter(([, t]) => t === owner).map(([t]) => t);
    this.settlingValue = this.settlingValue.then(() => this.settleAsync(files));
  }

  public async endAsync(): Promise<void> {
    this.ending.abort();
    await this.runningValue;
    await this.settlingValue;
  }

  private async runAsync(): Promise<void> {
    const tried = new Set<string>();
    try {
      for (const backup of await this.listAsync(Resources.unreportedSuffix))
        if (!this.reported.has(path.join(this.folder, backup.name)))
          await this.reportAsync(backup);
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

  private async checkDatabaseAsync(file: string, finishAsync: (problem: string | null) => Promise<void>): Promise<void> {
    if (this.ending.signal.aborted)
      return;
    try {
      const result = await this.readResultAsync(file, Resources.formatDatabaseCheckUnfinished);
      if (!Object.isNull(result))
        await finishAsync(result === Resources.integrityOk ? null : BackupChecks.shorten(result));
    }
    catch (error) {
      if (!this.ending.signal.aborted)
        this.diagnostics.write(Resources.formatDatabaseCheckUnfinished(file, String(error)));
    }
  }

  private async findNextAsync(tried: ReadonlySet<string>): Promise<UncheckedBackup | null> {
    return (await this.listAsync(Resources.uncheckedSuffix)).find(t => !tried.has(t.name)) ?? null;
  }

  private async listAsync(suffix: string): Promise<readonly UncheckedBackup[]> {
    if (this.ending.signal.aborted)
      return [];
    return UncheckedBackup.list(await FilePresence.unlessMissingAsync(readdir(this.folder)) ?? [], suffix);
  }

  private async checkAsync(backup: UncheckedBackup): Promise<void> {
    const file = path.join(this.folder, backup.name);
    const status = await lstat(file, { bigint: true });
    const record = await BackupRecord.readAsync(file);
    const result = record.matches(status) ? Resources.integrityOk : await this.readResultAsync(file, Resources.formatBackupCheckUnfinished);
    if (!Object.isNull(result))
      await this.takeTurnAsync(() => this.finishAsync(backup, file, status, result));
  }

  private async finishAsync(backup: UncheckedBackup, file: string, status: BigIntStats, result: string): Promise<void> {
    const isSound = result === Resources.integrityOk;
    if (!await this.concludeAsync(backup.owner, file, status, isSound ? null : result))
      return;
    if (!isSound) {
      await this.reportAsync(backup);
      return;
    }
    await BackupRetention.trimSeriesAsync(file, backup.series, this.diagnostics);
    await this.trimAsync();
  }

  private async concludeAsync(owner: string, file: string, status: BigIntStats, problem: string | null): Promise<boolean> {
    const guard = await BackupGuard.holdAsync(this.folder);
    try {
      if (!BackupRecord.areSame(status, await lstat(file, { bigint: true }))) {
        this.diagnostics.write(Resources.formatBackupChangedDuringCheck(file));
        return false;
      }
      if (!Object.isNull(problem)) {
        this.diagnostics.write(Resources.formatBackupDamaged(file, await BackupRetention.findNewestAsync(this.folder, owner),
          BackupChecks.shorten(problem)));
        await rename(`${file}${Resources.uncheckedSuffix}`, `${file}${Resources.unreportedSuffix}`);
        return true;
      }
      if (!await this.recordAsync(file, status))
        return false;
      await rm(`${file}${Resources.uncheckedSuffix}`, { force: true });
      return true;
    }
    finally {
      guard.release();
    }
  }

  private async recordAsync(file: string, status: BigIntStats): Promise<boolean> {
    const existing = await BackupRecord.readAsync(file);
    if (existing.isUnreadable) {
      existing.tellProblem(this.diagnostics);
      return false;
    }
    if (existing.matches(status))
      return true;
    await BackupRecord.writeAsync(file, this.diagnostics, status);
    const current = await lstat(file, { bigint: true });
    const written = await BackupRecord.readAsync(file);
    if (written.isUnreadable) {
      written.tellProblem(this.diagnostics);
      return false;
    }
    if (written.matches(current))
      return true;
    if (!BackupRecord.areSame(status, current))
      this.diagnostics.write(Resources.formatBackupChangedDuringCheck(file));
    await rm(`${file}${Resources.recordSuffix}`, { force: true });
    return false;
  }

  private async reportAsync(backup: UncheckedBackup): Promise<void> {
    const file = path.join(this.folder, backup.name);
    const checkedFile = await BackupRetention.findNewestAsync(this.folder, backup.owner);
    this.reported.set(file, backup.owner);
    this.report(new DamagedBackup(backup.owner, file, checkedFile));
  }

  private async settleAsync(files: readonly string[]): Promise<void> {
    for (const file of files)
      try {
        await FilePresence.unlessMissingAsync(rename(`${file}${Resources.unreportedSuffix}`, `${file}${Resources.damagedSuffix}`));
      }
      catch (error) {
        this.diagnostics.write(Resources.formatDamageNotSettled(file, String(error)));
      }
  }

  private static shorten(problem: string): string {
    return problem.split(Resources.lineSeparator, Resources.loggedProblemLines).join(Resources.problemSeparator);
  }

  private readResultAsync(file: string, formatUnfinished: (file: string, reason: string) => string,
    signal: AbortSignal = this.ending.signal): Promise<string | null> {
    return this.readAsync([Resources.backupCheckScript, file], file, formatUnfinished, signal, false);
  }

  private async readAsync(script: readonly string[], file: string, formatUnfinished: (file: string, reason: string) => string, signal: AbortSignal,
    mayBeEmpty: boolean): Promise<string | null> {
    const request = new ProcessRequest(process.execPath, [Resources.nodeEvaluateArgument, ...script], this.folder,
      { [Resources.runAsNodeVariable]: Resources.runAsNodeValue }, [], signal);
    const check = await this.processes.startAsync(Resources.reservedModuleId, request);
    const [output, errors, exit] = await Promise.all([text(check.output), text(check.errors), check.exited]);
    if (exit.isClean && (mayBeEmpty || output.length > 0))
      return output;
    if (!signal.aborted)
      this.diagnostics.write(formatUnfinished(file, errors.trim()));
    return null;
  }
}
