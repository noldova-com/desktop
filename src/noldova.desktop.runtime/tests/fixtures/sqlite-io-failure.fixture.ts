/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";

import "@noldova/context.core";

export class SqliteIoFailureFixture implements Disposable {
  private readonly exec: typeof DatabaseSync.prototype.exec = DatabaseSync.prototype.exec;
  private readonly prepare: typeof DatabaseSync.prototype.prepare = DatabaseSync.prototype.prepare;

  public constructor(fileName: string, errcode: number = 266, only: string | null = null) {
    const exec = this.exec;
    const prepare = this.prepare;
    const fail = (database: DatabaseSync, statement: string): void => {
      if ((Object.isNull(only) || statement === only) && path.basename(database.location() ?? String.empty) === fileName)
        throw SqliteIoFailureFixture.create(errcode);
    };
    DatabaseSync.prototype.exec = function (this: DatabaseSync, statement: string): void {
      fail(this, statement);
      exec.call(this, statement);
    };
    DatabaseSync.prototype.prepare = function (this: DatabaseSync, statement: string): StatementSync {
      fail(this, statement);
      return prepare.call(this, statement);
    };
  }

  public static create(errcode: number): Error {
    return Object.assign(new Error("disk I/O error"), { code: "ERR_SQLITE_ERROR", errcode, errstr: "disk I/O error" });
  }

  public [Symbol.dispose](): void {
    DatabaseSync.prototype.exec = this.exec;
    DatabaseSync.prototype.prepare = this.prepare;
  }
}
