/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { ProcessTable } from "./process-table.js";
import type { ProcessTableEntry } from "./process-table-entry.js";

export class TerminalPrograms {
  private readonly host: ProcessTableEntry | null;

  public constructor(host: ProcessTableEntry | null) {
    this.host = host;
  }

  public hasConsole(table: ProcessTable): boolean {
    return !Object.isNull(this.host) && table.holds(this.host);
  }

  public findAttached(table: ProcessTable): readonly ProcessTableEntry[] {
    return Object.isNull(this.host) ? [] : table.findAttached(this.host);
  }

  public createFilter(table: ProcessTable): (entry: ProcessTableEntry) => boolean {
    const attached = this.findAttached(table);
    return t => attached.includes(t) || t.isReachingItsConsole;
  }
}
