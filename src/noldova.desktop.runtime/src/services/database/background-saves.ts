/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BackgroundSaveStep } from "../../enums/background-save-step.js";
import { EraseOutcome } from "../../enums/erase-outcome.js";
import { SaveNotFlushedException } from "../../exceptions/save-not-flushed.exception.js";
import type { IBackgroundSaves } from "../../interfaces/i-background-saves.js";
import { Resources } from "../../resources.js";
import { DatabaseFlush } from "./database-flush.js";
import { DatabaseIo } from "./database-io.js";
import { DatabaseRewrite } from "./database-rewrite.js";

export class BackgroundSaves implements IBackgroundSaves {
  private readonly connection: DatabaseSync;
  private readonly file: string;
  private readonly prepare: () => void;
  private readonly describe: (error: unknown) => unknown;
  private readonly diagnostics: Writable;
  private readonly busyTimeout: number;
  private readonly state: Int32Array = new Int32Array(new SharedArrayBuffer(2 * Int32Array.BYTES_PER_ELEMENT));
  private readonly waiting: PromiseWithResolvers<void>[] = [];
  private readonly covered: PromiseWithResolvers<void>[] = [];
  private worker: Worker | null = null;
  private step: BackgroundSaveStep | null = null;
  private gate: PromiseWithResolvers<void> | null = null;
  private nextErase: PromiseWithResolvers<EraseOutcome> | null = null;
  private rewrite: DatabaseRewrite | null = null;
  private synchronous: string = Resources.openSynchronousStatement;
  private isStarted: boolean = false;
  private isFlushOwed: boolean = false;

  public constructor(connection: DatabaseSync, file: string, prepare: () => void, describe: (error: unknown) => unknown,
    diagnostics: Writable = process.stderr, busyTimeout: number = Resources.backgroundSaveBusyTimeout) {
    this.connection = connection;
    this.file = file;
    this.prepare = prepare;
    this.describe = describe;
    this.diagnostics = diagnostics;
    this.busyTimeout = busyTimeout;
  }

  public get synchronousStatement(): string {
    return this.synchronous;
  }

  public start(): void {
    if (this.isStarted)
      return;
    this.run(() => {
      this.prepare();
      try {
        this.apply(Resources.unflushedSynchronousStatement, Resources.keepLogStatement);
        this.worker = this.open();
      }
      catch (error) {
        this.apply(Resources.openSynchronousStatement, Resources.emptyLogAtTimesStatement);
        throw error;
      }
    });
    this.isStarted = true;
  }

  public async readyAsync(): Promise<void> {
    while (!Object.isNull(this.gate))
      await this.gate.promise;
  }

  public savedAsync(): Promise<void> {
    const saved = this.waitAsync();
    saved.catch(() => undefined);
    return saved;
  }

  public eraseDeletedAsync(): Promise<EraseOutcome> {
    if (Object.isNull(this.worker)) {
      if (!this.connection.isOpen)
        return Promise.resolve(EraseOutcome.Stopped);
      this.diagnostics.write(Resources.formatNotErased(this.file, Resources.noBackgroundSaves));
      return Promise.resolve(EraseOutcome.Failed);
    }
    this.nextErase ??= Promise.withResolvers<EraseOutcome>();
    const { promise } = this.nextErase;
    if (Object.isNull(this.step))
      this.goOn(this.worker);
    return promise;
  }

  public stop(): void {
    const worker = this.worker;
    if (!Object.isNull(worker)) {
      this.worker = null;
      this.endErasing(EraseOutcome.Stopped);
      this.isFlushOwed = true;
      Atomics.store(this.state, Resources.flushStopIndex, 1);
      worker.postMessage(null);
      Atomics.compareExchange(this.state, Resources.flushStateIndex, Resources.flushWaiting, Resources.flushStopped);
      Atomics.wait(this.state, Resources.flushStateIndex, Resources.flushRunning);
    }
    this.openGate();
    try {
      this.flushOwed();
      for (const save of this.takeAll())
        save.resolve();
    }
    catch (error) {
      this.diagnostics.write(Resources.formatSavesNotFlushedAtClose(this.file, String(error)));
      this.refuse(error);
    }
  }

  private async waitAsync(): Promise<void> {
    if (this.connection.isOpen && this.connection.isTransaction)
      throw new SaveNotFlushedException(this.file, Resources.saveNotCommitted);
    if (Object.isNull(this.worker)) {
      this.flushOwed();
      return;
    }
    const save = Promise.withResolvers<void>();
    this.waiting.push(save);
    if (Object.isNull(this.step))
      this.take(this.worker, BackgroundSaveStep.Save);
    await save.promise;
  }

