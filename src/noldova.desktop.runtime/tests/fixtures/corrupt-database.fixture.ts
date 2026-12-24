/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, truncate, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

export class CorruptDatabaseFixture {
  private static readonly PAGE_SIZE: number = 512;

  public static async writeAsync(file: string): Promise<void> {
    const database = new DatabaseSync(file);
    try {
      database.exec(`PRAGMA page_size = ${CorruptDatabaseFixture.PAGE_SIZE}`);
    }
    finally {
      database.close();
    }
    await CorruptDatabaseFixture.damageAsync(file);
  }

  public static async breakTableAsync(file: string, table: string): Promise<void> {
    const database = new DatabaseSync(file);
    let root: number;
    let size: number;
    try {
      root = Number(database.prepare("SELECT rootpage FROM sqlite_schema WHERE name = ?").get(table)?.["rootpage"]);
      size = Number(database.prepare("PRAGMA page_size").get()?.["page_size"]);
    }
    finally {
      database.close();
    }

    const bytes = await readFile(file);
    bytes.fill(0xff, (root - 1) * size, root * size);
    await writeFile(file, bytes);
  }

  public static async breakHeaderAsync(file: string): Promise<void> {
    const bytes = await readFile(file);
    bytes.fill(0xff, 0, 16);
    await writeFile(file, bytes);
  }

  public static async cutToFirstPageAsync(file: string): Promise<void> {
    const bytes = await readFile(file);
    await truncate(file, bytes.readUInt16BE(16));
  }

  public static async damageAsync(file: string): Promise<void> {
    const database = new DatabaseSync(file);
    let root: number;
    let size: number;
    try {
      database.exec("PRAGMA synchronous = OFF; CREATE TABLE t (a TEXT); CREATE INDEX i ON t (a);");
      for (let index = 0; index < 5; index++)
        database.prepare("INSERT INTO t VALUES (?)").run(`key-${index}`);
      root = Number(database.prepare("SELECT rootpage FROM sqlite_schema WHERE name = 'i'").get()?.["rootpage"]);
      size = Number(database.prepare("PRAGMA page_size").get()?.["page_size"]);
    }
    finally {
      database.close();
    }

    const bytes = await readFile(file);
    const page = bytes.subarray((root - 1) * size, root * size);
    page.write("key-9", page.indexOf("key-3"));
    await writeFile(file, bytes);
  }
}
