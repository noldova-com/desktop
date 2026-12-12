/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ProcessClock } from "@noldova/desktop.runtime";

export class SpawnClockFixture extends ProcessClock {
  private readonly inner: ProcessClock;
  private readonly onSpawned: () => void;
  private reads: number = 0;

  public constructor(inner: ProcessClock, onSpawned: () => void) {
    super(inner.boot, false);

    this.inner = inner;
    this.onSpawned = onSpawned;
  }

  public override now(): number {
    this.reads += 1;
    if (this.reads === 2)
      this.onSpawned();
    return this.inner.now();
  }

  public override offset(): number {
    return this.inner.offset();
  }

  public override hasStepped(offset: number): boolean {
    return this.inner.hasStepped(offset);
  }

  public override isSameBoot(boot: string): boolean {
    return this.inner.isSameBoot(boot);
  }
}
