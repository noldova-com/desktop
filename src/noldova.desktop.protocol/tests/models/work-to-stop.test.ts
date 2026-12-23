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
import { WorkToStop } from "@noldova/desktop.protocol";

@TestClass
export class WorkToStopTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const text = "{\"ids\":[\"a\",\"b\"],\"descriptions\":[\"A reply\",\"A reply\"]}";
    const ids = ["a", "b"];
    const descriptions = ["A reply", "A reply"];
    const work = new WorkToStop(ids, descriptions);
    ids.push("c");
    descriptions.push("later");

    Assert.areEqual(text, JSON.stringify(work.toJson()));
    const read = WorkToStop.fromJson(JsonReader.parse(text).toJson());
    Assert.areEqual("a,b|A reply,A reply", `${read.ids.join()}|${read.descriptions.join()}`);
  }

  @TestMethod
  public rejectsAnEmptyListABlankItemAndListsThatDoNotMatch(): void {
    Assert.throws(() => new WorkToStop([], []), ArgumentException);
    Assert.throws(() => new WorkToStop([" "], ["A reply"]), ArgumentException);
    Assert.throws(() => new WorkToStop(["a"], [" "]), ArgumentException);
    Assert.throws(() => new WorkToStop(["a"], []), ArgumentException);
    Assert.areEqual("$.descriptions", Assert.throws(() => WorkToStop.fromJson({ ids: ["a"], descriptions: ["One", "Two"] }), JsonException).path);
    Assert.areEqual("$.count", Assert.throws(() => WorkToStop.fromJson({ ids: ["a"], descriptions: ["One"], count: 1 }), JsonException).path);
  }
}
