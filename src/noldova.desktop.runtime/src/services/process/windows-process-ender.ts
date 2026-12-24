/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import { NoJobForExitCodeException } from "../../exceptions/no-job-for-exit-code.exception.js";
import type { IProcessEnder } from "../../interfaces/i-process-ender.js";
import type { IProcessTableReader } from "../../interfaces/i-process-table.reader.js";
import type { IWindowsProcessApi } from "../../interfaces/i-windows-process-api.js";
import { ConsoleHost } from "../../models/console-host.js";
import { KeptProgram } from "../../models/kept-program.js";
import { ProcessEnding } from "../../models/process-ending.js";
import type { ProcessKilling } from "../../models/process-killing.js";
import type { ProcessRecord } from "../../models/process-record.js";
import type { ProcessSettings } from "../../models/process-settings.js";
import { ProcessTable } from "../../models/process-table.js";
import type { ProcessTableEntry } from "../../models/process-table-entry.js";
import type { RunningProcess } from "../../models/running-process.js";
import { TerminalPrograms } from "../../models/terminal-programs.js";
import { Resources } from "../../resources.js";
import type { ProcessClock } from "./process-clock.js";
import { ProcessSignals } from "./process-signals.js";
import { WindowsProcessJob } from "./windows-process-job.js";
import type { WindowsProcessKiller } from "./windows-process-killer.js";

export class WindowsProcessEnder implements IProcessEnder {
  private readonly api: IWindowsProcessApi;
  private readonly adopted: Map<number, WindowsProcessJob> = new Map();
  private readonly unadopted: Map<number, unknown> = new Map();
  private readonly jobs: Map<ProcessRecord, WindowsProcessJob> = new Map();
  private readonly terminals: Map<ProcessRecord, TerminalPrograms> = new Map();
  private readonly reader: IProcessTableReader;
  private readonly killer: WindowsProcessKiller;
  private readonly settings: ProcessSettings;
  private readonly clock: ProcessClock;

  public constructor(api: IWindowsProcessApi, reader: IProcessTableReader, killer: WindowsProcessKiller, settings: ProcessSettings, clock: ProcessClock) {
    this.api = api;
    this.reader = reader;
    this.killer = killer;
    this.settings = settings;
    this.clock = clock;
  }

  public adopt(processId: number, holdsDescendants: boolean): void {
    try {
      this.adopted.set(processId, WindowsProcessJob.open(this.api, processId, holdsDescendants));
    }
    catch (error) {
      this.unadopted.set(processId, error);
    }
  }

  public claim(record: ProcessRecord): void {
    const job = this.adopted.get(record.processId);
    const failure = this.unadopted.get(record.processId);
    this.forget(record.processId);
    if (Object.isUndefined(job))
      throw failure;
    this.jobs.set(record, job);
  }

  public findConsoleHost(record: ProcessRecord): ConsoleHost | null {
    const host = this.readConsoleHost(record);
    return Object.isNull(host) ? null : new ConsoleHost(host.processId, host.started);
  }

  public async readExitCodeAsync(processId: number): Promise<number> {
    const job = [...this.jobs].find(([t]) => t.processId === processId)?.[1];
    if (Object.isUndefined(job))
      throw new NoJobForExitCodeException(processId);
    return await job.readExitCodeAsync(this.settings.endMilliseconds);
  }

  public async stopAsync(running: readonly RunningProcess[], kept: readonly KeptProgram[]): Promise<readonly ProcessEnding[]> {
    for (const item of running) {
      this.noteTerminal(item.record);
      item.beginEnd();
    }
    try {
      const bound = Date.now() + this.settings.graceMilliseconds;
      const deadline = this.clock.now() + this.settings.graceMilliseconds;
      const exits = await Promise.all(running.map(async t => [t.record, await this.waitForExitAsync(t)] as const));
      const isSpent = exits.some(([, exited]) => Object.isUndefined(exited));
      let table = new ProcessTable([]);
      await ProcessSignals.waitAsync(async () => {
        table = await this.reader.readAsync();
        return isSpent || this.clock.now() >= deadline || exits.every(([record, exited]) => this.isSettled(table, record, exited));
      }, bound - Date.now());
      return await this.killTreesAsync([
        ...exits.map(([record, exited]) => [record, this.addMembers(table, record, this.findTree(table, record, exited)), []] as const),
        ...kept.map(t => [t.record, this.addMembers(table, t.record, t.members.filter(u => table.includes(u))), []] as const)
      ]);
    }
    finally {
      for (const record of [...running, ...kept].map(t => t.record))
        this.close(record);
    }
  }

