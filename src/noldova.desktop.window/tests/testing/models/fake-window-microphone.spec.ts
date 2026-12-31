/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWindowMicrophone } from "@noldova/desktop.window";
import { FakeWindowMicrophone } from "@noldova/desktop.window/testing";

import { FakeMembersFixture } from "../../fixtures/fake-members.fixture";
import { FakeMember } from "../../models/fake-member";

const MEMBERS: Readonly<Record<keyof IWindowMicrophone, FakeMember<IWindowMicrophone>>> = {
  state: FakeMember.property(t => t.state),
  loudness: FakeMember.property(t => t.loudness),
  placeButton: FakeMember.tracked(t => t.placeButton(document.createElement("button"))),
  stop: FakeMember.told(t => t.stop())
};

describe("FakeWindowMicrophone", () => {
  FakeMembersFixture.check<IWindowMicrophone>(() => new FakeWindowMicrophone(), MEMBERS);
});
