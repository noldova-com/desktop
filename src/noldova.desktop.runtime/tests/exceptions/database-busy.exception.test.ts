/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DatabaseBusyException } from "@noldova/desktop.runtime";

@TestClass
export class DatabaseBusyExceptionTests {
  @TestMethod
  public namesTheFileWhoseLogStayedUnwritten(): void {
    const exception = new DatabaseBusyException("notes.sqlite");

    Assert.areEqual("The database notes.sqlite was busy with another connection until its wait ran out, so its log wasn't written back into the file and the space freed stays in the log; try again once that connection ends.", exception.message);
    Assert.areEqual("notes.sqlite", exception.file);
    Assert.areEqual("DatabaseBusyException", exception.name);
  }
}
