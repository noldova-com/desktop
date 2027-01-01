/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

@Injectable({ providedIn: "root" })
export class ShortcutRecordingService {
  private readonly writes: Set<Promise<void>> = new Set();

  public finish: (() => void) | null = null;

  public track(write: Promise<void>): void {
    this.writes.add(write);
    const done = (): boolean => this.writes.delete(write);
    write.then(done, done);
  }

  public async saveAsync(): Promise<void> {
    this.finish?.();
    await Promise.allSettled(this.writes);
  }
}
