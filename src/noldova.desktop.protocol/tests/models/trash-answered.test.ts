/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { TrashAnswered, TrashFailureKind } from "@noldova/desktop.protocol";

@TestClass
export class TrashAnsweredTests {
  @TestMethod
  public pinsAnAnswerWithItsFailureOrNone(): void {
    const moved = "{\"call\":2}";
    const failure = "{\"call\":2,\"failure\":\"Refused\"}";

    Assert.areEqual(moved, JSON.stringify(TrashAnswered.fromJson(JsonReader.parse(moved).toJson()).toJson()));
    Assert.isNull(TrashAnswered.fromJson(JsonReader.parse(moved).toJson()).failure);
    Assert.areEqual(failure, JSON.stringify(TrashAnswered.fromJson(JsonReader.parse(failure).toJson()).toJson()));
    Assert.areEqual(TrashFailureKind.Refused, TrashAnswered.fromJson(JsonReader.parse(failure).toJson()).failure);
    Assert.areEqual("call,call", [0, 1.5].map(t => Assert.throws(() => new TrashAnswered(t), ArgumentException).parameterName).join(","));
    Assert.areEqual("$.failure", Assert.throws(() => TrashAnswered.fromJson({ call: 2, failure: "Lost" }), JsonException).path);
    Assert.throws(() => TrashAnswered.fromJson({ call: 2, path: "/etc" }), JsonException);
  }
}
