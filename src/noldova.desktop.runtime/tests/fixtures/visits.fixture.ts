/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from "node:fs";

import "@noldova/context.core";
import { Migration, type ModuleDatabase } from "@noldova/desktop.runtime";

export class VisitsFixture {
  private static readonly MARK: string = "qzxsecretword";
  private static readonly VISITS: number = 2_000;
  private static readonly SEED: number = 2;
  private static readonly MULTIPLIER: number = 48_271;
  private static readonly MODULUS: number = 2_147_483_647;
  private static readonly LETTERS: string = "abcdefghijklmnopqrstuvwxyz";
  private static readonly TABLE: string = "CREATE TABLE visits (id INTEGER PRIMARY KEY, title TEXT NOT NULL, address TEXT NOT NULL, note TEXT NOT NULL) STRICT";
  private static readonly INDEXES: readonly string[] = ["title", "address", "note"].map(t => `CREATE INDEX visits_${t} ON visits (${t})`);

  private readonly isIndexed: boolean;
  private readonly isGrowing: boolean;
  private seed: number = VisitsFixture.SEED;

  public constructor(isIndexed: boolean, isGrowing: boolean) {
    this.isIndexed = isIndexed;
    this.isGrowing = isGrowing;
  }

  public get migration(): Migration {
    return new Migration("create-visits", [VisitsFixture.TABLE, ...this.isIndexed ? VisitsFixture.INDEXES : []]);
  }

  public fill(database: ModuleDatabase): void {
    database.transaction(() => {
      for (let id = 1; id <= VisitsFixture.VISITS; id++) {
        database.run("INSERT INTO visits (title, address, note) VALUES (?, ?, ?)", this.write(id), this.write(id), this.write(id));
        for (let i = 0; this.isGrowing && i < 2; i++)
          database.run("UPDATE visits SET title = title || ? WHERE id = ?", this.writeLetters(30 + this.next(200)), 1 + this.next(id));
      }
    });
  }

  public deleteMarked(database: ModuleDatabase): void {
    database.run("DELETE FROM visits WHERE id % 10 = 0");
  }

  public static countRests(file: string): number {
    return readFileSync(file).toString("latin1").split(VisitsFixture.MARK).length - 1;
  }

  public static describe(database: ModuleDatabase): string {
    return `${String(database.read("PRAGMA integrity_check")?.["integrity_check"])},${String(database.read("SELECT count(*) AS count FROM visits")?.["count"])}`;
  }

  private write(id: number): string {
    return `${this.writeLetters(5 + this.next(60))}${id % 10 === 0 ? VisitsFixture.MARK : String.empty}${this.writeLetters(this.next(60))}`;
  }

  private writeLetters(length: number): string {
    return Array.from({ length }, () => VisitsFixture.LETTERS.charAt(this.next(VisitsFixture.LETTERS.length))).join(String.empty);
  }

  private next(limit: number): number {
    this.seed = this.seed * VisitsFixture.MULTIPLIER % VisitsFixture.MODULUS;
    return this.seed % limit;
  }
}
