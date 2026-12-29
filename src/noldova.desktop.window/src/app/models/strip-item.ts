/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { Tab } from "./layout/tab.js";
import type { TabGroup } from "./layout/tab-group.js";
import type { TabSet } from "./layout/tab-set.js";
import type { TabSets } from "./layout/tab-sets.js";

export class StripItem {
  public readonly key: string;
  public readonly set: TabSet | null;
  public readonly tab: Tab | null;
  public readonly index: number;
  public readonly isSetEnd: boolean;

  private constructor(key: string, set: TabSet | null, tab: Tab | null, index: number, isSetEnd: boolean) {
    this.key = key;
    this.set = set;
    this.tab = tab;
    this.index = index;
    this.isSetEnd = isSetEnd;
  }

  public static of(group: TabGroup, sets: TabSets): readonly StripItem[] {
    const shown = group.tabs.map((tab, index) => ({ tab, index, set: sets.of(tab) })).filter(t => Object.isNull(t.set) || !t.set.isFolded || t.tab.equals(group.active));
    const heads = new Set<string>();
    return group.tabs.flatMap((tab, index) => {
      const set = sets.of(tab);
      const isShown = shown.some(t => t.index === index);
      const isHead = !Object.isNull(set) && !heads.has(set.id);
      if (isHead)
        heads.add(set.id);
      const last = shown.findLast(t => t.set === set)?.index ?? -1;
      return [
        ...isHead ? [new StripItem(set.id, set, null, index, last < 0)] : [],
        ...isShown ? [new StripItem(tab.key, set, tab, index, !Object.isNull(set) && last === index)] : []
      ];
    });
  }

  public get startAnchor(): string | null {
    return Object.isNull(this.set) || !Object.isNull(this.tab) ? null : `--nol-tab-set-${this.set.id}-start`;
  }

  public get endAnchor(): string | null {
    return Object.isNull(this.set) || !this.isSetEnd ? null : `--nol-tab-set-${this.set.id}-end`;
  }

  public get anchors(): string | null {
    const names = [this.startAnchor, this.endAnchor].filter(t => !Object.isNull(t));
    return names.length === 0 ? null : names.join(", ");
  }
}
