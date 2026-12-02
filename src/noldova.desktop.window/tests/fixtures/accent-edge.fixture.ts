/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { Tab } from "../../src/app/models/layout/tab";
import type { AccentEdgeService } from "../../src/app/services/accent-edge.service";
import type { LayoutService } from "../../src/app/services/layout.service";
import { AccentEdgeReadingFixture } from "./accent-edge-reading.fixture";

export class AccentEdgeFixture {
  private readonly layout: LayoutService;
  private readonly accents: AccentEdgeService;

  public constructor(layout: LayoutService, accents: AccentEdgeService) {
    this.layout = layout;
    this.accents = accents;
  }

  public read(tab: Tab): AccentEdgeReadingFixture | null {
    const group = this.layout.layout().groupOf(tab);
    return Object.isNull(group) ? null : new AccentEdgeReadingFixture(this.accents.sidesOf(group), this.accents.reachOf(group));
  }

  public readActive(tab: Tab): AccentEdgeReadingFixture | null {
    this.layout.activate(tab);
    return this.read(tab);
  }
}
