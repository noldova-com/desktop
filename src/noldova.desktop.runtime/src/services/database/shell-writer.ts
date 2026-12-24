/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Worker } from "node:worker_threads";

import "@noldova/context.core";

import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import type { ShellChange } from "../../models/shell-change.js";
import { ShellSave } from "../../models/shell-save.js";
import { ShellWrite } from "../../models/shell-write.js";
import { Resources } from "../../resources.js";

export class ShellWriter {
  private readonly file: string;
  private readonly onWritten: (isLasting: boolean) => void;
  private readonly pauseMilliseconds: number;
  private readonly urgent: ShellSave[] = [];
  private readonly records: ShellSave[] = [];
  private readonly others: ShellSave[] = [];
  private current: ShellSave | null = null;
  private worker: Worker | null = null;
  private ended: Promise<void> = Promise.resolve();
  private refusal: string | null = null;
  private isFinishing: boolean = false;
  private isRewriteOwed: boolean = false;
  private retry: NodeJS.Timeout | undefined;

  public constructor(file: string, onWritten: (isLasting: boolean) => void, pauseMilliseconds: number = Resources.shellRetryPause) {
    this.file = file;
    this.onWritten = onWritten;
    this.pauseMilliseconds = pauseMilliseconds;
  }

  public start(): void {
    try {
      this.open();
    }
    catch {
      return;
    }
  }

  public saveAsync(changes: readonly ShellChange[], kind: ShellSaveKind): Promise<string | null> {
    if (!Object.isNull(this.refusal))
      return Promise.resolve(this.refusal);
    const save = new ShellSave(changes, kind);
    this.queueOf(kind).push(save);
    this.sendNext();
    return save.answer.promise;
  }

  public async settledAsync(): Promise<void> {
    while (!Object.isNull(this.current))
      await this.current.answer.promise;
  }

  public finishAsync(): Promise<void> {
    this.isFinishing = true;
    clearTimeout(this.retry);
    if (this.isRewriteOwed)
      void this.saveAsync([], ShellSaveKind.Urgent);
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

  private queueOf(kind: ShellSaveKind): ShellSave[] {
    switch (kind) {
      case ShellSaveKind.Urgent:
        return this.urgent;
      case ShellSaveKind.Record:
        return this.records;
      default:
        return this.others;
    }
  }

  private takeNext(): ShellSave | undefined {
    const queues = this.isFinishing ? [this.urgent, this.others, this.records] : [this.urgent, this.records, this.others];
    return queues.find(t => t.length > 0)?.shift();
  }

  private sendNext(): void {
    if (!Object.isNull(this.current))
      return;
    const next = this.takeNext();
    if (Object.isUndefined(next)) {
      this.worker?.unref();
      return;
    }
    this.current = next;
    try {
      const worker = this.open();
      worker.ref();
      worker.postMessage(new ShellWrite(next.changes, next.isFlushed ? Resources.openSynchronousStatement : Resources.unflushedSynchronousStatement, this.isRewriteOwed));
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
        settings: [Resources.keepLogStatement, Resources.fullFlushStatement, Resources.fullLogFlushStatement],
        version: Resources.readUserVersionStatement,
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
    if (Object.isNull(failure)) {
      if (save.isFlushed) {
        this.isRewriteOwed = false;
        clearTimeout(this.retry);
      }
      this.onWritten(save.kind === ShellSaveKind.State);
    }
    else {
      if (save.isFlushed)
        this.oweRewrite();
      if (this.isFinishing && save.kind !== ShellSaveKind.Record) {
        if (!save.isTriedAgain) {
          this.tryAgain(save);
          return;
        }
        this.refuse(failure, save.kind === ShellSaveKind.Urgent);
      }
    }
    this.sendNext();
    save.answer.resolve(failure);
  }

  private tryAgain(save: ShellSave): void {
    save.isTriedAgain = true;
    this.queueOf(save.kind).unshift(save);
    this.sendNext();
  }

  private oweRewrite(): void {
    this.isRewriteOwed = true;
    clearTimeout(this.retry);
    if (!this.isFinishing)
      this.retry = setTimeout(() => void this.saveAsync([], ShellSaveKind.Urgent), this.pauseMilliseconds).unref();
  }

  private refuse(failure: string, isUrgent: boolean): void {
    this.refusal = failure;
    for (const save of [...isUrgent ? this.urgent.splice(0) : [], ...this.others.splice(0), ...this.records.splice(0)])
      save.answer.resolve(failure);
  }
}
