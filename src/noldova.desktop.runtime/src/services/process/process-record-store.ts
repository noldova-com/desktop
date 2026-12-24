/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLOutputValue } from "node:sqlite";

import "@noldova/context.core";

import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import type { IModuleDatabase } from "../../interfaces/i-module-database.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import { ConsoleHost } from "../../models/console-host.js";
import { KeptProcessRecord } from "../../models/kept-process-record.js";
import { ProcessRecord } from "../../models/process-record.js";
import { ShellChange } from "../../models/shell-change.js";
import { Resources } from "../../resources.js";
import { ProcessRecordIds } from "./process-record-ids.js";

export class ProcessRecordStore {
  private readonly database: IModuleDatabase;
  private readonly saves: IShellSaves;
  private readonly onFailed: (reason: string, isFirst: boolean) => void;
  private readonly ids: ProcessRecordIds;
  private readonly kept: Map<number, KeptProcessRecord> = new Map();
  private readonly owed: Set<number> = new Set();
  private sending: Promise<void> | null = null;
  private isFailing: boolean = false;

  public constructor(database: IModuleDatabase, saves: IShellSaves, onFailed: (reason: string, isFirst: boolean) => void) {
    this.database = database;
    this.saves = saves;
    this.onFailed = onFailed;
    this.ids = ProcessRecordIds.of(database);
  }

  public get isOwed(): boolean {
    return !this.saves.hasEnded && (this.owed.size > 0 || !Object.isNull(this.sending));
  }

  public add(moduleId: string, processId: number, program: string, executable: string, boot: string, requested: number, started: number, clockOffset: number, isTerminal: boolean): ProcessRecord {
    const record = new ProcessRecord(this.ids.next(), moduleId, processId, program, executable, boot, requested, started, started, clockOffset, isTerminal);
    this.kept.set(record.id, new KeptProcessRecord(record));
    this.owed.add(record.id);
    this.send();
    return record;
  }

  public markSeen(records: readonly ProcessRecord[], seen: number, clockOffset: number, findConsoleHost: (record: ProcessRecord) => ConsoleHost | null): void {
    for (const kept of records.map(t => this.kept.get(t.id)).filter(t => !Object.isUndefined(t))) {
      kept.seen = seen;
      kept.clockOffset = clockOffset;
      if (kept.record.isTerminal === true)
        kept.consoleHost ??= findConsoleHost(kept.record);
      this.owed.add(kept.record.id);
    }
    this.send();
  }

  public remove(record: ProcessRecord): void {
    const kept = this.kept.get(record.id);
    this.kept.delete(record.id);
    if (Object.isUndefined(kept) || kept.isSent)
      this.owed.add(record.id);
    else
      this.owed.delete(record.id);
    this.send();
  }

  public readAll(): readonly ProcessRecord[] {
    const records = this.database.readAll(Resources.readOwnedProcessesStatement).map(t => ProcessRecordStore.toRecord(t));
    this.ids.skip(records.map(t => t.id));
    return records;
  }

  public async saveOwedAsync(): Promise<void> {
    await this.settledAsync();
    this.send();
    await this.settledAsync();
  }

  private async settledAsync(): Promise<void> {
    while (!Object.isNull(this.sending))
      await this.sending;
  }

  private send(): void {
    if (!Object.isNull(this.sending) || !this.isOwed)
      return;
    const ids = [...this.owed];
    this.owed.clear();
    this.sending = this.saves.saveAsync(ids.map(t => this.describe(t)), ShellSaveKind.Record).then(failure => {
      this.sending = null;
      const isFirst = !this.isFailing;
      this.isFailing = !Object.isNull(failure);
      if (Object.isNull(failure)) {
        this.send();
        return;
      }
      for (const id of ids)
        this.owed.add(id);
      this.onFailed(failure, isFirst);
    });
  }

  private describe(id: number): ShellChange {
    const kept = this.kept.get(id);
    if (Object.isUndefined(kept))
      return new ShellChange(Resources.deleteOwnedProcessStatement, id);
    kept.isSent = true;
    const record = kept.record;
    return new ShellChange(Resources.writeOwnedProcessStatement, id, record.moduleId, record.processId, record.program, record.executable, record.boot, record.requested,
      record.started, kept.seen, kept.clockOffset, Number(record.isTerminal), kept.consoleHost?.processId ?? null, kept.consoleHost?.started ?? null);
  }

  private static toRecord(row: Record<string, SQLOutputValue>): ProcessRecord {
    const terminal = row[Resources.terminalColumn];
    const host = row[Resources.consoleHostColumn];
    return new ProcessRecord(
      Number(row[Resources.idColumn]),
      String(row[Resources.moduleColumn]),
      Number(row[Resources.processIdColumn]),
      String(row[Resources.programColumn]),
      String(row[Resources.executableColumn]),
      String(row[Resources.bootColumn]),
      Number(row[Resources.requestedColumn]),
      Number(row[Resources.startedColumn]),
      Number(row[Resources.seenColumn]),
      Number(row[Resources.clockOffsetColumn]),
      Object.isNumber(terminal) ? terminal === 1 : null,
      Object.isNumber(host) ? new ConsoleHost(host, Number(row[Resources.consoleHostStartedColumn])) : null);
  }
}
