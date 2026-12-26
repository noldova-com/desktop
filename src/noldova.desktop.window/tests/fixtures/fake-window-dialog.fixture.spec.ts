/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWindowDialog } from "@noldova/desktop.window";

import { FakeMember } from "../models/fake-member";
import { FakeMembersFixture } from "./fake-members.fixture";
import { FakeWindowDialog } from "./fake-window-dialog.fixture";

const MEMBERS: Readonly<Record<keyof IWindowDialog<unknown>, FakeMember<IWindowDialog<unknown>>>> = {
  close: FakeMember.told(t => t.close()),
  componentRef: FakeMember.property(t => t.componentRef),
  closed: FakeMember.property(t => t.closed)
};

describe("FakeWindowDialog", () => {
  FakeMembersFixture.check<IWindowDialog<unknown>>(() => new FakeWindowDialog<unknown>(), MEMBERS);
});
