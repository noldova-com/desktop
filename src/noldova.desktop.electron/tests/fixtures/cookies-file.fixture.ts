/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { FolderCreation } from "@noldova/desktop.runtime";

export class CookiesFileFixture {
  private static readonly TABLE: string = "CREATE TABLE cookies (host_key TEXT NOT NULL, encrypted_value BLOB NOT NULL, is_persistent INTEGER NOT NULL)";
  private static readonly INSERT: string = "INSERT INTO cookies VALUES (?, ?, ?)";

  public static async writeAsync(file: string, values: readonly string[], isPersistent: boolean = true): Promise<void> {
    await FolderCreation.createAsync(dirname(file));
    const database = new DatabaseSync(file);
    database.exec(CookiesFileFixture.TABLE);
    for (const value of values)
      database.prepare(CookiesFileFixture.INSERT).run("example.com", Buffer.from(value), isPersistent ? 1 : 0);
    database.close();
  }

  public static async breakOffAsync(folder: string, target: string, value: string): Promise<void> {
    const file = join(folder, "Written");
    await CookiesFileFixture.writeAsync(file, [value]);
    await FolderCreation.createAsync(dirname(target));
    const database = new DatabaseSync(file);
    try {
      database.exec("PRAGMA cache_size = 1; PRAGMA cache_spill = 1; BEGIN; DELETE FROM cookies;");
      const statement = database.prepare(CookiesFileFixture.INSERT);
      for (let row = 0; row < 200; row += 1)
        statement.run("example.org", Buffer.alloc(2000), 0);
      await copyFile(file, target);
      await copyFile(`${file}-journal`, `${target}-journal`);
      database.exec("ROLLBACK");
    }
    finally {
      database.close();
    }
  }
}
