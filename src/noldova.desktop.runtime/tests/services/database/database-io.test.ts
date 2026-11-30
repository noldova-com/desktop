/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DatabaseIoException } from "@noldova/desktop.runtime";

import { DatabaseIo } from "../../../src/services/database/database-io.js";
import { SqliteIoFailureFixture } from "../../fixtures/sqlite-io-failure.fixture.js";

@TestClass
export class DatabaseIoTests {
  private static readonly FILE: string = "/data/noldova/shell.sqlite";

  @TestMethod
  public namesTheFileAndTheCodeOfASqliteIoErrorAndKeepsItsFields(): void {
    const error = SqliteIoFailureFixture.create(266);

    const described = DatabaseIo.describe(error, DatabaseIoTests.FILE);

    Assert.isInstanceOf(described, DatabaseIoException);
    Assert.areEqual("The database /data/noldova/shell.sqlite failed: disk I/O error (SQLite code 266, SQLITE_IOERR_READ).", described.message);
    Assert.areEqual(DatabaseIoTests.FILE, described.file);
    Assert.areEqual("ERR_SQLITE_ERROR 266 disk I/O error", `${described.code} ${described.errcode} ${described.errstr}`);
    Assert.areEqual<unknown>(error, described.cause);
  }

  @TestMethod
  public async runsAnAsynchronousActionAndDescribesWhatItRejectsWith(): Promise<void> {
    Assert.areEqual(7, await DatabaseIo.runAsync(DatabaseIoTests.FILE, () => Promise.resolve(7)));

    const exception = await Assert.throwsAsync(() => DatabaseIo.runAsync(DatabaseIoTests.FILE, () => Promise.reject(SqliteIoFailureFixture.create(778))), DatabaseIoException);

    Assert.areEqual(`${DatabaseIoTests.FILE} 778`, `${exception.file} ${exception.errcode}`);
  }

  @TestMethod
  @TestData(10, "SQLITE_IOERR")
  @TestData(778, "SQLITE_IOERR_WRITE")
  @TestData(1034, "SQLITE_IOERR_FSYNC")
  @TestData(3850, "SQLITE_IOERR_LOCK")
  @TestData(8714, "SQLITE_IOERR_IN_PAGE")
  public namesEachIoCodeAsSqliteDoes(errcode: number, name: string): void {
    const described = DatabaseIo.describe(SqliteIoFailureFixture.create(errcode), DatabaseIoTests.FILE);

    Assert.isInstanceOf(described, DatabaseIoException);
    Assert.areEqual(`The database /data/noldova/shell.sqlite failed: disk I/O error (SQLite code ${errcode}, ${name}).`, described.message);
  }

  @TestMethod
  public givesOnlyTheNumberOfAnIoCodeItHasNoNameFor(): void {
    const described = DatabaseIo.describe(SqliteIoFailureFixture.create(8970), DatabaseIoTests.FILE);

    Assert.isInstanceOf(described, DatabaseIoException);
    Assert.areEqual("The database /data/noldova/shell.sqlite failed: disk I/O error (SQLite code 8970).", described.message);
  }

  @TestMethod
  public usesTheErrorsMessageWhenItHasNoErrstr(): void {
    const error = Object.assign(new Error("disk I/O error"), { code: "ERR_SQLITE_ERROR", errcode: 522 });

    const described = DatabaseIo.describe(error, DatabaseIoTests.FILE);

    Assert.isInstanceOf(described, DatabaseIoException);
    Assert.areEqual("disk I/O error", described.errstr);
  }

  @TestMethod
  public passesAnyOtherFailureOnUnchanged(): void {
    const others: readonly unknown[] = [
      Object.assign(new Error("database is locked"), { code: "ERR_SQLITE_ERROR", errcode: 5, errstr: "database is locked" }),
      Object.assign(new Error("UNIQUE constraint failed"), { code: "ERR_SQLITE_ERROR", errcode: 2067, errstr: "constraint failed" }),
      Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 526, errstr: "unable to open database file" }),
      Object.assign(new Error("disk I/O error"), { code: "ERR_SQLITE_ERROR", errcode: "266" }),
      Object.assign(new Error("disk I/O error"), { code: "ERR_SQLITE_ERROR" }),
      Object.assign(new Error("i/o error, read"), { code: "EIO", errcode: 266 }),
      new Error("disk I/O error"),
      new DatabaseIoException(DatabaseIoTests.FILE, 266, "disk I/O error"),
      { code: "ERR_SQLITE_ERROR", errcode: 266 },
      "disk I/O error",
      null
    ];

    for (const error of others)
      Assert.areEqual(error, DatabaseIo.describe(error, DatabaseIoTests.FILE));
  }

  @TestMethod
  public runsAnActionAndDescribesWhatItThrows(): void {
    Assert.areEqual(7, DatabaseIo.run(DatabaseIoTests.FILE, () => 7));

    const exception = Assert.throws(() => DatabaseIo.run(DatabaseIoTests.FILE, () => {
      throw SqliteIoFailureFixture.create(266);
    }), DatabaseIoException);

    Assert.areEqual(DatabaseIoTests.FILE, exception.file);
  }
}
