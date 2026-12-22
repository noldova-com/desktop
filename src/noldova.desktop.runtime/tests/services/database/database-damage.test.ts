/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DatabaseDamagedException, MigrationException } from "@noldova/desktop.runtime";

import { DatabaseDamage } from "../../../src/services/database/database-damage.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";

@TestClass
export class DatabaseDamageTests {
  private static readonly FILE: string = "/data/noldova/notes.sqlite";

  @TestMethod
  @TestData(11)
  @TestData(26)
  @TestData(267)
  @TestData(779)
  public namesTheModuleForEachCodeOfDamageAndKeepsTheErrorsFields(errcode: number): void {
    const reported: DatabaseDamagedException[] = [];
    const error = SqliteIoFailureFixture.create(errcode);

    const described = new DatabaseDamage("Notes", DatabaseDamageTests.FILE, t => reported.push(t)).describe(error);

    Assert.isInstanceOf(described, DatabaseDamagedException);
    Assert.areEqual("Notes's database is damaged.", described.message);
    Assert.areEqual(`${DatabaseDamageTests.FILE} ERR_SQLITE_ERROR ${errcode} disk I/O error`,
      `${described.file} ${described.code} ${described.errcode} ${described.errstr}`);
    Assert.areEqual<unknown>(error, described.cause);
    Assert.areEqual(1, reported.length);
    Assert.areEqual(described, reported[0]);
  }

  @TestMethod
  public namesTheModuleForAMigrationThatMetTheDamageAndKeepsTheMigrationAsTheCause(): void {
    const migration = new MigrationException("the database of the module notes", "create-tags", new ExceptionOptions(SqliteIoFailureFixture.create(11)));

    const described = DatabaseDamageTests.create().describe(migration);

    Assert.isInstanceOf(described, DatabaseDamagedException);
    Assert.areEqual<unknown>(migration, described.cause);
  }

  @TestMethod
  @TestData("database disk image is malformed", "database disk image is malformed")
  @TestData(null, "malformed database schema (items) - invalid rootpage")
  public keepsSqlitesOwnTextForTheCodeAndItsMessageOnlyWhenItGivesNone(errstr: string | null, expected: string): void {
    const error = Object.assign(new Error("malformed database schema (items) - invalid rootpage"), { code: "ERR_SQLITE_ERROR", errcode: 11, errstr });

    const described = DatabaseDamageTests.create().describe(error);

    Assert.isInstanceOf(described, DatabaseDamagedException);
    Assert.areEqual(expected, described.errstr);
  }

  @TestMethod
  public passesAnyOtherFailureOnUnchangedAndReportsNone(): void {
    const others: readonly unknown[] = [
      SqliteIoFailureFixture.create(5),
      SqliteIoFailureFixture.create(266),
      Object.assign(new Error("malformed"), { code: "ERR_SQLITE_ERROR" }),
      Object.assign(new Error("malformed"), { code: "ERR_SQLITE_ERROR", errcode: "11" }),
      Object.assign(new Error("malformed"), { code: "EIO", errcode: 11 }),
      new MigrationException("the database of the module notes", "create-tags", new ExceptionOptions(SqliteIoFailureFixture.create(1))),
      new DatabaseDamagedException("Notes", DatabaseDamageTests.FILE, 11, "malformed"),
      "malformed",
      null
    ];

    for (const error of others)
      Assert.areEqual(error, DatabaseDamageTests.create().describe(error));
  }

  @TestMethod
  public findsTheDamageOfOneFileAmongAnErrorsCauses(): void {
    const damage = new DatabaseDamagedException("Notes", DatabaseDamageTests.FILE, 11, "malformed");
    const wrapped = new Error("The notes could not be read.", { cause: new Error("A query failed.", { cause: damage }) });
    const circular = new Error("Around");
    circular.cause = circular;

    Assert.areEqual(damage, DatabaseDamage.findIn(damage, DatabaseDamageTests.FILE));
    Assert.areEqual(damage, DatabaseDamage.findIn(wrapped, DatabaseDamageTests.FILE));
    Assert.isNull(DatabaseDamage.findIn(wrapped, "/data/noldova/other.sqlite"));
    Assert.isNull(DatabaseDamage.findIn(circular, DatabaseDamageTests.FILE));
    Assert.isNull(DatabaseDamage.findIn("malformed", DatabaseDamageTests.FILE));
  }

  private static create(): DatabaseDamage {
    return new DatabaseDamage("Notes", DatabaseDamageTests.FILE, () => undefined);
  }
}
