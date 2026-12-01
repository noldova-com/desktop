/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { AccentEdgeReach } from "../../enums/accent-edge-reach.js";
import type { AccentEdgeSide } from "../../enums/accent-edge-side.js";
import type { Tab } from "./tab.js";

export class AccentEdge {
  public readonly id: number;
  public readonly tab: Tab;
  public readonly groupId: number;
  public readonly sides: readonly AccentEdgeSide[];
  public readonly reach: AccentEdgeReach;

  public constructor(id: number, tab: Tab, groupId: number, sides: readonly AccentEdgeSide[], reach: AccentEdgeReach) {
    this.id = id;
    this.tab = tab;
    this.groupId = groupId;
    this.sides = sides;
    this.reach = reach;
  }
}
