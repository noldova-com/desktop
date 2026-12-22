/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IAppUpdates } from "@noldova/desktop.runtime";
import { FakeAppUpdates } from "@noldova/desktop.runtime/testing";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { type FakeMember, FakeMembersFixture } from "../../fixtures/fake-members.fixture.js";
import { FakeRaisersFixture } from "../../fixtures/fake-raisers.fixture.js";

@TestClass
export class FakeAppUpdatesTests {
  private static readonly MEMBERS: Readonly<Record<keyof IAppUpdates, FakeMember<IAppUpdates>>> = {
    isPreparing: ["property", t => t.isPreparing],
    onChanged: ["registered", t => t.onChanged(() => undefined)]
  };

  @TestMethod
  public async standsInForEveryMemberOfTheInterface(): Promise<void> {
    Assert.areEqual(FakeMembersFixture.expected(FakeAppUpdatesTests.MEMBERS), await FakeMembersFixture.observeAsync<IAppUpdates>(() => new FakeAppUpdates(), FakeAppUpdatesTests.MEMBERS));
  }

  @TestMethod
  public raisesAChangeUntilTheListenersDisposerRuns(): void {
    const updates = new FakeAppUpdates();
    let heard = 0;
    const stop = updates.onChanged(() => heard++);

    updates.raiseChanged();
    stop();
    updates.raiseChanged();

    Assert.areEqual(1, heard);
  }

  @TestMethod
  public skipsARemovedListenerAndKeepsAThrownErrorWithoutStoppingTheRest(): void {
    const updates = new FakeAppUpdates();

    const heard = FakeRaisersFixture.heard(listener => updates.onChanged(listener), () => updates.raiseChanged());

    Assert.areEqual("third|fourth", heard);
    Assert.isTrue(updates.errors.length === 1 && updates.errors[0] === FakeRaisersFixture.FAILURE);
  }
}
