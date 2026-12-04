/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLInputValue } from "node:sqlite";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class WindowStateWriter implements AsyncDisposable {
  private readonly file: string;
  private readonly pending: Set<Promise<string | null>> = new Set();
  private worker: Worker | null = null;
  private queue: PromiseWithResolvers<string | null>[] = [];
  private ended: Promise<void> = Promise.resolve();

  public constructor(file: string) {
    this.file = file;
  }

  public runAsync(statement: string, values: readonly SQLInputValue[]): Promise<string | null> {
    const worker = this.start();
    const answer = Promise.withResolvers<string | null>();
    this.queue.push(answer);
    this.pending.add(answer.promise);
    void answer.promise.then(() => this.pending.delete(answer.promise));
    worker.postMessage({ statement, values });
    return answer.promise;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await Promise.all(this.pending);
    const worker = this.worker;
    if (Object.isNull(worker))
      return;
    this.worker = null;
    worker.postMessage(null);
    await this.ended;
  }

  private start(): Worker {
    if (!Object.isNull(this.worker))
      return this.worker;
    const worker = new Worker(Resources.windowStateWriterScript, {
      eval: true,
      workerData: { file: this.file, timeout: Resources.databaseBusyTimeout, synchronous: Resources.openSynchronousStatement }
    });
    const queue: PromiseWithResolvers<string | null>[] = [];
    const ended = Promise.withResolvers<void>();
    worker.on(Resources.messageEvent, () => queue.shift()?.resolve(null));
    worker.once(Resources.errorEvent, (error: Error) => this.end(worker, queue, error.message));
    worker.once(Resources.exitEvent, () => {
      this.end(worker, queue, Resources.windowStateWriterEnded);
      ended.resolve();
    });
    this.worker = worker;
    this.queue = queue;
    this.ended = ended.promise;
    return worker;
  }

  private end(worker: Worker, queue: PromiseWithResolvers<string | null>[], reason: string): void {
    if (this.worker === worker)
      this.worker = null;
    for (const answer of queue.splice(0))
      answer.resolve(reason);
  }
}
