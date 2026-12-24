/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync } from "node:sqlite";

export class RivalOpenerFixture implements Disposable {
  private readonly exec: typeof DatabaseSync.prototype.exec = DatabaseSync.prototype.exec;

  public constructor(file: string, turn: number, script: string) {
    const exec = this.exec;
    let begun = 0;
    DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string): void {
      if (sql === "BEGIN IMMEDIATE" && ++begun === turn) {
        const rival = new DatabaseSync(file);
        try {
          exec.call(rival, `BEGIN; ${script} COMMIT;`);
        }
        finally {
          rival.close();
        }
      }
      exec.call(this, sql);
    };
  }

  public [Symbol.dispose](): void {
    DatabaseSync.prototype.exec = this.exec;
  }
}
