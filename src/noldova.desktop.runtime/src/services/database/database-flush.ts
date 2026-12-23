/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

import { DatabaseBusyException } from "../../exceptions/database-busy.exception.js";
import { Resources } from "../../resources.js";

export class DatabaseFlush {
  private readonly pause: Int32Array = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  private readonly timeout: number;

  public readonly state: Int32Array = new Int32Array(new SharedArrayBuffer(2 * Int32Array.BYTES_PER_ELEMENT));

  public constructor(timeout: number = Resources.databaseBusyTimeout) {
    this.timeout = timeout;
  }

  public run(connection: DatabaseSync, file: string, statement: string = Resources.flushDatabaseStatement): void {
    const deadline = performance.now() + this.timeout;
    const ownWait = Number(connection.prepare(Resources.readBusyTimeoutStatement).get()?.[Resources.busyTimeoutColumn]);
    const isFull = connection.prepare(Resources.readFullFlushStatement).get()?.[Resources.fullFlushColumn] === 1;
    connection.exec(Resources.formatBusyTimeout(0));
    connection.exec(Resources.fullFlushStatement);
    try {
      while (connection.prepare(statement).get()?.[Resources.busyColumn] === Resources.checkpointBusy) {
        const remaining = deadline - performance.now();
        if (remaining <= 0)
          throw new DatabaseBusyException(file);
        Atomics.wait(this.pause, 0, 0, Math.min(Resources.flushRetryPause, remaining));
      }
    }
    finally {
      connection.exec(Resources.formatBusyTimeout(ownWait));
      if (!isFull)
        connection.exec(Resources.plainFlushStatement);
    }
  }

  public async runAsync(file: string, statement: string = Resources.flushDatabaseStatement): Promise<void> {
    const location = pathToFileURL(file);
    location.searchParams.set(Resources.openModeParameter, Resources.existingFileMode);
    const worker = new Worker(Resources.databaseFlushScript, {
      eval: true,
      workerData: {
        location: location.href,
        timeout: this.timeout,
        synchronous: Resources.openSynchronousStatement,
        fullFlush: Resources.fullFlushStatement,
        statement,
        column: Resources.busyColumn,
        busy: Resources.checkpointBusy,
        state: this.state,
        stateIndex: Resources.flushStateIndex,
        stopIndex: Resources.flushStopIndex,
        waiting: Resources.flushWaiting,
        running: Resources.flushRunning,
        ended: Resources.flushEnded,
        pause: Resources.flushRetryPause
      }
    });
    const busy = await new Promise<unknown>((resolve, reject) => {
      let answer: unknown;
      worker.once(Resources.messageEvent, (message: unknown) => {
        answer = message;
      });
      worker.once(Resources.errorEvent, reject);
      worker.once(Resources.exitEvent, () => resolve(answer));
    });
    if (busy === Resources.checkpointBusy)
      throw new DatabaseBusyException(file);
  }

  public stop(limit: number = Resources.flushStopLimit): void {
    Atomics.store(this.state, Resources.flushStopIndex, 1);
    Atomics.notify(this.state, Resources.flushStopIndex);
    Atomics.compareExchange(this.state, Resources.flushStateIndex, Resources.flushWaiting, Resources.flushStopped);
    Atomics.wait(this.state, Resources.flushStateIndex, Resources.flushRunning, limit);
  }
}
