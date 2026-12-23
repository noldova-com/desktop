/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

@Injectable({ providedIn: "root" })
export class PendingSettingsService {
  private readonly pending: Set<Promise<void>> = new Set();

  public trackAsync(change: Promise<void>): Promise<void> {
    const tracked: Promise<void> = change.finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
    return tracked;
  }

  public async settledAsync(): Promise<void> {
    while (this.pending.size > 0)
      await Promise.allSettled(this.pending);
  }
}
