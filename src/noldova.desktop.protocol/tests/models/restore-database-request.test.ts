/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { RestoreDatabaseRequest } from "@noldova/desktop.protocol";

@TestClass
export class RestoreDatabaseRequestTests {
  private static readonly MADE_AT: string = "2026-10-01T08:00:00.000Z";

  @TestMethod
  public pinsItsWireForm(): void {
    const text = "{\"module\":\"notes\",\"backupMadeAt\":\"2026-10-01T08:00:00.000Z\",\"confirmedWork\":[\"Indexing\"]}";

    const read = RestoreDatabaseRequest.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(text, JSON.stringify(new RestoreDatabaseRequest("notes", RestoreDatabaseRequestTests.MADE_AT, ["Indexing"]).toJson()));
    Assert.areEqual(text, JSON.stringify(read.toJson()));
  }

  @TestMethod
  public refusesABlankModuleAndATimeThatIsNone(): void {
    const blank = Assert.throws(() => new RestoreDatabaseRequest(" ", RestoreDatabaseRequestTests.MADE_AT, []), ArgumentException);
    const undated = Assert.throws(() => new RestoreDatabaseRequest("notes", "yesterday", []), ArgumentException);

    Assert.areEqual("module", blank.parameterName);
    Assert.areEqual("backupMadeAt", undated.parameterName);
  }

  @TestMethod
  @TestData("module", 1)
  @TestData("backupMadeAt", "yesterday")
  @TestData("confirmedWork", "Indexing")
  @TestData("backup", "notes-daily-20261001T080000Z.sqlite")
  public rejectsAnInvalidOrUnknownField(field: string, value: string | number): void {
    const payload = { ...new RestoreDatabaseRequest("notes", RestoreDatabaseRequestTests.MADE_AT, []).toJson(), [field]: value };

    Assert.areEqual(`$.${field}`, Assert.throws(() => RestoreDatabaseRequest.fromJson(payload), JsonException).path);
  }
}
