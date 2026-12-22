/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Worker } from "node:worker_threads";

export class WorkerWatchFixture implements Disposable {
  private readonly watch: (worker: Worker) => void;

  public constructor(onWorker: (worker: Worker) => void) {
    this.watch = onWorker;
    process.once("worker", this.watch);
  }

  public [Symbol.dispose](): void {
    process.off("worker", this.watch);
  }
}
