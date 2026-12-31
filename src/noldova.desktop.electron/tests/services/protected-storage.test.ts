/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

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

    const answers = [await storage.isProtectedInTimeAsync(), await storage.isProtectedInTimeAsync()];
    keyring.resolve(true);
    await Condition.waitAsync(() => host.probes === 1);
    answers.push(await storage.isProtectedInTimeAsync());

    Assert.areEqual("false,false,true", answers.join(","));
  }

  @TestMethod
  public async waitsForAnAnswerThatComesAfterTheLimitWhenAskedWithoutOne(): Promise<void> {
    const host = new FakeSecretStorageHost();
    const keyring = Promise.withResolvers<boolean>();
    host.answer = keyring.promise;
    const storage = new ProtectedStorage(host, "darwin", 1);

    const waiting = storage.isProtectedAsync();
    const inTime = await storage.isProtectedInTimeAsync();
    keyring.resolve(true);

    Assert.areEqual("false,true", [inTime, await waiting].join(","));
    Assert.areEqual(1, host.probes);
  }

  @TestMethod
  public async asksTheKeyringOnceForAllWhoWaitForItsAnswer(): Promise<void> {
    const host = new FakeSecretStorageHost();
    const keyring = Promise.withResolvers<boolean>();
    host.answer = keyring.promise;
    const storage = new ProtectedStorage(host, "darwin");

    const asked = [storage.isProtectedInTimeAsync(), storage.isProtectedInTimeAsync()];
    keyring.resolve(true);
    const answers = await Promise.all(asked);

    Assert.areEqual("true,true", answers.join(","));
    Assert.areEqual(1, host.probes);
  }

  @TestMethod
  @TestData("linux", "basic_text", false, true)
  @TestData("linux", "unknown", false, true)
  @TestData("linux", "basic_text", true, false)
  @TestData("linux", "gnome_libsecret", true, false)
  @TestData("darwin", "unknown", true, true)
  public async goesByTheKeyTheEngineUsesAndNotByTheBackendsName(platform: string, backend: string, hasFixedKey: boolean, isProtected: boolean): Promise<void> {
    const host = new FakeSecretStorageHost();
    host.backend = backend;
    host.hasFixedKey = hasFixedKey;

    Assert.areEqual(isProtected, await new ProtectedStorage(host, platform).isProtectedAsync());
  }

  @TestMethod
  public async refusesWhenTheSystemFailsToSayWhetherItCanEncrypt(): Promise<void> {
    const host = new FakeSecretStorageHost();
    host.answer = Promise.reject(new Error("The app isn't ready."));

    Assert.isFalse(await new ProtectedStorage(host, "win32").isProtectedInTimeAsync());
  }

  @TestMethod
  @TestData("protects", "true,false")
  @TestData("protects nothing", "false,true")
  @TestData("can't encrypt", "false,true")
  @TestData("doesn't answer in time", "false,false")
  @TestData("fails to say whether it can encrypt", "false,false")
  @TestData("fails to encrypt", "false,false")
  public async tellsASystemThatProtectsNothingFromOneThatIsLateOrFails(way: string, expected: string): Promise<void> {
    const host = new FakeSecretStorageHost();
    host.hasFixedKey = way === "protects nothing";
    host.isAvailable = way !== "can't encrypt";
    host.encryptFailure = way === "fails to encrypt" ? new Error("The keyring is gone.") : null;
    if (way === "fails to say whether it can encrypt")
      host.answer = Promise.reject(new Error("The app isn't ready."));
    if (way === "doesn't answer in time")
      host.answer = Promise.withResolvers<boolean>().promise;
    const storage = new ProtectedStorage(host, "linux", 1);

    Assert.areEqual(expected, [await storage.isProtectedInTimeAsync(), await storage.isUnprotectedInTimeAsync()].join(","));
  }
}
