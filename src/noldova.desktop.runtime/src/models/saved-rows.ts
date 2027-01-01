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
  private readonly unsettled: Map<PendingRow<TRow>, string> = new Map();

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

  public candidates(key: string): readonly (TRow | undefined)[] {
    return [this.saved.get(key), ...[...this.unsettled].filter(([, name]) => name === key).map(([pending]) => pending.row)];
  }

  public list(): readonly TRow[] {
    return [...new Map([...this.saved, ...[...this.pending].map(([key, pending]) => [key, pending.row] as const)]).values()];
  }

  public set(key: string, row: TRow): PendingRow<TRow> {
    const pending = new PendingRow(row);
    this.pending.set(key, pending);
    this.unsettled.set(pending, key);
    return pending;
  }

  public settle(key: string, pending: PendingRow<TRow>, isSaved: boolean): boolean {
    const isLatest = this.pending.get(key) === pending;
    this.unsettled.delete(pending);
    if (isSaved)
      this.saved.set(key, pending.row);
    if (isLatest)
      this.pending.delete(key);
    return isLatest && !isSaved;
  }
}
