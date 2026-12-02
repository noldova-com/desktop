/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { AccentEdgeReach } from "../../src/app/enums/accent-edge-reach";
import type { AccentEdgeSide } from "../../src/app/enums/accent-edge-side";

export class AccentEdgeReadingFixture {
  public readonly sides: readonly AccentEdgeSide[];
  public readonly reach: AccentEdgeReach;

  public constructor(sides: readonly AccentEdgeSide[], reach: AccentEdgeReach) {
    this.sides = sides;
    this.reach = reach;
  }
}
