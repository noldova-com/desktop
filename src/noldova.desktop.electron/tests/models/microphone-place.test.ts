/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { MicrophonePlace } from "../../src/models/microphone-place.js";

@TestClass
export class MicrophonePlaceTests {
  @TestMethod
  @TestData(10, 20, 64, 64, true)
  @TestData(0, 0, 1, 1, true)
  @TestData(736, 536, 64, 64, true)
  @TestData(10, 20, 65, 64, false)
  @TestData(10, 20, 64, 65, false)
  @TestData(10, 20, 0, 32, false)
  @TestData(10, 20, 32, -1, false)
  @TestData(-1, 20, 32, 32, false)
  @TestData(10, -1, 32, 32, false)
  @TestData(737, 20, 64, 64, false)
  @TestData(10, 537, 64, 64, false)
  public isAButtonOnlyWhenSmallAndWhollyInItsWindow(x: number, y: number, width: number, height: number, expected: boolean): void {
    Assert.areEqual(expected, new MicrophonePlace(x, y, width, height).isButtonIn(800, 600));
  }

  @TestMethod
  public containsItsFirstEdgesAndNotItsLast(): void {
    const place = MicrophonePlace.fromJson({ x: 10, y: 20, width: 30, height: 40 });

    Assert.areEqual("true,true,false,false,false,false",
      [place.contains(10, 20), place.contains(39, 59), place.contains(40, 20), place.contains(10, 60), place.contains(9, 20), place.contains(10, 19)].join(","));
  }

  @TestMethod
  public isTheSameOnlyWhenEveryNumberIsAndScalesEveryNumber(): void {
    const place = new MicrophonePlace(10, 20, 30, 40);

    Assert.isTrue(place.isSame(new MicrophonePlace(5, 10, 15, 20).scaled(2)));
    for (const other of [new MicrophonePlace(11, 20, 30, 40), new MicrophonePlace(10, 21, 30, 40), new MicrophonePlace(10, 20, 31, 40), new MicrophonePlace(10, 20, 30, 41)])
      Assert.isFalse(place.isSame(other));
  }

  @TestMethod
  public refusesAPlaceThatIsNotFourWholeNumbers(): void {
    for (const value of [null, "here", { x: 1, y: 2, width: 3 }, { x: 1.5, y: 2, width: 3, height: 4 }, { x: "1", y: 2, width: 3, height: 4 }])
      Assert.throws(() => MicrophonePlace.fromJson(value), JsonException);
  }
}
