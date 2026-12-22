/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Worker } from "node:worker_threads";

import { WorkerWatchFixture } from "./worker-watch.fixture.js";

export class WorkerAnswersFixture implements Disposable {
  private readonly watch: WorkerWatchFixture = new WorkerWatchFixture(t => this.follow(t));
  private readonly held: (() => void)[] = [];

  public readonly seen: unknown[] = [];
  public isHolding: boolean = false;

  public get heldCount(): number {
    return this.held.length;
  }

  public release(): void {
    this.held.shift()?.();
  }

  public [Symbol.dispose](): void {
    this.watch[Symbol.dispose]();
  }

  private follow(worker: Worker): void {
    const emit = worker.emit.bind(worker);
    worker.emit = (event: string | symbol, ...values: unknown[]): boolean => {
      if (event !== "message")
        return Reflect.apply(emit, worker, [event, ...values]);
      this.seen.push(values[0]);
      if (!this.isHolding)
        return Reflect.apply(emit, worker, [event, ...values]);
      this.held.push(() => void Reflect.apply(emit, worker, [event, ...values]));
      return true;
    };
  }
}
