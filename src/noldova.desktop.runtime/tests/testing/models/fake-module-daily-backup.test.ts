/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import type { IModuleDailyBackup } from "@noldova/desktop.runtime";
import { FakeModuleDailyBackup } from "@noldova/desktop.runtime/testing";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BackupRepairFixture } from "../../fixtures/backup-repair.fixture.js";
import { type FakeMember, FakeMembersFixture } from "../../fixtures/fake-members.fixture.js";
import { FakeRaisersFixture } from "../../fixtures/fake-raisers.fixture.js";

@TestClass
export class FakeModuleDailyBackupTests {
  private static readonly MEMBERS: Readonly<Record<keyof IModuleDailyBackup, FakeMember<IModuleDailyBackup>>> = {
    turn: ["told", t => t.turn(true)],
    repairWith: ["told", t => t.repairWith(new BackupRepairFixture(String.empty))],
    readStatusAsync: ["answered", t => t.readStatusAsync()],
    letGoAsync: ["answered", t => t.letGoAsync([])],
    onChanged: ["registered", t => t.onChanged(() => undefined)]
  };

  @TestMethod
  public async standsInForEveryMemberOfTheInterface(): Promise<void> {
    Assert.areEqual(FakeMembersFixture.expected(FakeModuleDailyBackupTests.MEMBERS),
      await FakeMembersFixture.observeAsync<IModuleDailyBackup>(() => new FakeModuleDailyBackup(), FakeModuleDailyBackupTests.MEMBERS));
  }

  @TestMethod
  public skipsARemovedListenerAndKeepsAThrownErrorWithoutStoppingTheRest(): void {
    const daily = new FakeModuleDailyBackup();

    const heard = FakeRaisersFixture.heard(listener => daily.onChanged(listener), () => daily.raiseChanged());

    Assert.areEqual("third|fourth", heard);
    Assert.isTrue(daily.errors.length === 1 && daily.errors[0] === FakeRaisersFixture.FAILURE);
  }
}
