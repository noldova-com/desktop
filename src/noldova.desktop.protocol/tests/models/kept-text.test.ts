/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { KeptText } from "@noldova/desktop.protocol";

@TestClass
export class KeptTextTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const kept = new KeptText("chat-1", "Your unsent message", "Hello\nthere", true);
    const text = "{\"key\":\"chat-1\",\"name\":\"Your unsent message\",\"text\":\"Hello\\nthere\",\"hasFiles\":true}";

    Assert.areEqual(text, JSON.stringify(kept.toJson()));
    Assert.areEqual(text, JSON.stringify(KeptText.fromJson(kept.toJson()).toJson()));
    Assert.isFalse(new KeptText("chat-1", "Your unsent message", "").hasFiles);
  }

  @TestMethod
  @TestData("", "Name", 0, "key")
  @TestData("k".repeat(201), "Name", 0, "key")
  @TestData("key", " ", 0, "name")
  @TestData("key", "n".repeat(501), 0, "name")
  @TestData("key", "Name", 1_000_001, "text")
  public refusesALabelThatIsBlankOrTooLongAndATextOverItsLimit(key: string, name: string, length: number, parameter: string): void {
    Assert.areEqual(parameter, Assert.throws(() => new KeptText(key, name, "t".repeat(length)), ArgumentException).parameterName);
  }

  @TestMethod
  public takesEachPartAtItsLimit(): void {
    const kept = new KeptText("k".repeat(200), "n".repeat(500), "t".repeat(1_000_000));

    Assert.areEqual("200,500,1000000", [kept.key.length, kept.name.length, kept.text.length].join(","));
  }

  @TestMethod
  public namesTheInvalidField(): void {
    const valid = new KeptText("chat-1", "Your unsent message", "Hello").toJson();

    Assert.areEqual("$.hasFiles", Assert.throws(() => KeptText.fromJson({ ...valid, hasFiles: "yes" }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => KeptText.fromJson({ ...valid, extra: 1 }), JsonException).path);
  }
}
