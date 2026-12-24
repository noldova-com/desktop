/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeSecretStorageHost } from "../fixtures/fake-secret-storage-host.fixture.js";
import { ProtectedStorage } from "../../src/services/protected-storage.js";

@TestClass
export class ProtectedStorageTests {
  @TestMethod
  public async refusesOnceTheKeyringHasntAnsweredInTimeThenAtOnceAndWorksAgainAfterItsAnswer(): Promise<void> {
    const host = new FakeSecretStorageHost();
    const keyring = Promise.withResolvers<boolean>();
    host.answer = keyring.promise;
    const storage = new ProtectedStorage(host, "darwin", 1);

    const answers = [await storage.isProtectedAsync(), await storage.isProtectedAsync()];
    keyring.resolve(true);
    await Condition.waitAsync(() => host.probes === 1);
    answers.push(await storage.isProtectedAsync());

    Assert.areEqual("false,false,true", answers.join(","));
  }

  @TestMethod
  public async asksTheKeyringOnceForAllWhoWaitForItsAnswer(): Promise<void> {
    const host = new FakeSecretStorageHost();
    const keyring = Promise.withResolvers<boolean>();
    host.answer = keyring.promise;
    const storage = new ProtectedStorage(host, "darwin");

    const asked = [storage.isProtectedAsync(), storage.isProtectedAsync()];
    keyring.resolve(true);
    const answers = await Promise.all(asked);

    Assert.areEqual("true,true", answers.join(","));
    Assert.areEqual(1, host.probes);
  }

  @TestMethod
  public async refusesWhenTheSystemFailsToSayWhetherItCanEncrypt(): Promise<void> {
    const host = new FakeSecretStorageHost();
    host.answer = Promise.reject(new Error("The app isn't ready."));

    Assert.isFalse(await new ProtectedStorage(host, "win32").isProtectedAsync());
  }
}
