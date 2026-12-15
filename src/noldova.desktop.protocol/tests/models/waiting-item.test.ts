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
import { CommandRun, QualifiedName, WaitingItem } from "@noldova/desktop.protocol";

@TestClass
export class WaitingItemTests {
  private static readonly OPEN: CommandRun = new CommandRun(QualifiedName.parse("notes.open"), { note: "7" });

  @TestMethod
  public keepsItsTitleAndCommandOnTheWire(): void {
    const copy = WaitingItem.fromJson(new WaitingItem("A note needs a name", WaitingItemTests.OPEN).toJson());

    Assert.areEqual("A note needs a name", copy.title);
    Assert.areEqual("{\"name\":\"notes.open\",\"arguments\":{\"note\":\"7\"}}", JSON.stringify(copy.open.toJson()));
  }

  @TestMethod
  public refusesABlankTitleAndNamesWhatIsInvalid(): void {
    Assert.areEqual("title", Assert.throws(() => new WaitingItem(" ", WaitingItemTests.OPEN), ArgumentException).parameterName);
    Assert.areEqual("$.title", Assert.throws(() => WaitingItem.fromJson({ title: " ", open: WaitingItemTests.OPEN.toJson() }), JsonException).path);
    Assert.areEqual("$.open.arguments", Assert.throws(() => WaitingItem.fromJson({ title: "A note", open: { name: "notes.open" } }), JsonException).path);
  }
}
