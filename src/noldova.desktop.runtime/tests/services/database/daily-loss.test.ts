/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { DailyLoss } from "../../../src/models/daily-loss.js";

@TestClass
export class DailyLossTests {
  @TestMethod
  public isTheSameForTheSamePiecesInAnyOrderAndNeverForAsManyOthers(): void {
    const loss = new DailyLoss("row 1 a\nrow 2 b\n");

    Assert.areEqual(loss.id, new DailyLoss("row 2 b\nrow 1 a\nrow 1 a").id);
    Assert.areEqual(2, loss.pieces.length);
    for (const other of ["row 1 a\nrow 3 b", "row 1 a\nrow 2 c", "row 1 a", "row 1 a\nrow 2 b\nrow 3 c"])
      Assert.areNotEqual(loss.id, new DailyLoss(other).id, other);
    Assert.isFalse([loss.id, ...loss.pieces].some(t => t.includes("row")));
    Assert.areEqual("row 1 a\nrow 2 b\n", loss.text);
  }
}
