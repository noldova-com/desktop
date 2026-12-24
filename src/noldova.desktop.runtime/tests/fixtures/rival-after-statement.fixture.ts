/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync, type StatementSync } from "node:sqlite";

export class RivalAfterStatementFixture implements Disposable {
  private readonly exec: typeof DatabaseSync.prototype.exec = DatabaseSync.prototype.exec;
  private readonly prepare: typeof DatabaseSync.prototype.prepare = DatabaseSync.prototype.prepare;
  private isPrepared: boolean = false;
  private isCommitted: boolean = false;

  public constructor(file: string, statement: string, script: string) {
    const exec = this.exec;
    const prepare = this.prepare;
    const commit = (): void => {
      if (!this.isPrepared || this.isCommitted)
        return;
      this.isCommitted = true;
      const rival = new DatabaseSync(file);
      try {
        exec.call(rival, `BEGIN; ${script} COMMIT;`);
      }
      finally {
        rival.close();
      }
    };
    DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string): void {
      commit();
      exec.call(this, sql);
    };
    const note = (sql: string): void => {
      this.isPrepared ||= sql === statement;
    };
    DatabaseSync.prototype.prepare = function (this: DatabaseSync, sql: string): StatementSync {
      commit();
      note(sql);
      return prepare.call(this, sql);
    };
  }

  public get hasCommitted(): boolean {
    return this.isCommitted;
  }

  public [Symbol.dispose](): void {
    DatabaseSync.prototype.exec = this.exec;
    DatabaseSync.prototype.prepare = this.prepare;
  }
}
