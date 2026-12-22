/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";

import { BackgroundSaveStep } from "../../enums/background-save-step.js";
import { Resources } from "../../resources.js";

export class BackgroundSaves {
  private readonly file: string;
  private readonly fallBackAsync: () => Promise<void>;
  private readonly diagnostics: Writable;
  private readonly ended: Int32Array = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  private readonly waiting: PromiseWithResolvers<void>[] = [];
  private readonly covered: PromiseWithResolvers<void>[] = [];
  private worker: Worker | null;
  private step: BackgroundSaveStep | null = null;
  private gate: PromiseWithResolvers<void> | null = null;
  private isOver: boolean = false;

  public constructor(file: string, fallBackAsync: () => Promise<void>, diagnostics: Writable, logLimit: number = Resources.backgroundLogLimitBytes,
    busyTimeout: number = Resources.backgroundSaveBusyTimeout) {
    this.file = file;
    this.fallBackAsync = fallBackAsync;
    this.diagnostics = diagnostics;
    this.worker = this.open(logLimit, busyTimeout);
  }

  public async readyAsync(): Promise<void> {
    while (!Object.isNull(this.gate))
      await this.gate.promise;
  }

  public async savedAsync(): Promise<void> {
    if (this.isOver)
      return;
    const save = Promise.withResolvers<void>();
    this.waiting.push(save);
    if (Object.isNull(this.step) && !Object.isNull(this.worker))
      this.take(this.worker, BackgroundSaveStep.Save);
    await save.promise;
  }

  public stop(flush: () => void, limit: number = Resources.flushStopLimit): void {
    if (!Object.isNull(this.worker)) {
      this.worker.postMessage(null);
      this.worker = null;
      Atomics.wait(this.ended, 0, 0, limit);
    }
    if (this.isOver)
      return;
    try {
      flush();
      this.settle();
    }
    catch (error) {
      this.refuse(error);
    }
  }

  private open(logLimit: number, busyTimeout: number): Worker {
    const location = pathToFileURL(this.file);
    location.searchParams.set(Resources.openModeParameter, Resources.existingFileMode);
    const worker = new Worker(Resources.backgroundSavesScript, {
      eval: true,
      workerData: {
        location: location.href,
        log: `${this.file}${Resources.writeAheadLogSuffix}`,
        logLimit,
        timeout: busyTimeout,
        settings: [Resources.openSynchronousStatement, Resources.fullLogFlushStatement, Resources.fullFlushStatement, Resources.keepLogStatement],
        readVersion: Resources.readUserVersionStatement,
        copy: Resources.flushWithoutWaitingStatement,
        restart: Resources.truncateLogStatement,
        busy: Resources.checkpointBusy,
        steps: { save: BackgroundSaveStep.Save, copy: BackgroundSaveStep.Copy, restart: BackgroundSaveStep.Restart },
        ended: this.ended
      }
    });
    worker.on(Resources.messageEvent, (answer: unknown) => this.finish(worker, answer === true));
    worker.on(Resources.errorEvent, (error: unknown) => void this.failAsync(worker, error));
    worker.on(Resources.exitEvent, (code: number) => void this.failAsync(worker, Resources.formatThreadExit(code)));
    worker.unref();
    return worker;
  }

  private take(worker: Worker, step: BackgroundSaveStep): void {
    this.step = step;
    if (step !== BackgroundSaveStep.Copy)
      this.covered.push(...this.waiting.splice(0));
    if (step === BackgroundSaveStep.Restart)
      this.gate = Promise.withResolvers<void>();
    worker.ref();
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
    this.openGate();
    if (step === BackgroundSaveStep.Save && answer)
      this.take(worker, BackgroundSaveStep.Copy);
    else if (step === BackgroundSaveStep.Copy && answer)
      this.take(worker, BackgroundSaveStep.Restart);
    else if (this.waiting.length > 0)
      this.take(worker, BackgroundSaveStep.Save);
    else {
      this.step = null;
      worker.unref();
    }
  }

  private async failAsync(worker: Worker, error: unknown): Promise<void> {
    if (worker !== this.worker)
      return;
    this.worker = null;
    this.gate ??= Promise.withResolvers<void>();
    this.diagnostics.write(Resources.formatBackgroundSavesEnded(this.file, String(error)));
    try {
      await this.fallBackAsync();
      this.settle();
    }
    catch (failure) {
      this.refuse(failure);
    }
  }

  private settle(): void {
    for (const save of this.end())
      save.resolve();
  }

  private refuse(error: unknown): void {
    for (const save of this.end())
      save.reject(error);
  }

  private end(): readonly PromiseWithResolvers<void>[] {
    this.isOver = true;
    this.openGate();
    return [...this.covered.splice(0), ...this.waiting.splice(0)];
  }

  private openGate(): void {
    this.gate?.resolve();
    this.gate = null;
  }
}
