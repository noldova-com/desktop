/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TabSetColor } from "../../../../src/app/enums/tab-set-color";
import { Layout } from "../../../../src/app/models/layout/layout";
import { TabDropTarget } from "../../../../src/app/models/layout/tab-drop-target";
import { TabPairDropTarget } from "../../../../src/app/models/layout/tab-pair-drop-target";
import { TabSet } from "../../../../src/app/models/layout/tab-set";
import { TabSets } from "../../../../src/app/models/layout/tab-sets";
import { LayoutFixture } from "../../../fixtures/layout.fixture";

describe("TabPairDropTarget", () => {
  const { plan, todo } = LayoutFixture;

  it("equals a target for the same partner only, and stands before no tab", () => {
    const target = new TabPairDropTarget(0, 1, plan);

    expect([target.equals(new TabPairDropTarget(0, 1, plan)), target.equals(new TabPairDropTarget(0, 1, todo)), target.equals(new TabDropTarget(0, 1, null)), target.equals(null),
      new TabDropTarget(0, 1, null).equals(target)]).toEqual([true, false, false, false, false]);
    expect([target.isAt(), new TabDropTarget(0, 1).isAt(0, 1), new TabDropTarget(0, 1).isAt(0, 2), new TabDropTarget(0, 1).isAt(1, 1)]).toEqual([false, true, false, false]);
  });

  it("follows its partner, joins the group the partner has by now, and stands at its place alone once the partner is gone", () => {
    const from = [plan, todo].reduce((layout, t) => layout.openDocument(t), Layout.createDefault(LayoutFixture.createRegistry()));
    const target = new TabPairDropTarget(0, 2, todo);
    const sets = TabSets.empty.with(new TabSet("trip", "Trip", TabSetColor.Red, false, [todo.key]));
    const alone = target.follow(from, from.close(todo), TabSets.empty);

    expect(target.follow(from, from.close(plan), TabSets.empty)).toEqual(new TabPairDropTarget(0, 1, todo));
    expect(target.follow(from, from, sets)).toEqual(new TabDropTarget(0, 2, "trip"));
    expect([alone, alone instanceof TabPairDropTarget]).toEqual([new TabDropTarget(0, 1, null), false]);
    expect(new TabPairDropTarget(9, 1, todo).follow(from, from, sets)).toBeNull();
  });
});
