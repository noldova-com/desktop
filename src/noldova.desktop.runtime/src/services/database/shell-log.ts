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

import { ShellLogStep } from "../../enums/shell-log-step.js";
import { Resources } from "../../resources.js";

export class ShellLog {
  private readonly connection: DatabaseSync;
  private readonly file: string;
  private readonly diagnostics: Writable;
  private readonly pauseMilliseconds: number;
  private worker: Worker | null = null;
  private ended: Promise<void> = Promise.resolve();
  private step: ShellLogStep | null = null;
  private writes: number = 0;
  private isFlushOwed: boolean = false;
  private isBehind: boolean = false;
  private isKept: boolean = false;
  private pause: NodeJS.Timeout | undefined;

  public constructor(connection: DatabaseSync, file: string, diagnostics: Writable, pauseMilliseconds: number = Resources.shellLogPause) {
    this.connection = connection;
    this.file = file;
    this.diagnostics = diagnostics;
    this.pauseMilliseconds = pauseMilliseconds;
  }

  public start(): void {
    this.connection.exec(Resources.fullFlushStatement);
    this.connection.exec(Resources.keepLogStatement);
    this.isKept = true;
  }

  public note(isLasting: boolean): void {
    if (!this.isKept)
      return;
    this.writes++;
    this.isFlushOwed ||= isLasting;
    if (this.isBehind)
      this.copySoon();
    this.sendNext();
  }

  public async endAsync(): Promise<void> {
    this.isKept = false;
    clearTimeout(this.pause);
    const worker = this.worker;
    this.worker = null;
    worker?.ref();
    if (this.isFlushOwed)
      worker?.postMessage(ShellLogStep.Flush);
    worker?.postMessage(null);
    await this.ended;
  }

  private copySoon(): void {
    clearTimeout(this.pause);
    this.pause = setTimeout(() => {
      this.writes = Resources.shellLogWriteLimit;
      this.sendNext();
    }, this.pauseMilliseconds).unref();
  }

  private sendNext(): void {
    if (!Object.isNull(this.step))
      return;
    if (this.writes >= Resources.shellLogWriteLimit) {
      clearTimeout(this.pause);
      this.writes = 0;
      this.isBehind = false;
      this.send(ShellLogStep.Copy);
    }
    else if (this.isFlushOwed) {
      this.isFlushOwed = false;
      this.send(ShellLogStep.Flush);
    }
  }

  private send(step: ShellLogStep): void {
    this.step = step;
    const worker = this.worker ?? this.open();
    worker.ref();
    worker.postMessage(step);
  }

  private open(): Worker {
    const location = pathToFileURL(this.file);
    location.searchParams.set(Resources.openModeParameter, Resources.existingFileMode);
    const worker = new Worker(Resources.shellLogScript, {
      eval: true,
      workerData: {
        location: location.href,
        log: `${this.file}${Resources.writeAheadLogSuffix}`,
        settings: [Resources.openSynchronousStatement, Resources.fullFlushStatement, Resources.keepLogStatement],
        version: Resources.readUserVersionStatement,
        copy: Resources.flushWithoutWaitingStatement,
        flushStep: ShellLogStep.Flush
      }
    });
    const ended = Promise.withResolvers<void>();
    worker.on(Resources.messageEvent, (isCovered: boolean) => this.finish(worker, isCovered));
    worker.once(Resources.errorEvent, (error: Error) => this.fail(worker, error.message));
    worker.once(Resources.exitEvent, (code: number) => {
      this.fail(worker, Resources.formatThreadExit(code));
      ended.resolve();
    });
    this.worker = worker;
    this.ended = ended.promise;
    return worker;
  }

  private finish(worker: Worker, isCovered: boolean): void {
    if (this.worker !== worker)
      return;
    this.step = null;
    worker.unref();
    if (!isCovered) {
      this.isBehind = true;
      if (this.writes > 0)
        this.copySoon();
    }
    this.sendNext();
  }

  private fail(worker: Worker, reason: string): void {
    if (this.worker !== worker)
      return;
    this.worker = null;
    this.isKept = false;
    clearTimeout(this.pause);
    this.diagnostics.write(Resources.formatShellLogEnded(this.file, reason));
    this.connection.exec(Resources.emptyLogAtTimesStatement);
  }
}
