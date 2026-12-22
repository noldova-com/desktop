/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IModuleTrash } from "@noldova/desktop.runtime";
import { FakeModuleTrash } from "@noldova/desktop.runtime/testing";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { type FakeMember, FakeMembersFixture } from "../../fixtures/fake-members.fixture.js";

@TestClass
export class FakeModuleTrashTests {
  private static readonly MEMBERS: Readonly<Record<keyof IModuleTrash, FakeMember<IModuleTrash>>> = {
    moveAsync: ["answered", t => t.moveAsync("/data/notes", "draft.txt")]
  };

  @TestMethod
  public async standsInForEveryMemberOfTheInterface(): Promise<void> {
    Assert.areEqual(FakeMembersFixture.expected(FakeModuleTrashTests.MEMBERS), await FakeMembersFixture.observeAsync<IModuleTrash>(() => new FakeModuleTrash(), FakeModuleTrashTests.MEMBERS));
  }
}
