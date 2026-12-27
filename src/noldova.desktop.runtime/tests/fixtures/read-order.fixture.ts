/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync, type StatementSync } from "node:sqlite";
import { Worker } from "node:worker_threads";

import "@noldova/context.core";

export class ReadOrderFixture implements Disposable {
  private static readonly CHECKPOINT: string = "PRAGMA wal_checkpoint(TRUNCATE)";

  private readonly postMessage: typeof Worker.prototype.postMessage = Worker.prototype.postMessage;
  private readonly prepare: typeof DatabaseSync.prototype.prepare = DatabaseSync.prototype.prepare;

  public readonly steps: string[] = [];

  public constructor() {
    const { postMessage, prepare, steps } = this;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<typeof postMessage>): void {
      const [message] = args;
      if (Object.isObject(message) && "statement" in message)
        steps.push("read");
      postMessage.apply(this, args);
    };
    DatabaseSync.prototype.prepare = function (this: DatabaseSync, statement: string): StatementSync {
      if (statement === ReadOrderFixture.CHECKPOINT)
        steps.push("checkpoint");
      return prepare.call(this, statement);
    };
  }

  public [Symbol.dispose](): void {
    Worker.prototype.postMessage = this.postMessage;
    DatabaseSync.prototype.prepare = this.prepare;
  }
}