  public async endAfterExitAsync(record: ProcessRecord, isClean: boolean): Promise<readonly ProcessEnding[] | KeptProgram> {
    const job = this.jobs.get(record);
    await job?.waitForExitAsync(this.settings.endMilliseconds);
    const members = Object.isUndefined(job) || job.listProcessIds().length === 0 ? [] : this.addMembers(await this.reader.readAsync(), record, []);
    if (members.length === 0) {
      this.close(record);
      return [new ProcessEnding(record)];
    }
    if (isClean)
      return new KeptProgram(record, members);
    try {
      return await this.killTreesAsync([[record, members, []]]);
    }
    finally {
      this.close(record);
    }
  }

  public followAsync(kept: readonly KeptProgram[]): Promise<readonly ProcessEnding[]> {
    return Promise.resolve(kept.flatMap(t => this.check(t.record)));
  }

  public async stopKeptAsync(kept: KeptProgram): Promise<readonly ProcessEnding[]> {
    const members = this.addMembers(await this.reader.readAsync(), kept.record, []);
    const endings = await this.killTreesAsync([[kept.record, members, []]]);
    await ProcessSignals.waitAsync(() => this.listMembers(kept.record).length === 0, this.settings.endMilliseconds);
    const remaining = this.listMembers(kept.record);
    if (remaining.length === 0)
      this.close(kept.record);
    return [new ProcessEnding(kept.record, endings.flatMap(t => t.forced), remaining)];
  }

  public async releaseKeptAsync(kept: KeptProgram): Promise<readonly ProcessEnding[] | null> {
    if (!await ProcessSignals.waitAsync(() => this.listMembers(kept.record).length === 0, this.settings.endMilliseconds))
      return null;
    this.close(kept.record);
    return [new ProcessEnding(kept.record)];
  }

  public async endLeftoversAsync(records: readonly ProcessRecord[]): Promise<readonly ProcessEnding[]> {
    const table = await this.reader.readAsync();
    const terminals = records.filter(t => t.isTerminal !== false);
    for (const record of terminals)
      this.terminals.set(record, new TerminalPrograms(table.findConsoleHost(record.consoleHost)));
    try {
      return await this.killTreesAsync(records.map(t => this.findLeftovers(table, t)));
    }
    finally {
      for (const record of terminals)
        this.terminals.delete(record);
    }
  }

  private findLeftovers(table: ProcessTable, record: ProcessRecord): readonly [ProcessRecord, readonly ProcessTableEntry[], readonly number[]] {
    const terminal = this.terminals.get(record);
    const takes = terminal?.createFilter(table);
    const attached = terminal?.findAttached(table) ?? [];
    const holder = table.find(record.processId);
    if (!Object.isUndefined(holder) && record.isStartOf(holder) && WindowsProcessEnder.isRunBy(holder, record)) {
      const tree = WindowsProcessEnder.join(table.findTree(holder, takes), attached);
      return [record, tree, Object.isNull(record.isTerminal) ? WindowsProcessEnder.listOthers(table.findTree(holder), tree) : []];
    }
    const before = holder?.started ?? Number.POSITIVE_INFINITY;
    const orphans = WindowsProcessEnder.join(table.findOrphans(record, record.seen, before, takes), attached);
    const known = table.findOrphans(record, Number.POSITIVE_INFINITY, before, record.isTerminal === true ? takes : undefined);
    return [record, orphans, WindowsProcessEnder.listOthers(known, orphans)];
  }

  private static listOthers(known: readonly ProcessTableEntry[], ended: readonly ProcessTableEntry[]): readonly number[] {
    return known.filter(t => !ended.includes(t)).map(t => t.processId);
  }

  private static join(tree: readonly ProcessTableEntry[], others: readonly ProcessTableEntry[]): readonly ProcessTableEntry[] {
    return [...tree, ...others.filter(t => !tree.some(u => u.processId === t.processId))];
  }

  private static isRunBy(leader: ProcessTableEntry, record: ProcessRecord): boolean {
    return !Object.isNull(leader.executable) && path.win32.normalize(leader.executable).toLowerCase() === path.win32.normalize(record.executable).toLowerCase();
  }

  private check(record: ProcessRecord): readonly ProcessEnding[] {
    try {
      if (this.listMembers(record).length > 0)
        return [];
      this.close(record);
      return [new ProcessEnding(record)];
    }
    catch (error) {
      return [new ProcessEnding(record, [], [], [], error)];
    }
  }

