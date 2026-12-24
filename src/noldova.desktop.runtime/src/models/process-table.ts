/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { ProcessRecord } from "./process-record.js";
import type { ConsoleHost } from "./console-host.js";
import type { ProcessTableEntry } from "./process-table-entry.js";

export class ProcessTable {
  public readonly entries: readonly ProcessTableEntry[];

  public constructor(entries: readonly ProcessTableEntry[]) {
    this.entries = [...entries];
  }

  public find(processId: number): ProcessTableEntry | undefined {
    return this.entries.find(t => t.processId === processId);
  }

  public findLeader(record: ProcessRecord): ProcessTableEntry | undefined {
    const leader = this.find(record.processId);
    return !Object.isUndefined(leader) && record.isStartOf(leader) ? leader : undefined;
  }

  public findConsoleHost(host: ConsoleHost | null): ProcessTableEntry | null {
    return this.entries.find(t => t.processId === host?.processId && t.started === host.started) ?? null;
  }

  public includes(member: ProcessTableEntry): boolean {
    return this.entries.some(t => t.processId === member.processId && t.groupId === member.groupId && t.earliest <= member.latest && member.earliest <= t.latest);
  }

  public holds(member: ProcessTableEntry): boolean {
    return this.entries.some(t => t.processId === member.processId && t.groupId === member.groupId && t.started === member.started);
  }

  public findAttached(host: ProcessTableEntry): readonly ProcessTableEntry[] {
    return this.holds(host) ? this.entries.filter(t => t.terminal === host.processId && t.started >= host.started) : [];
  }

  public listGroup(groupId: number): readonly ProcessTableEntry[] {
    return this.entries.filter(t => t.groupId === groupId);
  }

  public findOrphans(record: ProcessRecord, until: number, before: number = Number.POSITIVE_INFINITY,
    takes: (entry: ProcessTableEntry) => boolean = () => true): readonly ProcessTableEntry[] {
    const orphans: ProcessTableEntry[] = [];
    for (const child of this.entries.filter(t => t.parentId === record.processId && record.isAfterRequest(t) && t.earliest <= until && t.started < before && takes(t))) {
      orphans.push(child);
      this.collect(child, Number.POSITIVE_INFINITY, orphans, takes);
    }
    return orphans;
  }

  public findTree(leader: ProcessTableEntry, takes: (entry: ProcessTableEntry) => boolean = () => true): readonly ProcessTableEntry[] {
    const tree = [leader];
    this.collect(leader, Number.POSITIVE_INFINITY, tree, takes);
    return tree;
  }

  public findLateChildren(killed: readonly ProcessTableEntry[], until: number, takes: (entry: ProcessTableEntry) => boolean = () => true): readonly ProcessTableEntry[] {
    const late: ProcessTableEntry[] = [];
    for (const parent of killed)
      this.collect(parent, until, late, takes, killed);
    return late;
  }

  private collect(parent: ProcessTableEntry, until: number, found: ProcessTableEntry[], takes: (entry: ProcessTableEntry) => boolean,
    known: readonly ProcessTableEntry[] = found): void {
    const children = this.entries.filter(t =>
      t.parentId === parent.processId && t.started >= parent.started && t.earliest <= until && takes(t) &&
      !found.some(u => u.processId === t.processId) && !known.some(u => u.processId === t.processId));
    for (const child of children) {
      found.push(child);
      this.collect(child, Number.POSITIVE_INFINITY, found, takes, known);
    }
  }
}
