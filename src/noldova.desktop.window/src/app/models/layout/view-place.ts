/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DockSide } from "../../enums/dock-side.js";
import type { Layout } from "./layout.js";
import type { TabGroup } from "./tab-group.js";

export class ViewPlace {
  public readonly name: string;
  public readonly groupId: number;
  public readonly side: DockSide | null;

  public constructor(name: string, groupId: number, side: DockSide | null) {
    this.name = name;
    this.groupId = groupId;
    this.side = side;
  }

  public groupIn(layout: Layout): TabGroup | null {
    const group = layout.group(this.groupId);
    return Object.isNull(group) || layout.sideOf(group.id) !== this.side ? null : group;
  }
}
