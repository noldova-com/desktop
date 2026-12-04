/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync } from "node:sqlite";

export class SqliteStatementFailureFixture implements Disposable {
  private readonly exec: typeof DatabaseSync.prototype.exec = DatabaseSync.prototype.exec;

  public constructor(statement: string, errcode: number, errstr: string) {
    const exec = this.exec;
    DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string): void {
      if (sql === statement)
        throw Object.assign(new Error(errstr), { code: "ERR_SQLITE_ERROR", errcode, errstr });
      exec.call(this, sql);
    };
  }

  public [Symbol.dispose](): void {
    DatabaseSync.prototype.exec = this.exec;
  }
}
