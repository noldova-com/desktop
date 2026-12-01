/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { OutputRing } from "../../../src/services/terminal-host/output-ring.js";

@TestClass
export class OutputRingTests {
  @TestMethod
  public keepsEverythingWithinItsCapacityWhole(): void {
    const ring = new OutputRing(16);

    ring.append("abc");
    ring.append(String.empty);
    ring.append("def");

    Assert.areEqual("abcdef", ring.read().text);
    Assert.isFalse(ring.read().isTruncated);
    Assert.areEqual(6, ring.byteLength);
  }

  @TestMethod
  public holdsTwoMebibytesByDefault(): void {
    const ring = new OutputRing();

    ring.append(`${"x".repeat(2 * 1024 * 1024 - 1)}\n`);
    ring.append("y");

    Assert.isTrue(ring.read().isTruncated);
    Assert.areEqual("y", ring.read().text);
  }

  @TestMethod
  public dropsWholeChunksAndStartsAfterALineFeed(): void {
    const ring = new OutputRing(10);

    ring.append("first\n");
    ring.append("one\ntwo\n");
    ring.append("three");

    Assert.areEqual("two\nthree", ring.read().text);
    Assert.isTrue(ring.read().isTruncated);
    Assert.areEqual(9, ring.byteLength);
  }

  @TestMethod
  public dropsAWholeChunkThatLiesInsideTheExcessAndCutsTheNext(): void {
    const ring = new OutputRing(8);

    ring.append("abcd");
    ring.append("efg\nhijklm");

    Assert.areEqual("hijklm", ring.read().text);
    Assert.isTrue(ring.read().isTruncated);
    Assert.areEqual(6, ring.byteLength);
  }

  @TestMethod
  public startsAtAnEscapeSequenceRatherThanInsideOne(): void {
    const ring = new OutputRing(15);

    ring.append("ab\u001b[31mred\n");
    ring.append("12345");

    Assert.areEqual("\u001b[31mred\n12345", ring.read().text);
  }

  @TestMethod
  public startsAtTheLineFeedWhenItComesBeforeAnEscape(): void {
    const ring = new OutputRing(14);

    ring.append("abc\nde\u001b[1mf\n");
    ring.append("12345");

    Assert.areEqual("de\u001b[1mf\n12345", ring.read().text);
  }

  @TestMethod
  public neverStartsInsideAMultiByteCharacter(): void {
    const ring = new OutputRing(9);

    ring.append("é\u001b[0m");
    ring.append("abcd");

    Assert.areEqual("\u001b[0mabcd", ring.read().text);
    Assert.areEqual(8, ring.byteLength);
  }

  @TestMethod
  public dropsAChunkWithNoCleanPlaceToStart(): void {
    const ring = new OutputRing(8);

    ring.append("éééé");
    ring.append("abcd");

    Assert.areEqual("abcd", ring.read().text);
    Assert.isTrue(ring.read().isTruncated);
  }

  @TestMethod
  public refusesACapacityBelowOne(): void {
    Assert.throws(() => new OutputRing(0), ArgumentOutOfRangeException);
  }
}
