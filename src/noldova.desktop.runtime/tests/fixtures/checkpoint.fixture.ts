/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync, type StatementSync } from "node:sqlite";

import "@noldova/context.core";

import { Resources } from "../../src/resources.js";

export class CheckpointFixture implements Disposable {
  private static readonly BUSY: string = `SELECT ${Resources.checkpointBusy} AS ${Resources.busyColumn}`;

  private readonly prepare: typeof DatabaseSync.prototype.prepare = DatabaseSync.prototype.prepare;
  private failure: string | null = null;
  private isBusy: boolean = false;

  public readonly flushes: string[] = [];

  public constructor(observe: () => string) {
    const prepare = this.prepare;
    const flush = (): string => {
      this.flushes.push(observe());
      const failure = this.failure;
      this.failure = null;
      if (!Object.isNull(failure))
        throw Object.assign(new Error(`${failure}: failed by the test`), { code: failure });
      const statement = this.isBusy ? CheckpointFixture.BUSY : Resources.flushDatabaseStatement;
      this.isBusy = false;
      return statement;
    };
    DatabaseSync.prototype.prepare = function (this: DatabaseSync, statement: string): StatementSync {
      return prepare.call(this, statement === Resources.flushDatabaseStatement ? flush() : statement);
    };
  }

  public failOnce(code: string): void {
    this.failure = code;
  }

  public stayBusyOnce(): void {
    this.isBusy = true;
  }

  public [Symbol.dispose](): void {
    DatabaseSync.prototype.prepare = this.prepare;
  }
}
