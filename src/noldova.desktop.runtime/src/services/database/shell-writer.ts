/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Worker } from "node:worker_threads";

import "@noldova/context.core";

import type { ShellChange } from "../../models/shell-change.js";
import { ShellSave } from "../../models/shell-save.js";
import { Resources } from "../../resources.js";

export class ShellWriter {
  private readonly file: string;
  private readonly onWritten: (isLasting: boolean) => void;
  private readonly waiting: ShellSave[] = [];
  private current: ShellSave | null = null;
  private worker: Worker | null = null;
  private ended: Promise<void> = Promise.resolve();
  private refusal: string | null = null;
  private isFinishing: boolean = false;

  public constructor(file: string, onWritten: (isLasting: boolean) => void) {
    this.file = file;
    this.onWritten = onWritten;
  }

  public start(): void {
    try {
      this.open();
    }
    catch {
      return;
    }
  }

  public saveAsync(changes: readonly ShellChange[], isLasting: boolean): Promise<string | null> {
    if (!Object.isNull(this.refusal))
      return Promise.resolve(this.refusal);
    const save = new ShellSave(changes, isLasting);
    const position = isLasting ? this.waiting.findIndex(t => !t.isLasting) : -1;
    this.waiting.splice(position < 0 ? this.waiting.length : position, 0, save);
    this.sendNext();
    return save.answer.promise;
  }

  public async settledAsync(): Promise<void> {
    while (!Object.isNull(this.current))
      await this.current.answer.promise;
  }

  public finishAsync(): Promise<void> {
    this.isFinishing = true;
    return this.settledAsync();
  }

  public async endAsync(): Promise<void> {
    await this.finishAsync();
    this.refusal = Resources.shellWriterEnded;
    const worker = this.worker;
    this.worker = null;
    worker?.ref();
    worker?.postMessage(null);
    await this.ended;
  }

  private sendNext(): void {
    if (!Object.isNull(this.current))
      return;
    const next = this.waiting.shift();
    if (Object.isUndefined(next)) {
      this.worker?.unref();
      return;
    }
    this.current = next;
    try {
      const worker = this.open();
      worker.ref();
      worker.postMessage(next.changes);
    }
    catch (error) {
      this.finish(String(error));
    }
  }

  private open(): Worker {
    if (!Object.isNull(this.worker))
      return this.worker;
    const worker = new Worker(Resources.shellWriterScript, {
      eval: true,
      workerData: {
        file: this.file,
        timeout: Resources.databaseBusyTimeout,
        settings: [Resources.unflushedSynchronousStatement, Resources.keepLogStatement, Resources.fullFlushStatement],
        begin: Resources.beginMigrationStatement,
        commit: Resources.commitStatement
      }
    });
    const ended = Promise.withResolvers<void>();
    worker.on(Resources.messageEvent, (failure: string | null) => this.finish(failure));
    worker.once(Resources.errorEvent, (error: Error) => this.fail(worker, error.message));
    worker.once(Resources.exitEvent, () => {
      this.fail(worker, Resources.shellWriterEnded);
      ended.resolve();
    });
    worker.unref();
    this.worker = worker;
    this.ended = ended.promise;
    return worker;
  }

  private fail(worker: Worker, reason: string): void {
    if (this.worker !== worker)
      return;
    this.worker = null;
    this.finish(reason);
  }

  private finish(failure: string | null): void {
    const save = this.current;
    if (Object.isNull(save))
      return;
    this.current = null;
    if (Object.isNull(failure))
      this.onWritten(save.isLasting);
    else if (this.isFinishing && save.isLasting)
      this.refuse(failure);
    this.sendNext();
    save.answer.resolve(failure);
  }

  private refuse(failure: string): void {
    this.refusal = failure;
    for (const save of this.waiting.splice(0))
      save.answer.resolve(failure);
  }
}
