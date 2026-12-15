/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WindowStorageRecord } from "../../src/services/window-storage-record.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";

@TestClass
export class WindowStorageRecordTests {
  private static readonly LOST: string =
    "The window's page asked again for the localStorage keys it had already taken from file://, so its localStorage didn't keep what it had stored, or couldn't be read.";

  @TestMethod
  public async logsOnceARunThatAProfileWhosePageAlreadyHadItsKeysLostThem(): Promise<void> {
    const store = new FakeDeviceFileStore();
    const logged: string[] = [];
    const existing = new WindowStorageRecord(store, t => logged.push(t));
    await existing.keepAsync();
    await existing.keepAsync();

    const losing = new WindowStorageRecord(store, t => logged.push(t));
    await losing.checkAsync();
    await losing.checkAsync();
    await losing.keepAsync();

    Assert.areEqual(JSON.stringify([WindowStorageRecordTests.LOST]), JSON.stringify(logged));
    Assert.areEqual(JSON.stringify([{ isKept: true }]), JSON.stringify(store.writes));
  }

  @TestMethod
  public async logsNothingInTheFirstStartOfAProfileEvenWhenItsWindowsAskTogether(): Promise<void> {
    const store = new FakeDeviceFileStore();
    const logged: string[] = [];
    const record = new WindowStorageRecord(store, t => logged.push(t));

    await Promise.all([record.checkAsync(), record.checkAsync(), record.keepAsync(), record.checkAsync()]);

    Assert.areEqual(JSON.stringify([[], [{ isKept: true }], 1]), JSON.stringify([logged, store.writes, store.reads]));
  }

  @TestMethod
  public async logsAWindowThatLostItsKeysAfterAnotherWindowOfTheSameRunKeptThem(): Promise<void> {
    const logged: string[] = [];
    const record = new WindowStorageRecord(new FakeDeviceFileStore(), t => logged.push(t));

    await record.keepAsync();
    await record.checkAsync();

    Assert.areEqual(JSON.stringify([WindowStorageRecordTests.LOST]), JSON.stringify(logged));
  }

  @TestMethod
  public async logsOnceThatAProfileLostItsKeysLaterInItsFirstRun(): Promise<void> {
    const logged: string[] = [];
    const record = new WindowStorageRecord(new FakeDeviceFileStore(), t => logged.push(t));

    await record.checkAsync();
    await record.keepAsync();
    await Promise.all([record.checkAsync(), record.checkAsync()]);
    await record.checkAsync();

    Assert.areEqual(JSON.stringify([WindowStorageRecordTests.LOST]), JSON.stringify(logged));
  }

  @TestMethod
  public async logsWhyTheRecordCannotBeReadOrWrittenAndReportsNoLoss(): Promise<void> {
    const store = new FakeDeviceFileStore();
    store.readFailure = new Error("Not JSON.");
    store.writeFailure = new Error("The disk is full.");
    const logged: string[] = [];
    const record = new WindowStorageRecord(store, t => logged.push(t));

    await record.checkAsync();
    await record.keepAsync();

    Assert.areEqual(JSON.stringify([
      "The record that the window's page stored its localStorage couldn't be read, so a lost localStorage isn't noticed in this run: Error: Not JSON.",
      "The record that the window's page stored its localStorage couldn't be written: Error: The disk is full."
    ]), JSON.stringify(logged));
  }
}
