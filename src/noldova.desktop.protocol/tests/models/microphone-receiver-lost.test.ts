/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { MicrophoneReceiverLost } from "@noldova/desktop.protocol";

@TestClass
export class MicrophoneReceiverLostTests {
  @TestMethod
  public pinsItsWireForm(): void {
    Assert.areEqual("{\"attempt\":2}", JSON.stringify(MicrophoneReceiverLost.fromJson(new MicrophoneReceiverLost(2).toJson()).toJson()));
  }

  @TestMethod
  @TestData(0)
  @TestData(1.5)
  public refusesANumberThatIsNotAPositiveInteger(value: number): void {
    Assert.throws(() => new MicrophoneReceiverLost(value), ArgumentOutOfRangeException);
    Assert.areEqual("$.attempt", Assert.throws(() => MicrophoneReceiverLost.fromJson({ attempt: value }), JsonException).path);
  }

  @TestMethod
  public refusesUnknownFields(): void {
    Assert.areEqual("$.window", Assert.throws(() => MicrophoneReceiverLost.fromJson({ attempt: 1, window: 3 }), JsonException).path);
  }
}
