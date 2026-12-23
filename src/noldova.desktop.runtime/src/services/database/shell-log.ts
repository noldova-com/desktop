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
  private sending: PromiseWithResolvers<void> | null = null;
  private writes: number = 0;
  private isFlushOwed: boolean = false;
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
    this.sendNext();
  }

  public async endAsync(): Promise<void> {
    this.isKept = false;
    this.writes = 0;
    clearTimeout(this.pause);
    while (!Object.isNull(this.sending))
      await this.sending.promise;
    const worker = this.worker;
    this.worker = null;
    worker?.ref();
    worker?.postMessage(null);
    await this.ended;
  }

  private copyLater(): void {
    clearTimeout(this.pause);
    this.pause = setTimeout(() => {
      this.writes = Resources.shellLogWriteLimit;
      this.sendNext();
    }, this.pauseMilliseconds).unref();
  }

  private sendNext(): void {
    if (!Object.isNull(this.sending))
      return;
    if (this.writes >= Resources.shellLogWriteLimit) {
      clearTimeout(this.pause);
      this.writes = 0;
      this.send(ShellLogStep.Copy);
    }
    else if (this.isFlushOwed) {
      this.isFlushOwed = false;
      this.send(ShellLogStep.Flush);
    }
  }

  private send(step: ShellLogStep): void {
    this.sending = Promise.withResolvers<void>();
    try {
      const worker = this.worker ?? this.open();
      worker.ref();
      worker.postMessage(step);
    }
    catch (error) {
      this.giveUp(String(error));
    }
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
    const sent = this.sending;
    this.sending = null;
    worker.unref();
    if (!isCovered && this.isKept)
      this.copyLater();
    this.sendNext();
    sent?.resolve();
  }

  private fail(worker: Worker, reason: string): void {
    if (this.worker === worker)
      this.giveUp(reason);
  }

  private giveUp(reason: string): void {
    const worker = this.worker;
    const sent = this.sending;
    this.worker = null;
    this.sending = null;
    this.isKept = false;
    clearTimeout(this.pause);
    void worker?.terminate();
    this.diagnostics.write(Resources.formatShellLogEnded(this.file, reason));
    this.connection.exec(Resources.emptyLogAtTimesStatement);
    sent?.resolve();
  }
}
