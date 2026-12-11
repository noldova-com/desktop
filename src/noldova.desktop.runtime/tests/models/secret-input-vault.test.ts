/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PassThrough, Readable } from "node:stream";
import { text } from "node:stream/consumers";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { SecretInput } from "@noldova/desktop.runtime";

import { SecretInputVault } from "../../src/models/secret-input-vault.js";

@TestClass
export class SecretInputVaultTests {
  private static readonly VALUE: string = "sk-test-0123";

  @TestMethod
  public givesASecretInputsValueOnce(): void {
    const secret = new SecretInput(SecretInputVaultTests.VALUE);

    const first = SecretInputVault.take(secret);
    const second = SecretInputVault.take(secret);

    Assert.areEqual(SecretInputVaultTests.VALUE, first);
    Assert.isNull(second);
  }

  @TestMethod
  public async writesTheValueAndALineBreakAndEndsTheStream(): Promise<void> {
    const stream = new PassThrough();
    const errors: Error[] = [];

    SecretInputVault.write(SecretInputVaultTests.VALUE, stream, t => errors.push(t));
    const written = await text(stream);

    Assert.areEqual(`${SecretInputVaultTests.VALUE}\n`, written);
    Assert.isTrue(stream.writableEnded);
    Assert.areEqual(0, errors.length);
  }

  @TestMethod
  public reportsTheStreamsError(): void {
    const stream = new PassThrough();
    const errors: Error[] = [];
    const broken = new Error("EPIPE");
    SecretInputVault.write(SecretInputVaultTests.VALUE, stream, t => errors.push(t));

    stream.emit("error", broken);

    Assert.areEqual(broken, errors[0]);
  }

  @TestMethod
  public refusesAStreamThatIsNotWritable(): void {
    for (const stream of [null, undefined, Readable.from([])])
      Assert.areEqual("stream",
        Assert.throws(() => SecretInputVault.write(SecretInputVaultTests.VALUE, stream, () => undefined), ArgumentException).parameterName);
  }

  @TestMethod
  public async deliversTheValueToAStartStillWanted(): Promise<void> {
    const stream = new PassThrough();

    SecretInputVault.deliver(SecretInputVaultTests.VALUE, stream, true, () => undefined);
    const written = await text(stream);

    Assert.areEqual(`${SecretInputVaultTests.VALUE}\n`, written);
  }

  @TestMethod
  public closesTheStreamUnwrittenForAStartNoLongerWanted(): void {
    const stream = new PassThrough();
    const chunks: unknown[] = [];
    stream.on("data", t => chunks.push(t));

    SecretInputVault.deliver(SecretInputVaultTests.VALUE, stream, false, () => undefined);

    Assert.isTrue(stream.destroyed);
    Assert.areEqual(0, chunks.length);
  }

  @TestMethod
  public closesNothingWithoutAStream(): void {
    for (const stream of [null, undefined])
      Assert.doesNotThrow(() => SecretInputVault.close(stream));
  }
}
