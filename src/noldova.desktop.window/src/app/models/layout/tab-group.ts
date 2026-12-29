/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../../../resources.js";
import type { DockSide } from "../../enums/dock-side.js";
import type { PanelEdge } from "../../enums/panel-edge.js";
import type { SplitAxis } from "../../enums/split-axis.js";
import type { Bounds } from "./bounds.js";
import { GroupFrame } from "./group-frame.js";
import type { LayoutMetrics } from "./layout-metrics.js";
import { LayoutNode } from "./layout.node.js";
import { SplitNode } from "./split.node.js";
import type { Tab } from "./tab.js";
import type { ViewRegistry } from "./view-registry.js";

export class TabGroup extends LayoutNode {
  public readonly tabs: readonly Tab[];
  public readonly active: Tab | null;
  public readonly preview: Tab | null;
  public readonly recent: readonly Tab[];

  public constructor(id: number, tabs: readonly Tab[], active: Tab | null, preview: Tab | null = null, recent: readonly Tab[] = []) {
    super(id);
    if (new Set(tabs.map(t => t.key)).size !== tabs.length)
      throw new ArgumentException(Resources.repeatedTab, Resources.tabsParameterName);
    if (!tabs.every(t => this.accepts(t)))
      throw new ArgumentException(Resources.documentOutsideDocuments, Resources.tabsParameterName);
    if (tabs.length === 0 && !this.isDocuments)
      throw new ArgumentException(Resources.emptyViewGroup, Resources.tabsParameterName);
    const current = tabs.find(t => t.equals(active));
    if (Object.isUndefined(current) !== (tabs.length === 0))
      throw new ArgumentException(Resources.inactiveTab, Resources.activeParameterName);
    const previewed = tabs.find(t => t.equals(preview));
    if (!Object.isNull(preview) && Object.isUndefined(previewed))
      throw new ArgumentException(Resources.previewOutsideGroup, Resources.previewParameterName);

    this.tabs = [...tabs];
    this.active = current ?? null;
    this.preview = previewed ?? null;
    const earlier = recent.flatMap(t => this.tabs.filter(u => u.equals(t) && !u.equals(this.active)));
    this.recent = Object.isNull(this.active) ? [] : [this.active, ...earlier.filter((t, i) => earlier.findIndex(u => u.equals(t)) === i)];
  }

  public get isDocuments(): boolean {
    return false;
  }

  public override get groups(): readonly TabGroup[] {
    return [this];
  }

  public override get nodeIds(): readonly number[] {
    return [this.id];
  }

  public override get cornerGroup(): TabGroup {
    return this;
  }

  public accepts(tab: Tab): boolean {
    return tab.isMovable;
  }

  public has(tab: Tab): boolean {
    return this.tabs.some(t => t.equals(tab));
  }

  public insert(tab: Tab, index: number): TabGroup {
    if (!this.accepts(tab))
      throw new ArgumentException(Resources.documentOutsideDocuments, Resources.tabParameterName);
    const current = this.tabs.findIndex(t => t.equals(tab));
    const others = this.tabs.filter(t => !t.equals(tab));
    const at = Math.max(0, Math.min(others.length, current >= 0 && current < index ? index - 1 : index));
    if (at === current && tab.equals(this.active) && !tab.equals(this.preview))
      return this;
    return this.copy([...others.slice(0, at), tab, ...others.slice(at)], tab, tab.equals(this.preview) ? null : this.preview);
  }

  public append(tab: Tab, isPreview: boolean): TabGroup {
    return this.copy([...this.tabs, tab], this.active ?? tab, isPreview && Object.isNull(this.preview) ? tab : this.preview);
  }

  public add(tab: Tab, index: number, isPreview: boolean): TabGroup {
    if (!this.accepts(tab))
      throw new ArgumentException(Resources.documentOutsideDocuments, Resources.tabParameterName);
    const replaces = isPreview && !Object.isNull(this.preview) && !this.preview.equals(this.active);
    const tabs = replaces ? this.tabs.map(t => t.equals(this.preview) ? tab : t) : [...this.tabs.slice(0, index), tab, ...this.tabs.slice(index)];
    return this.copy(tabs, this.active ?? tab, isPreview ? tab : this.preview);
  }

