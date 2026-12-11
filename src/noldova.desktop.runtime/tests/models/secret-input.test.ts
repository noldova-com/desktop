/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { PassThrough, Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { inspect } from "node:util";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ProcessRequest, SecretInput } from "@noldova/desktop.runtime";

@TestClass
export class SecretInputTests {
  private static readonly VALUE: string = "sk-test-0123";

  @TestMethod
  public async writesItsValueAndALineBreakAndEndsTheStream(): Promise<void> {
    const stream = new PassThrough();
    const errors: Error[] = [];

    new SecretInput(SecretInputTests.VALUE).writeTo(stream, t => errors.push(t));
    const written = await text(stream);

    Assert.areEqual(`${SecretInputTests.VALUE}\n`, written);
    Assert.isTrue(stream.writableEnded);
    Assert.areEqual(0, errors.length);
  }

  @TestMethod
  public reportsTheStreamsError(): void {
    const stream = new PassThrough();
    const errors: Error[] = [];
    const broken = new Error("EPIPE");
    new SecretInput(SecretInputTests.VALUE).writeTo(stream, t => errors.push(t));

    stream.emit("error", broken);

    Assert.areEqual(broken, errors[0]);
  }

  @TestMethod
  public refusesAStreamThatIsNotWritable(): void {
    const secret = new SecretInput(SecretInputTests.VALUE);

    Assert.areEqual("stream", Assert.throws(() => secret.writeTo(null, () => undefined), ArgumentException).parameterName);
    Assert.areEqual("stream", Assert.throws(() => secret.writeTo(undefined, () => undefined), ArgumentException).parameterName);
    Assert.areEqual("stream", Assert.throws(() => secret.writeTo(Readable.from([]), () => undefined), ArgumentException).parameterName);
  }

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
}
