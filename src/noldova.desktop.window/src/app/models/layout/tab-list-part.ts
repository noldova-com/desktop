/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../../resources.js";
import type { Bounds } from "./bounds.js";
import type { GroupFrame } from "./group-frame.js";
import type { TabGroup } from "./tab-group.js";

export class TabListPart {
  public readonly group: TabGroup;
  public readonly title: string | null;

  private constructor(group: TabGroup, title: string | null) {
    this.group = group;
    this.title = title;
  }

  public static of(frames: readonly GroupFrame[], area: Bounds): readonly TabListPart[] {
    const ordered = [...frames].sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
    const titles = TabListPart.titlesOf(ordered.map(t => t.bounds), area);
    return ordered.map((t, index) => new TabListPart(t.group, titles?.[index] ?? (ordered.length < 2 ? null : Resources.formatPane(index + 1))));
  }

  private static titlesOf(bounds: readonly Bounds[], area: Bounds): readonly string[] | null {
    const [first, second] = bounds;
    if (bounds.length === 2 && !Object.isUndefined(first) && !Object.isUndefined(second))
      return first.y === second.y ? Resources.panesBeside : Resources.panesStacked;
    const isCorner = bounds.length === 4 && bounds.filter(t => t.y === area.y).length === 2 && bounds.filter(t => t.x === area.x).length === 2;
    return isCorner ? Resources.panePlaces : null;
  }
}
