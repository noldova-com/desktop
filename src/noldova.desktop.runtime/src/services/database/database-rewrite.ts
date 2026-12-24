/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdirSync, rmSync, statfsSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";

import { EraseOutcome } from "../../enums/erase-outcome.js";
import { Resources } from "../../resources.js";
import { DatabaseIo } from "./database-io.js";

export class DatabaseRewrite {
  private readonly connection: DatabaseSync;
  private readonly file: string;
  private readonly describe: (error: unknown) => unknown;
  private readonly diagnostics: Writable;
  private readonly busyTimeout: number;
  private readonly folder: string;
  private readonly state: Int32Array = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  private worker: Worker | null = null;
  private isStopped: boolean = false;

  public constructor(connection: DatabaseSync, file: string, describe: (error: unknown) => unknown, diagnostics: Writable, busyTimeout: number) {
    this.connection = connection;
    this.file = file;
    this.describe = describe;
    this.diagnostics = diagnostics;
    this.busyTimeout = busyTimeout;
    this.folder = Resources.formatRewriteFolder(file);
  }

  public async runAsync(): Promise<EraseOutcome> {
    try {
      DatabaseRewrite.removeLeftovers(this.file, this.diagnostics);
      mkdirSync(this.folder, { mode: Resources.privateFolderMode });
      const needed = this.measureNeeded();
      const status = statfsSync(this.folder);
      const free = status.bavail * status.bsize;
      if (free < needed) {
        this.diagnostics.write(Resources.formatNoSpaceToErase(this.file, needed, free));
        return EraseOutcome.TooLittleSpace;
      }
      return this.judge(await this.askAsync());
    }
    catch (error) {
      return this.refuse(String(this.describe(error)));
    }
    finally {
      if (!this.isStopped)
        DatabaseRewrite.removeLeftovers(this.file, this.diagnostics);
    }
  }

  public stop(): void {
    this.isStopped = true;
    this.worker?.postMessage(null);
    Atomics.compareExchange(this.state, Resources.flushStateIndex, Resources.flushWaiting, Resources.flushStopped);
    Atomics.wait(this.state, Resources.flushStateIndex, Resources.flushRunning);
    DatabaseRewrite.removeLeftovers(this.file, this.diagnostics);
  }

  public static removeLeftovers(file: string, diagnostics: Writable): void {
    const folder = Resources.formatRewriteFolder(file);
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: Resources.rewriteRemovalRetries, retryDelay: Resources.rewriteRemovalRetryDelay });
    }
    catch (error) {
      diagnostics.write(Resources.formatRewriteLeftovers(folder, String(error)));
    }
  }

  private measureNeeded(): number {
    const row = this.connection.prepare(Resources.readUsedBytesStatement).get();
    return Math.ceil(Number(row?.[Resources.usedBytesColumn]) * Resources.rewriteCopies * Resources.backupSpaceMargin);
  }

  private async askAsync(): Promise<unknown> {
    const location = pathToFileURL(this.file);
    location.searchParams.set(Resources.openModeParameter, Resources.existingFileMode);
    const temporary = Object.fromEntries(Resources.rewriteTemporaryVariables.map(t => [t, this.folder]));
    const worker = new Worker(Resources.rewriteWatchScript, {
      eval: true,
      workerData: {
        executable: process.execPath,
        arguments: [Resources.nodeEvaluateArgument, Resources.rewriteProcessScript],
        environment: { ...process.env, ...temporary, [Resources.runAsNodeVariable]: Resources.runAsNodeValue },
        request: {
          script: Resources.rewriteScript,
          location: location.href,
          timeout: this.busyTimeout,
          settings: [Resources.openSynchronousStatement, Resources.fullLogFlushStatement, Resources.fullFlushStatement, Resources.keepLogStatement],
          rewrite: Resources.vacuumStatement,
          empty: Resources.truncateLogStatement,
          busyColumn: Resources.busyColumn
        },
        signal: Resources.killSignal,
        state: this.state,
        stateIndex: Resources.flushStateIndex,
        waiting: Resources.flushWaiting,
        running: Resources.flushRunning,
        ended: Resources.flushEnded
      }
    });
    this.worker = worker;
    return await new Promise<unknown>((resolve, reject) => {
      let answer: unknown;
      worker.once(Resources.messageEvent, (message: unknown) => {
        answer = message;
      });
      worker.once(Resources.errorEvent, reject);
      worker.once(Resources.exitEvent, () => resolve(answer));
    });
  }

  private judge(answer: unknown): EraseOutcome {
    if (Object.isObject(answer) && Resources.busyColumn in answer)
      return answer[Resources.busyColumn] === Resources.checkpointBusy ? EraseOutcome.LogKept : EraseOutcome.Erased;
    if (this.isStopped)
      return EraseOutcome.Stopped;
    if (!Object.isObject(answer) || !(Resources.errorCodeField in answer) || !(Resources.errorTextField in answer))
      return this.refuse(Resources.rewriteEndedEarly);
    const code = Number(answer[Resources.errorCodeField]) % Resources.sqlitePrimaryCodeModulus;
    if (code === Resources.busyErrorCode)
      return EraseOutcome.Busy;
    const text = String(answer[Resources.errorTextField]);
    const failure = Object.assign(new Error(text), {
      [Resources.nodeErrorCodeField]: Resources.sqliteErrorCode,
      [Resources.errorCodeField]: Number(answer[Resources.errorCodeField]),
      [Resources.errorTextField]: text
    });
    const reason = String(this.describe(DatabaseIo.describe(failure, this.file)));
    return this.refuse(reason, code === Resources.fullErrorCode ? EraseOutcome.TooLittleSpace : EraseOutcome.Failed);
  }

  private refuse(reason: string, outcome: EraseOutcome = EraseOutcome.Failed): EraseOutcome {
    this.diagnostics.write(Resources.formatNotErased(this.file, reason));
    return outcome;
  }
}
