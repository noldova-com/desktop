/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TabDropTarget } from "../../../../src/app/models/layout/tab-drop-target";
import { TabPairDropTarget } from "../../../../src/app/models/layout/tab-pair-drop-target";
import { LayoutFixture } from "../../../fixtures/layout.fixture";

describe("TabPairDropTarget", () => {
  const { plan, todo } = LayoutFixture;

  it("equals a target for the same partner only, and stands before no tab", () => {
    const target = new TabPairDropTarget(0, 1, plan);

    expect([target.equals(new TabPairDropTarget(0, 1, plan)), target.equals(new TabPairDropTarget(0, 1, todo)), target.equals(new TabDropTarget(0, 1, null)), target.equals(null),
      new TabDropTarget(0, 1, null).equals(target)]).toEqual([true, false, false, false, false]);
    expect([target.isAt(), new TabDropTarget(0, 1).isAt(0, 1), new TabDropTarget(0, 1).isAt(0, 2), new TabDropTarget(0, 1).isAt(1, 1)]).toEqual([false, true, false, false]);
  });
});
