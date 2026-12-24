/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";
import type { ProcessTable } from "./process-table.js";
import type { ProcessTableEntry } from "./process-table-entry.js";

export class TerminalPrograms {
  private readonly host: ProcessTableEntry | null;
  private settledReads: number = 0;

  public constructor(host: ProcessTableEntry | null) {
    this.host = host;
  }

  public isSettled(table: ProcessTable, isIdle: boolean): boolean {
    const host = this.host;
    if (!isIdle || !Object.isNull(host) && TerminalPrograms.isAwaited(table, host)) {
      this.settledReads = 0;
      return false;
    }
    this.settledReads++;
    return Object.isNull(host) || !table.holds(host) || this.settledReads >= Resources.terminalSettledReads;
  }

  public findAttached(table: ProcessTable): readonly ProcessTableEntry[] {
    return Object.isNull(this.host) ? [] : table.findAttached(this.host);
  }

  public createFilter(table: ProcessTable): (entry: ProcessTableEntry) => boolean {
    const attached = this.findAttached(table);
    return t => attached.includes(t) || t.isReachingItsConsole;
  }

  private static isAwaited(table: ProcessTable, host: ProcessTableEntry): boolean {
    return table.holds(host) && table.entries.some(t => t.isReachingItsConsole && t.started >= host.started &&
      !table.entries.some(u => u.processId === t.parentId && u.started <= t.started));
  }
}
