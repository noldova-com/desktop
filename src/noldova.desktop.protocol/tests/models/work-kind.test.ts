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
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WorkKind } from "@noldova/desktop.protocol";

@TestClass
export class WorkKindTests {
  @TestMethod
  public keepsItsNamesOnTheWireAndIsTheSameAsAnotherWithBoth(): void {
    const kind = WorkKind.fromJson(new WorkKind("reply", "replies").toJson());

    Assert.areEqual("reply|replies", `${kind.one}|${kind.many}`);
    Assert.isTrue(kind.isSameAs(new WorkKind("reply", "replies")));
    Assert.isFalse(kind.isSameAs(new WorkKind("answer", "replies")));
    Assert.isFalse(kind.isSameAs(new WorkKind("reply", "answers")));
    Assert.areEqual("task|tasks", `${WorkKind.task.one}|${WorkKind.task.many}`);
  }

  @TestMethod
  public refusesABlankNameAndNamesWhatIsInvalid(): void {
    Assert.areEqual("one", Assert.throws(() => new WorkKind(" ", "replies"), ArgumentException).parameterName);
    Assert.areEqual("many", Assert.throws(() => new WorkKind("reply", String.empty), ArgumentException).parameterName);
    Assert.areEqual("$.many", Assert.throws(() => WorkKind.fromJson({ one: "reply" }), JsonException).path);
  }
}
