/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { ScrollPosition } from "../../src/models/scroll-position.js";

@TestClass
export class ScrollPositionTests {
  @TestMethod
  @TestData(0, 0, true)
  @TestData(0, 1200, false)
  @TestData(40, 0, false)
  public isAtTheTopOnlyWhenScrolledNeitherWay(x: number, y: number, isTop: boolean): void {
    Assert.areEqual(isTop, new ScrollPosition(x, y).isTop);
  }

  @TestMethod
  @TestData(40, 1200, true)
  @TestData(40, 0, false)
  @TestData(0, 1200, false)
  public equalsOnlyAPositionScrolledAsFarBothWays(x: number, y: number, isEqual: boolean): void {
    Assert.areEqual(isEqual, new ScrollPosition(40, 1200).equals(new ScrollPosition(x, y)));
  }
}
