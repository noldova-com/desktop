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
import { MicrophoneEvent, MicrophoneEventKind } from "@noldova/desktop.protocol";

@TestClass
export class MicrophoneEventTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const heard = MicrophoneEvent.fromJson(new MicrophoneEvent(MicrophoneEventKind.Heard, 2, 3, "AQA=").toJson());

    Assert.areEqual("{\"kind\":\"Heard\",\"attempt\":2,\"window\":3,\"samples\":\"AQA=\"}", JSON.stringify(heard.toJson()));
    Assert.areEqual("{\"kind\":\"Started\",\"attempt\":1,\"window\":3}", JSON.stringify(new MicrophoneEvent(MicrophoneEventKind.Started, 1, 3).toJson()));
    Assert.areEqual("Ended,1,3,", Object.values(MicrophoneEvent.fromJson({ kind: "Ended", attempt: 1, window: 3 })).join(","));
    Assert.areEqual("Started,Heard,Ended", Object.values(MicrophoneEventKind).join(","));
  }

  @TestMethod
  @TestData(0)
  @TestData(-1)
  @TestData(1.5)
  public refusesANumberThatIsNotAPositiveInteger(value: number): void {
    Assert.throws(() => new MicrophoneEvent(MicrophoneEventKind.Started, value, 3), ArgumentOutOfRangeException);
    Assert.throws(() => new MicrophoneEvent(MicrophoneEventKind.Started, 1, value), ArgumentOutOfRangeException);
    Assert.areEqual("$.attempt", Assert.throws(() => MicrophoneEvent.fromJson({ kind: "Started", attempt: value, window: 3 }), JsonException).path);
    Assert.areEqual("$.window", Assert.throws(() => MicrophoneEvent.fromJson({ kind: "Started", attempt: 1, window: value }), JsonException).path);
  }

  @TestMethod
  public takesSoundOnlyWhereItWasHeardAndNoMoreThanItsLimit(): void {
    Assert.areEqual(131_072, new MicrophoneEvent(MicrophoneEventKind.Heard, 1, 3, "A".repeat(131_072)).samples.length);
    for (const [kind, samples] of [[MicrophoneEventKind.Heard, ""], [MicrophoneEventKind.Heard, "A".repeat(131_073)], [MicrophoneEventKind.Started, "AQA="], [MicrophoneEventKind.Ended, "AQA="]] as const) {
      Assert.throws(() => new MicrophoneEvent(kind, 1, 3, samples), ArgumentOutOfRangeException);
      Assert.areEqual("$.samples", Assert.throws(() => MicrophoneEvent.fromJson({ kind, attempt: 1, window: 3, samples }), JsonException).path);
    }
  }

  @TestMethod
  public refusesAnUnknownKindAndUnknownFields(): void {
    Assert.areEqual("$.kind", Assert.throws(() => MicrophoneEvent.fromJson({ kind: "Paused", attempt: 1, window: 3 }), JsonException).path);
    Assert.areEqual("$.device", Assert.throws(() => MicrophoneEvent.fromJson({ kind: "Ended", attempt: 1, window: 3, device: "USB" }), JsonException).path);
  }
}