  public openPreview(tab: Tab, index: number = this.tabs.length): TabGroup {
    if (this.has(tab))
      return this.activate(tab);
    if (!this.accepts(tab))
      throw new ArgumentException(Resources.documentOutsideDocuments, Resources.tabParameterName);
    const replaced = Object.isNull(this.preview) ? [...this.tabs.slice(0, index), tab, ...this.tabs.slice(index)] : this.tabs.map(t => t.equals(this.preview) ? tab : t);
    return this.copy(replaced, tab, tab);
  }

  public keep(tab: Tab): TabGroup {
    return tab.equals(this.preview) ? this.copy(this.tabs, this.active, null) : this;
  }

  public without(tab: Tab): TabGroup | null {
    const index = this.tabs.findIndex(t => t.equals(tab));
    if (index < 0)
      return this;
    const rest = this.tabs.filter(t => !t.equals(tab));
    const neighbour = rest[Math.min(index, rest.length - 1)];
    if (Object.isUndefined(neighbour))
      return this.emptied();
    const next = tab.equals(this.active) ? this.recent.find(t => !t.equals(tab)) ?? neighbour : this.active;
    return this.copy(rest, next, tab.equals(this.preview) ? null : this.preview);
  }

  public ordered(tabs: readonly Tab[]): TabGroup {
    return tabs.every((t, index) => this.tabs[index]?.equals(t) === true) ? this : this.copy(tabs.flatMap(t => this.tabs.filter(u => u.equals(t))), this.active, this.preview);
  }

  public activate(tab: Tab): TabGroup {
    return this.has(tab) && !tab.equals(this.active) ? this.copy(this.tabs, tab, this.preview) : this;
  }

  public override minimumLength(axis: SplitAxis, metrics: LayoutMetrics): number {
    return metrics.groupMinimums[axis];
  }

  public override withGroup(group: TabGroup): LayoutNode {
    return group.id === this.id ? group : this;
  }

  public override withoutGroup(id: number): LayoutNode | null {
    return id === this.id ? null : this;
  }

  public override splitGroup(id: number, added: TabGroup, edge: PanelEdge, splitId: number): LayoutNode {
    return id === this.id ? SplitNode.beside(this, added, edge, splitId) : this;
  }

  public override withSplit(): LayoutNode {
    return this;
  }

  public override withVisibleTabs(registry: ViewRegistry): TabGroup | null {
    const available = this.tabs.filter(t => t.isAvailable(registry));
    const last = available.at(-1);
    if (available.length === this.tabs.length)
      return this;
    if (Object.isUndefined(last))
      return this.emptied();
    return this.copy(available, this.nextAfter(this, this.active, available) ?? last, available.find(t => t.equals(this.preview)) ?? null);
  }

  public selectShown(from: TabGroup | null, registry: ViewRegistry): TabGroup {
    const shown = from?.withVisibleTabs(registry)?.active ?? null;
    if (Object.isNull(from) || Object.isNull(shown) || Object.isNull(this.active) || this.has(shown) || !from.has(this.active) || this.active.isAvailable(registry))
      return this;
    const available = this.tabs.filter(t => t.isAvailable(registry));
    const next = this.nextAfter(from, shown, available) ?? available.at(-1);
    return Object.isUndefined(next) ? this : this.activate(next);
  }

  public override arrange(bounds: Bounds, side: DockSide | null, frames: GroupFrame[]): void {
    frames.push(new GroupFrame(this, bounds, side));
  }

  public override toJson(): JsonObject {
    const active = this.tabs.findIndex(t => t.equals(this.active));
    const preview = this.tabs.findIndex(t => t.equals(this.preview));
    return {
      [Resources.tabsField]: this.tabs.map(t => t.toJson()),
      [Resources.activeField]: active < 0 ? null : active,
      ...(preview < 0 ? {} : { [Resources.previewField]: preview }),
      ...(this.recent.length < 2 ? {} : { [Resources.recentField]: this.recent.map(t => this.tabs.findIndex(u => u.equals(t))) })
    };
  }

  private nextAfter(from: TabGroup, left: Tab | null, available: readonly Tab[]): Tab | undefined {
    const later = from.tabs.slice(from.tabs.findIndex(t => t.equals(left)));
    return [...this.recent, ...later].find(t => available.some(u => u.equals(t)));
  }

  protected copy(tabs: readonly Tab[], active: Tab | null, preview: Tab | null): TabGroup {
    return new TabGroup(this.id, tabs, active, preview, this.recent);
  }

  protected emptied(): TabGroup | null {
    return null;
  }
}
