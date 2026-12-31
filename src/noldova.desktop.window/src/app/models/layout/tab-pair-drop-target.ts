/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DropTarget } from "./drop-target.js";
import type { Layout } from "./layout.js";
import type { Tab } from "./tab.js";
import { TabDropTarget } from "./tab-drop-target.js";
import type { TabSets } from "./tab-sets.js";

export class TabPairDropTarget extends TabDropTarget {
  public readonly partner: Tab;

  public constructor(groupId: number, index: number, partner: Tab) {
    super(groupId, index, null);

    this.partner = partner;
  }

  public override follow(from: Layout, to: Layout, sets: TabSets): TabDropTarget | null {
    const index = to.group(this.groupId)?.tabs.findIndex(t => t.equals(this.partner)) ?? -1;
    if (index < 0)
      return super.follow(from, to, sets);
    const set = sets.of(this.partner);
    return Object.isNull(set) ? new TabPairDropTarget(this.groupId, index + 1, this.partner) : new TabDropTarget(this.groupId, index + 1, set.id);
  }

  public override equals(other: DropTarget | null): boolean {
    return other instanceof TabPairDropTarget && other.partner.equals(this.partner);
  }

  public override isAt(): boolean {
    return false;
  }
}
