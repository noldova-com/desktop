/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DropTarget } from "./drop-target.js";
import type { Tab } from "./tab.js";
import { TabDropTarget } from "./tab-drop-target.js";

export class TabPairDropTarget extends TabDropTarget {
  public readonly partner: Tab;

  public constructor(groupId: number, index: number, partner: Tab) {
    super(groupId, index, null);

    this.partner = partner;
  }

  public override equals(other: DropTarget | null): boolean {
    return other instanceof TabPairDropTarget && other.partner.equals(this.partner);
  }

  public override isAt(): boolean {
    return false;
  }
}
