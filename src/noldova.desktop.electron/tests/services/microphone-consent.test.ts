/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { MicrophoneConsent } from "../../src/services/microphone-consent.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";

@TestClass
export class MicrophoneConsentTests {
  @TestMethod
  public async isGivenOnlyForTheModuleItWasGivenTo(): Promise<void> {
    const kept: (JsonObject | null)[] = [{ receiver: "recorder" }, { receiver: "notes" }, null];
    const given: boolean[] = [];
    const logs: string[] = [];

    for (const saved of kept) {
      const store = new FakeDeviceFileStore();
      store.kept = saved;
      const consent = new MicrophoneConsent(store, "recorder", t => logs.push(t));
      Assert.isFalse(consent.isGiven);
      await consent.readAsync();
      given.push(consent.isGiven);
    }

    Assert.areEqual("true,false,false", given.join(","));
    Assert.areEqual(0, logs.length);
  }

  @TestMethod
  public async staysOffAndSaysSoWhenItsFileCannotBeRead(): Promise<void> {
    const unreadable = new FakeDeviceFileStore();
    unreadable.readFailure = new Error("The disk is gone.");
    const wrong = new FakeDeviceFileStore();
    wrong.kept = { receiver: true };

    for (const store of [unreadable, wrong]) {
      const logs: string[] = [];
      const consent = new MicrophoneConsent(store, "recorder", t => logs.push(t));
      await consent.readAsync();

      Assert.isFalse(consent.isGiven);
      Assert.areEqual(1, logs.length);
      Assert.isTrue(logs[0]?.startsWith("Whether the microphone may be used could not be read, so it stays off: ") === true, logs[0]);
    }
  }
}
