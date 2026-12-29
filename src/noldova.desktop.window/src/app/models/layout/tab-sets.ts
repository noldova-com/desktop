/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { TabSetColor } from "../../enums/tab-set-color.js";
import type { Layout } from "./layout.js";
import type { Tab } from "./tab.js";
import type { TabGroup } from "./tab-group.js";
import { TabSet } from "./tab-set.js";

export class TabSets {
  public static readonly empty: TabSets = new TabSets([]);

  public readonly sets: readonly TabSet[];

  public constructor(sets: readonly TabSet[]) {
    this.sets = [...sets];
  }

  public static paneOf(set: TabSet, layout: Layout): TabGroup | null {
    const count = (group: TabGroup): number => group.tabs.filter(t => set.has(t)).length;
    const most = [...layout.documentGroups].sort((a, b) => count(b) - count(a)).at(0);
    return Object.isUndefined(most) || count(most) === 0 ? null : most;
  }

  public find(id: string): TabSet | null {
    return this.sets.find(t => t.id === id) ?? null;
  }

  public of(tab: Tab | null | undefined): TabSet | null {
    return this.sets.find(t => !Object.isUndefined(tab) && t.has(tab)) ?? null;
  }

  public nextColor(): TabSetColor {
    const count = (color: TabSetColor): number => this.sets.filter(t => t.color === color).length;
    return Object.values(TabSetColor).reduce((least, t) => count(t) < count(least) ? t : least);
  }

  public with(set: TabSet): TabSets {
    return this.sets.some(t => t.id === set.id) ? new TabSets(this.sets.map(t => t.id === set.id ? set : t)) : new TabSets([...this.sets, set]);
  }

  public changed(id: string, change: (set: TabSet) => TabSet): TabSets {
    return new TabSets(this.sets.map(t => t.id === id ? change(t) : t));
  }

  public without(id: string): TabSets {
    return new TabSets(this.sets.filter(t => t.id !== id));
  }

  public assign(tabs: readonly Tab[], id: string | null): TabSets {
    const keys = tabs.map(t => t.key);
    return new TabSets(this.sets.map(t => {
      const others = t.keys.filter(u => !keys.includes(u));
      return t.withKeys(t.id === id ? [...others, ...keys] : others);
    }));
  }

  public assignByPlace(tab: Tab, layout: Layout): TabSets {
    const group = layout.groupOf(tab);
    const index = group?.tabs.findIndex(t => t.equals(tab)) ?? -1;
    const [before, after] = [group?.tabs[index - 1] ?? null, group?.tabs[index + 1] ?? null].map(t => this.of(t));
    const own = this.of(tab);
    if (!Object.isNullOrUndefined(before) && before === after)
      return this.assign([tab], before.id);
    return Object.isNull(own) || own.keys.length === 1 || before === own || after === own ? this : this.assign([tab], null);
  }

  public shownIn(layout: Layout): TabSets {
    const keys = new Set(layout.documentGroups.flatMap(t => t.tabs).map(t => t.key));
    const shown = this.sets.map(t => t.withKeys(t.keys.filter(u => keys.has(u)))).filter(t => t.keys.length > 0);
    return this.isSame(shown) ? this : new TabSets(shown);
  }

  public outsideOf(tabs: readonly Tab[], index: number): number {
    const set = this.of(tabs[index]);
    return Object.isNull(set) || set !== this.of(tabs[index - 1]) ? index : tabs.findIndex(t => set.has(t));
  }

  public settle(from: Layout, to: Layout): readonly [Layout, TabSets] {
    if (this.sets.length === 0)
      return [to, this];
    let layout = to;
    const sets: TabSet[] = [];
    for (const set of this.sets) {
      const pane = TabSets.paneOf(set, layout);
      if (Object.isNull(pane))
        continue;
      const settled = set.withKeys(this.membersIn(set, pane, from).map(t => t.key));
      sets.push(settled);
      layout = layout.withOrder(pane.id, TabSets.gather(settled, pane));
    }
    return [layout, this.isSame(sets) ? this : new TabSets(sets)];
  }

  public toJson(): readonly JsonObject[] {
    return this.sets.map(t => t.toJson());
  }

  private static gather(set: TabSet, pane: TabGroup): readonly Tab[] {
    const first = pane.tabs.findIndex(t => set.has(t));
    return [...pane.tabs.slice(0, first), ...pane.tabs.filter(t => set.has(t)), ...pane.tabs.slice(first).filter(t => !set.has(t))];
  }

  private isSame(sets: readonly TabSet[]): boolean {
    return sets.length === this.sets.length && sets.every((t, index) => t === this.sets[index]);
  }

  private membersIn(set: TabSet, pane: TabGroup, from: Layout): readonly Tab[] {
    const first = pane.tabs.findIndex(t => set.has(t));
    const last = pane.tabs.findLastIndex(t => set.has(t));
    return pane.tabs.filter((t, index) => set.has(t) || (index > first && index < last && Object.isNull(this.of(t)) && !from.isOpen(t)));
  }
}
