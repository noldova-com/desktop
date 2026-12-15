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
import { WorkCount, WorkKind } from "@noldova/desktop.protocol";

@TestClass
export class WorkCountTests {
  @TestMethod
  public keepsItsKindAndCountOnTheWire(): void {
    const copy = WorkCount.fromJson(new WorkCount(new WorkKind("reply", "replies"), 2).toJson());

    Assert.areEqual("2 replies", `${copy.count} ${copy.kind.many}`);
  }

  @TestMethod
  public refusesACountBelowOneOrAPartOfOneAndNamesWhatIsInvalid(): void {
    Assert.areEqual("count", Assert.throws(() => new WorkCount(WorkKind.task, 0), ArgumentException).parameterName);
    Assert.throws(() => new WorkCount(WorkKind.task, 1.5), ArgumentException);
    Assert.areEqual("$.count", Assert.throws(() => WorkCount.fromJson({ kind: { one: "reply", many: "replies" }, count: 0 }), JsonException).path);
    Assert.areEqual("$.kind.one", Assert.throws(() => WorkCount.fromJson({ kind: { many: "replies" }, count: 1 }), JsonException).path);
  }
}
