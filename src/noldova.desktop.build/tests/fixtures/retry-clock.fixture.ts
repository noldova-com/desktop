/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IRetryClock } from "../../src/interfaces/i-retry-clock.js";

export class RetryClockFixture implements IRetryClock {
  private time: number = 0;

  public readonly pauses: number[] = [];

  public readonly now = (): number => this.time;

  public readonly pauseAsync = (milliseconds: number): Promise<void> => {
    this.pauses.push(milliseconds);
    this.time += milliseconds;
    return Promise.resolve();
  };

  public advance(milliseconds: number): void {
    this.time += milliseconds;
  }
}
