/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { KeyChord, WebViewWatchedKey } from "@noldova/desktop.protocol";

@TestClass
export class WebViewWatchedKeyTests {
  @TestMethod
  public pinsItsWireFormWithToPageOnlyWhenSet(): void {
    const pan = WebViewWatchedKey.fromJson({ name: "pan", keys: ["Space"], toPage: true });
    const help = WebViewWatchedKey.fromJson({ name: "help", keys: ["F1", "F2"] });

    Assert.areEqual("{\"name\":\"pan\",\"keys\":[\"Space\"],\"toPage\":true}", JSON.stringify(pan.toJson()));
    Assert.areEqual("{\"name\":\"help\",\"keys\":[\"F1\",\"F2\"]}", JSON.stringify(help.toJson()));
    Assert.areEqual("true,false", [pan.toPage, help.toPage].join());
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public matchesOnlyThePlainKeyOnEachPlatformAndOverlapsTheSameKey(platform: string): void {
    const pan = new WebViewWatchedKey("pan", [KeyChord.parse("Space")]);
    const space = { key: " ", code: "Space", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };

    Assert.isTrue(pan.matches(space, platform));
    Assert.isFalse(pan.matches({ ...space, shiftKey: true }, platform));
    Assert.isTrue(pan.overlaps([KeyChord.parse("F5"), KeyChord.parse("Space")], platform));
    Assert.isFalse(pan.overlaps([KeyChord.parse("Shift+Space")], platform));
  }

  @TestMethod
  @TestData("Shift+Space")
  @TestData("Mod+Space")
  @TestData("Alt+F1")
  @TestData("KeyA")
  @TestData("Digit1")
  @TestData("Comma")
  @TestData("Enter")
  public refusesAKeyWithAModifierOrATypingKeyOtherThanSpace(text: string): void {
    Assert.areEqual("keys", Assert.throws(() => new WebViewWatchedKey("pan", [KeyChord.parse(text)]), ArgumentException).parameterName);
  }

  @TestMethod
  public refusesABadNameNoKeysTooManyKeysARepeatedKeyAndNamesThePath(): void {
    const chords = ["F1", "F2", "F3", "F4", "F5"].map(t => KeyChord.parse(t));

    Assert.areEqual("name", Assert.throws(() => new WebViewWatchedKey("Pan", [KeyChord.parse("Space")]), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewWatchedKey("pan", []), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewWatchedKey("pan", chords), ArgumentException).parameterName);
    Assert.areEqual("keys", Assert.throws(() => new WebViewWatchedKey("pan", [KeyChord.parse("Space"), KeyChord.parse("Space")]), ArgumentException).parameterName);
    Assert.areEqual(4, new WebViewWatchedKey("pan", chords.slice(0, 4)).keys.length);
    Assert.areEqual("$.w.keys", Assert.throws(() => WebViewWatchedKey.fromJson({ name: "pan", keys: ["KeyA"] }, "$.w"), JsonException).path);
    Assert.areEqual("$.w", Assert.throws(() => WebViewWatchedKey.fromJson({ name: "pan", keys: ["Space"], macKeys: ["Space"] }, "$.w"), JsonException).path);
  }
}
