/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLInputValue, SQLOutputValue } from "node:sqlite";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { ReadNotFinishedException } from "../../exceptions/read-not-finished.exception.js";
import type { IBackgroundReadAnswer } from "../../interfaces/i-background-read-answer.js";
import { BackgroundRead } from "../../models/background-read.js";
import { Resources } from "../../resources.js";
import { DatabaseIo } from "./database-io.js";

export class BackgroundReads {
  private readonly file: string;
  private readonly prepare: () => void;
  private readonly describe: (error: unknown) => unknown;
  private readonly waiting: BackgroundRead[] = [];
  private readonly turns: (() => void)[] = [];
  private state: Int32Array = BackgroundReads.createState();
  private worker: Worker | null = null;
  private running: BackgroundRead | null = null;
  private isEnded: boolean = false;

  public constructor(file: string, prepare: () => void, describe: (error: unknown) => unknown) {
    this.file = file;
    this.prepare = prepare;
    this.describe = describe;
  }

  public async readAllAsync(statement: string, values: readonly SQLInputValue[] = [], signal: AbortSignal = new AbortController().signal): Promise<Record<string, SQLOutputValue>[]> {
    signal.throwIfAborted();
    if (this.isEnded)
      throw new ReadNotFinishedException(this.file, Resources.databaseClosing);
    this.prepare();
    const read = new BackgroundRead(statement, values, signal, t => this.leaveOut(t));
    this.waiting.push(read);
    if (Object.isNull(this.running))
      this.goOn();
    return await read.rows;
  }

  public async runBetweenReadsAsync<T>(action: () => T): Promise<T> {
    if (Object.isNull(this.running))
      return action();
    const turn = Promise.withResolvers<T>();
    this.turns.push(() => {
      try {
        turn.resolve(action());
      }
      catch (error) {
        turn.reject(error);
      }
    });
    return await turn.promise;
  }

  public async endAsync(): Promise<void> {
    const worker = this.refuseAll();
    if (Object.isNull(worker))
      return;
    await new Promise<void>(resolve => {
      worker.once(Resources.exitEvent, () => resolve());
      worker.ref();
      worker.postMessage(null);
    });
  }

  public stop(): void {
    const worker = this.refuseAll();
    if (Object.isNull(worker))
      return;
    this.worker = null;
    this.running = null;
    queueMicrotask(() => this.runTurns());
    worker.postMessage(null);
    Atomics.compareExchange(this.state, Resources.flushStateIndex, Resources.flushWaiting, Resources.flushStopped);
    Atomics.wait(this.state, Resources.flushStateIndex, Resources.flushRunning);
  }

  private static createState(): Int32Array {
    return new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  }

  private refuseAll(): Worker | null {
    this.isEnded = true;
    const refusal = new ReadNotFinishedException(this.file, Resources.databaseClosing);
    this.running?.refuse(refusal);
    for (const read of this.waiting.splice(0))
      read.refuse(refusal);
    return this.worker;
  }

  private leaveOut(read: BackgroundRead): void {
    const index = this.waiting.indexOf(read);
    if (index >= 0)
      this.waiting.splice(index, 1);
  }

  private goOn(): void {
    this.running = null;
    this.runTurns();
    for (let read = this.waiting.shift(); !Object.isUndefined(read); read = this.waiting.shift())
      try {
        const worker = this.worker ??= this.open();
        const started = read;
        worker.postMessage({ statement: read.statement, values: read.values });
        worker.once(Resources.messageEvent, (answer: IBackgroundReadAnswer) => this.finish(worker, started, answer));
        worker.ref();
        this.running = read;
        return;
      }
      catch (error) {
        read.refuse(error);
      }
    if (!this.isEnded)
      this.worker?.unref();
  }

  private open(): Worker {
    this.state = BackgroundReads.createState();
    const worker = new Worker(Resources.backgroundReadsScript, {
      eval: true,
      workerData: {
        file: this.file,
        timeout: Resources.databaseBusyTimeout,
        details: [Resources.nodeErrorCodeField, Resources.errorCodeField, Resources.errorTextField],
        state: this.state,
        transactionLeft: Resources.readLeftTransaction,
        rollback: Resources.rollbackStatement,
        stateIndex: Resources.flushStateIndex,
        waiting: Resources.flushWaiting,
        running: Resources.flushRunning,
        ended: Resources.flushEnded
      }
    });
    worker.on(Resources.errorEvent, (error: unknown) => this.fail(worker, String(error), error));
    worker.on(Resources.exitEvent, (code: number) => this.fail(worker, Resources.formatThreadExit(code)));
    return worker;
  }

  private finish(worker: Worker, read: BackgroundRead, answer: IBackgroundReadAnswer): void {
    if (Object.isNull(answer.failure))
      read.finish(answer.rows);
    else
      read.refuse(this.describe(DatabaseIo.describe(Object.assign(answer.failure, answer.details), this.file)));
    if (worker === this.worker)
      this.goOn();
  }

  private runTurns(): void {
    for (const turn of this.turns.splice(0))
      turn();
  }

  private fail(worker: Worker, reason: string, error?: unknown): void {
    if (worker !== this.worker)
      return;
    this.worker = null;
    this.running?.refuse(new ReadNotFinishedException(this.file, reason, new ExceptionOptions(error)));
    this.goOn();
  }
}
