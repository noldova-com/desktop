/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";

import { Resources } from "../../src/resources.js";

export class LoggedNotesFixture implements Disposable {
  private static readonly VERSION: number = 7;
  private static readonly LONG_LOG_COMMITS: number = 1_010;
  private static readonly TEXT: string = "saved ".repeat(1_000);

  public readonly database: DatabaseSync;
  public readonly file: string;
  public count: number = 0;

  public constructor(file: string) {
    this.file = file;
    this.database = new DatabaseSync(file, { timeout: Resources.databaseBusyTimeout });
    this.database.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA wal_autocheckpoint = 0; PRAGMA secure_delete = ON; PRAGMA user_version = ${LoggedNotesFixture.VERSION};`
      + "CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL) STRICT; CREATE TABLE lengths (length INTEGER NOT NULL) STRICT; INSERT INTO lengths VALUES (0)");
  }

  public get log(): string {
    return `${this.file}-wal`;
  }

  public add(): void {
    this.count += 1;
    this.database.prepare("INSERT INTO notes (id, title) VALUES (?, ?)").run(this.count, `${this.count} ${LoggedNotesFixture.TEXT}`);
    this.database.prepare("DELETE FROM notes WHERE id = ?").run(-this.count);
  }

  public lengthenLog(): void {
    const lengthen = this.database.prepare("UPDATE lengths SET length = length + 1");
    for (let i = 0; i < LoggedNotesFixture.LONG_LOG_COMMITS; i++)
      lengthen.run();
  }

  public readSettings(): string {
    return ["synchronous", "wal_autocheckpoint"].map(t => String(this.database.prepare(`PRAGMA ${t}`).get()?.[t])).join(",");
  }

  public copyTo(file: string): void {
    let log: Buffer;
    let content: Buffer;
    do {
      log = LoggedNotesFixture.readLog(this.file);
      content = readFileSync(this.file);
    } while (!log.equals(LoggedNotesFixture.readLog(this.file)));
    LoggedNotesFixture.write(file, content, log);
  }

  public [Symbol.dispose](): void {
    this.database.close();
  }

  public static readLog(file: string): Buffer {
    return readFileSync(`${file}-wal`);
  }

  public static write(file: string, content: Buffer, log: Buffer): void {
    writeFileSync(file, content);
    writeFileSync(`${file}-wal`, log);
  }

  public static describe(file: string): string {
    using database = new DatabaseSync(file, { readOnly: true });
    const check = database.prepare("PRAGMA integrity_check").all().map(t => String(t["integrity_check"])).join(";");
    const notes = database.prepare("SELECT id, title FROM notes ORDER BY id").all();
    const whole = notes.filter((t, index) => t["id"] === index + 1 && t["title"] === `${index + 1} ${LoggedNotesFixture.TEXT}`).length;
    return `${check},${whole} of ${notes.length},${String(database.prepare("PRAGMA user_version").get()?.["user_version"])}`;
  }

  public static expected(count: number): string {
    return `ok,${count} of ${count},${LoggedNotesFixture.VERSION}`;
  }
}