  private open(): Worker {
    const location = pathToFileURL(this.file);
    location.searchParams.set(Resources.openModeParameter, Resources.existingFileMode);
    const worker = new Worker(Resources.backgroundSavesScript, {
      eval: true,
      workerData: {
        location: location.href,
        log: `${this.file}${Resources.writeAheadLogSuffix}`,
        logLimit: Resources.backgroundLogLimitBytes,
        timeout: this.busyTimeout,
        settings: [Resources.openSynchronousStatement, Resources.fullLogFlushStatement, Resources.fullFlushStatement, Resources.keepLogStatement],
        begin: Resources.beginMigrationStatement,
        commit: Resources.commitStatement,
        version: Resources.readUserVersionStatement,
        move: Resources.flushWithoutWaitingStatement,
        restart: Resources.truncateLogStatement,
        busy: Resources.checkpointBusy,
        busyCode: Resources.busyErrorCode,
        codeModulus: Resources.sqlitePrimaryCodeModulus,
        restartStep: BackgroundSaveStep.Restart,
        beginStep: BackgroundSaveStep.Begin,
        state: this.state,
        stateIndex: Resources.flushStateIndex,
        stopIndex: Resources.flushStopIndex,
        waiting: Resources.flushWaiting,
        running: Resources.flushRunning,
        ended: Resources.flushEnded
      }
    });
    worker.on(Resources.messageEvent, (answer: unknown) => this.finish(worker, answer === true));
    worker.on(Resources.errorEvent, (error: unknown) => this.fail(worker, String(error), error));
    worker.on(Resources.exitEvent, (code: number) => this.fail(worker, Resources.formatThreadExit(code)));
    worker.unref();
    return worker;
  }

  private take(worker: Worker, step: BackgroundSaveStep): void {
    this.covered.push(...this.waiting.splice(0));
    if (step === BackgroundSaveStep.Restart)
      this.gate ??= Promise.withResolvers<void>();
    worker.ref();
    this.send(worker, step);
  }

  private send(worker: Worker, step: BackgroundSaveStep): void {
    this.step = step;
    worker.postMessage(step);
  }

  private finish(worker: Worker, answer: boolean): void {
    if (worker !== this.worker)
      return;
    const step = this.step;
    if (step === BackgroundSaveStep.Restart && !answer)
      this.waiting.unshift(...this.covered.splice(0));
    for (const save of this.covered.splice(0))
      save.resolve();
    if (step === BackgroundSaveStep.Begin ? !answer : step === BackgroundSaveStep.Restart && answer) {
      this.send(worker, BackgroundSaveStep.Begin);
      return;
    }
    if (step === BackgroundSaveStep.Save && answer && Object.isNull(this.nextErase))
      this.take(worker, BackgroundSaveStep.Restart);
    else
      this.goOn(worker);
  }

  private goOn(worker: Worker): void {
    if (Object.isNull(this.nextErase))
      this.openGate();
    else
      this.gate ??= Promise.withResolvers<void>();
    if (this.waiting.length > 0)
      this.take(worker, BackgroundSaveStep.Save);
    else if (!Object.isNull(this.nextErase))
      void this.eraseAsync(worker, this.nextErase);
    else {
      this.step = null;
      worker.unref();
    }
  }

  private async eraseAsync(worker: Worker, erase: PromiseWithResolvers<EraseOutcome>): Promise<void> {
    this.nextErase = null;
    this.step = BackgroundSaveStep.Erase;
    this.rewrite = new DatabaseRewrite(this.connection, this.file, this.describe, this.diagnostics, this.busyTimeout);
    const outcome = await this.rewrite.runAsync();
    erase.resolve(outcome);
    if (worker !== this.worker)
      return;
    this.rewrite = null;
    if (outcome === EraseOutcome.Erased)
      this.send(worker, BackgroundSaveStep.Begin);
    else
      this.take(worker, BackgroundSaveStep.Save);
  }

  private endErasing(outcome: EraseOutcome): void {
    this.rewrite?.stop();
    this.rewrite = null;
    this.nextErase?.resolve(outcome);
    this.nextErase = null;
  }

  private fail(worker: Worker, reason: string, error?: unknown): void {
    if (worker !== this.worker)
      return;
    this.worker = null;
    this.isFlushOwed = true;
    this.endErasing(EraseOutcome.Failed);
    this.diagnostics.write(Resources.formatBackgroundSavesEnded(this.file, reason));
    this.openGate();
    this.refuse(new SaveNotFlushedException(this.file, reason, new ExceptionOptions(this.describe(error))));
    if (!this.connection.isTransaction)
      this.apply(Resources.openSynchronousStatement, Resources.emptyLogAtTimesStatement);
  }

  private flushOwed(): void {
    if (!this.isFlushOwed)
      return;
    this.run(() => {
      this.apply(Resources.openSynchronousStatement, Resources.emptyLogAtTimesStatement);
      new DatabaseFlush(0).run(this.connection, this.file, Resources.truncateLogStatement);
    });
    this.isFlushOwed = false;
  }

  private run(action: () => void): void {
    try {
      DatabaseIo.run(this.file, action);
    }
    catch (error) {
      throw this.describe(error);
    }
  }

  private apply(synchronous: string, checkpoints: string): void {
    this.connection.exec(synchronous);
    this.connection.exec(checkpoints);
    this.synchronous = synchronous;
  }

  private refuse(error: unknown): void {
    for (const save of this.takeAll())
      save.reject(error);
  }

  private takeAll(): readonly PromiseWithResolvers<void>[] {
    return [...this.covered.splice(0), ...this.waiting.splice(0)];
  }

  private openGate(): void {
    this.gate?.resolve();
    this.gate = null;
  }
}
