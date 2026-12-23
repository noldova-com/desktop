/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

export class RunningIntervalsFixture implements Disposable {
  private readonly running: Set<NodeJS.Timeout> = new Set();
  private readonly restore: () => void;

  public constructor(interval: number) {
    const start = globalThis.setInterval;
    const end = globalThis.clearInterval;
    const starting = mock.method(globalThis, "setInterval", (run: () => void, wait: number): NodeJS.Timeout => {
      const timer = start(run, wait);
      if (wait === interval)
        this.running.add(timer);
      return timer;
    });
    const ending = mock.method(globalThis, "clearInterval", (timer: NodeJS.Timeout | undefined): void => {
      end(timer);
      if (timer !== undefined)
        this.running.delete(timer);
    });
    this.restore = () => {
      starting.mock.restore();
      ending.mock.restore();
      for (const timer of this.running)
        end(timer);
    };
  }

  public get count(): number {
    return this.running.size;
  }

  public [Symbol.dispose](): void {
    this.restore();
  }
}