  private listMembers(record: ProcessRecord): readonly number[] {
    return this.jobs.get(record)?.listProcessIds() ?? [];
  }

  private addMembers(table: ProcessTable, record: ProcessRecord, tree: readonly ProcessTableEntry[]): readonly ProcessTableEntry[] {
    const members = this.listMembers(record);
    const attached = this.terminals.get(record)?.findAttached(table) ?? [];
    return WindowsProcessEnder.join(tree, table.entries.filter(t => members.includes(t.processId) || attached.includes(t)));
  }

  private findLate(first: ProcessKilling, record: ProcessRecord, tree: readonly ProcessTableEntry[], until: number): readonly ProcessTableEntry[] {
    return first.table.findLateChildren(tree.filter(t => !first.replaced.includes(t.processId)), until, this.terminals.get(record)?.createFilter(first.table));
  }

  private noteTerminal(record: ProcessRecord): void {
    const job = this.jobs.get(record);
    if (!Object.isUndefined(job) && job.isTerminal)
      this.terminals.set(record, new TerminalPrograms(this.readConsoleHost(record)));
  }

  private readConsoleHost(record: ProcessRecord): ProcessTableEntry | null {
    const host = this.jobs.get(record)?.findConsoleHost() ?? null;
    return !Object.isNull(host) && record.isAfterRequest(host) ? host : null;
  }

  private async waitForExitAsync(item: RunningProcess): Promise<number | undefined> {
    const bound = Date.now() + this.settings.graceMilliseconds;
    const early = await ProcessSignals.waitForAsync(item.exitTime, Math.min(Resources.terminalExitReportMilliseconds, this.settings.graceMilliseconds));
    const job = this.jobs.get(item.record);
    if (!Object.isUndefined(early) || Object.isUndefined(job) || !job.isTerminal)
      return early ?? await ProcessSignals.waitForAsync(item.exitTime, bound - Date.now());
    const exit = ProcessSignals.waitForAsync(item.exitTime, bound - Date.now());
    const waiting = new AbortController();
    void exit.then(() => waiting.abort());
    await ProcessSignals.waitAsync(async () => waiting.signal.aborted || job.hasExited && this.isSettled(await this.reader.readAsync(), item.record, undefined), bound - Date.now());
    if (!waiting.signal.aborted && job.hasExited)
      item.releaseOutput();
    return await exit;
  }

  private isSettled(table: ProcessTable, record: ProcessRecord, exited: number | undefined): boolean {
    const isIdle = this.addMembers(table, record, this.findTree(table, record, exited)).length === 0;
    return this.terminals.get(record)?.isSettled(table, isIdle) ?? isIdle;
  }

  private forget(processId: number): void {
    this.adopted.delete(processId);
    this.unadopted.delete(processId);
  }

  private close(record: ProcessRecord): void {
    this.jobs.get(record)?.close();
    this.jobs.delete(record);
    this.terminals.delete(record);
  }

  private findTree(table: ProcessTable, record: ProcessRecord, exited: number | undefined): readonly ProcessTableEntry[] {
    const leader = Object.isUndefined(exited) ? table.findLeader(record) : undefined;
    const takes = this.terminals.get(record)?.createFilter(table);
    return Object.isUndefined(leader) ? table.findOrphans(record, exited ?? this.clock.now(), undefined, takes) : table.findTree(leader, takes);
  }

  private async killTreesAsync(trees: readonly (readonly [ProcessRecord, readonly ProcessTableEntry[], readonly number[]])[]): Promise<readonly ProcessEnding[]> {
    const targets = trees.flatMap(([, t]) => t);
    if (targets.length === 0)
      return trees.map(([record, , left]) => new ProcessEnding(record, [], [], left));
    const first = await this.killer.killAsync(targets, this.settings.endMilliseconds, true);
    const until = this.clock.now();
    const grown = trees.map(([record, tree, left]) => [record, tree, this.findLate(first, record, tree, until), left] as const);
    const late = grown.flatMap(([, , t]) => t);
    const second = late.length === 0 ? undefined : await this.killer.killAsync(late, this.settings.endMilliseconds, false);
    const killed = [...first.killed, ...second?.killed ?? []];
    const running = [...first.running, ...second?.running ?? []];
    return grown.map(([record, tree, children, left]) => {
      const processIds = [...tree, ...children].map(t => t.processId);
      return new ProcessEnding(record, processIds.filter(t => killed.includes(t)), processIds.filter(t => running.includes(t)), left);
    });
  }
}
