/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { PendingRow } from "./pending-row.js";

export class SavedRows<TRow> {
  private readonly saved: Map<string, TRow>;
  private readonly pending: Map<string, PendingRow<TRow>> = new Map();

  public constructor(saved: Iterable<readonly [string, TRow]>) {
    this.saved = new Map(saved);
  }

  public find(key: string): TRow | undefined {
    const pending = this.pending.get(key);
    return Object.isUndefined(pending) ? this.saved.get(key) : pending.row;
  }

  public isPending(key: string): boolean {
    return this.pending.has(key);
  }

  public list(): readonly TRow[] {
    return [...new Map([...this.saved, ...[...this.pending].map(([key, pending]) => [key, pending.row] as const)]).values()];
  }

  public set(key: string, row: TRow): PendingRow<TRow> {
    const pending = new PendingRow(row);
    this.pending.set(key, pending);
    return pending;
  }

  public settle(key: string, pending: PendingRow<TRow>, isSaved: boolean): boolean {
    const isLatest = this.pending.get(key) === pending;
    if (isSaved)
      this.saved.set(key, pending.row);
    if (isLatest)
      this.pending.delete(key);
    return isLatest && !isSaved;
  }
}
