/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { inspect } from "node:util";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ProcessRequest, SecretInput } from "@noldova/desktop.runtime";

@TestClass
export class SecretInputTests {
  private static readonly VALUE: string = "sk-test-0123";

  @TestMethod
  public refusesAnEmptyValueALineBreakAndANullCharacter(): void {
    for (const value of ["", " ", "sk\n1", "sk\r1", "sk\u00001"]) {
      const refused = Assert.throws(() => new SecretInput(value), ArgumentException);
      Assert.areEqual("value", refused.parameterName, JSON.stringify(value));
    }
    Assert.isTrue(Assert.throws(() => new SecretInput("sk\n1"), ArgumentException).message.startsWith("A secret input can't hold a line break"));
  }

  @TestMethod
  public hidesItsValueFromJsonAndInspectionAlsoInsideARequest(): void {
    const secret = new SecretInput(SecretInputTests.VALUE);
    const request = new ProcessRequest("claude", [], path.resolve("project"), {}, [], undefined, false, secret);

    Assert.areEqual("\"[secret input]\"", JSON.stringify(secret));
    Assert.areEqual("[secret input]", inspect(secret));
    Assert.isFalse(JSON.stringify(request).includes(SecretInputTests.VALUE));
    Assert.isTrue(JSON.stringify(request).includes("\"secretInput\":\"[secret input]\""));
    Assert.isFalse(inspect(request, { depth: 10, showHidden: true }).includes(SecretInputTests.VALUE));
  }

  @TestMethod
  public keepsItsValueOutOfTheObjectAndItsClass(): void {
    const secret = new SecretInput(SecretInputTests.VALUE);
    const deep = { depth: Infinity, showHidden: true, customInspect: false };

    Assert.areEqual(0, Reflect.ownKeys(secret).length);
    Assert.isFalse(inspect(secret, deep).includes(SecretInputTests.VALUE));
    Assert.isFalse(inspect(SecretInput, deep).includes(SecretInputTests.VALUE));
    Assert.isFalse(Reflect.ownKeys(SecretInput).some(t => inspect(Reflect.get(SecretInput, t), deep).includes(SecretInputTests.VALUE)));
  }
}
