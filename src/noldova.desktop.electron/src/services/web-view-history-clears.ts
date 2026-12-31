/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewHistoryClears {
  private readonly holds: Set<Promise<unknown>> = new Set();
  private changes: number = 0;
  private running: number = 0;

  public get mark(): number {
    return this.changes;
  }

  public isUnchangedSince(mark: number): boolean {
    return this.running === 0 && this.changes === mark;
  }

  public async clearAsync<T>(clear: () => Promise<T>): Promise<T> {
    while (this.holds.size > 0)
      await Promise.allSettled(this.holds);
    this.changes += 1;
    this.running += 1;
    try {
      return await clear();
    }
    finally {
      this.changes += 1;
      this.running -= 1;
    }
  }

  public async holdAsync<T>(act: () => Promise<T>): Promise<T> {
    const held = act();
    this.holds.add(held);
    try {
      return await held;
    }
    finally {
      this.holds.delete(held);
    }
  }
}
