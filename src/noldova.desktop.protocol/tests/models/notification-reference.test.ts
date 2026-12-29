/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { NotificationReference } from "@noldova/desktop.protocol";

@TestClass
export class NotificationReferenceTests {
  @TestMethod
  public pinsItsWireForm(): void {
    Assert.areEqual("n4", NotificationReference.fromJson({ id: "n4" }).id);
    Assert.isNull(NotificationReference.fromJson({ id: "n4" }).sequence);
    Assert.areEqual(7, NotificationReference.fromJson({ id: "n4", sequence: 7 }).sequence);
    Assert.areEqual("{\"id\":\"n4\"}", JSON.stringify(new NotificationReference("n4").toJson()));
    Assert.areEqual("{\"id\":\"n4\",\"sequence\":7}", JSON.stringify(new NotificationReference("n4", 7).toJson()));
  }

  @TestMethod
  public refusesAnInvalidIdOrSequenceAndUnknownFields(): void {
    Assert.areEqual("id", Assert.throws(() => new NotificationReference(" "), ArgumentException).parameterName);
    Assert.areEqual("sequence,sequence", [0, 1.5].map(t => Assert.throws(() => new NotificationReference("n4", t), ArgumentException).parameterName).join(","));
    Assert.areEqual("$.sequence", Assert.throws(() => NotificationReference.fromJson({ id: "n4", sequence: "7" }), JsonException).path);
    Assert.areEqual("$.id", Assert.throws(() => NotificationReference.fromJson({ id: 4 }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => NotificationReference.fromJson({ id: "n4", extra: 1 }), JsonException).path);
  }
}
