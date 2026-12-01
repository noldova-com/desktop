/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type WritableSignal, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";

import { AccentEdgeReach } from "../enums/accent-edge-reach.js";
import type { AccentEdgeSide } from "../enums/accent-edge-side.js";
import { AccentEdge } from "../models/layout/accent-edge.js";
import type { Layout } from "../models/layout/layout.js";
import type { Tab } from "../models/layout/tab.js";
import type { TabGroup } from "../models/layout/tab-group.js";
import { LayoutService } from "./layout.service.js";

@Injectable({ providedIn: "root" })
export class AccentEdgeService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly asked: WritableSignal<ReadonlyMap<string, AccentEdge>> = signal<ReadonlyMap<string, AccentEdge>>(new Map<string, AccentEdge>());
  private nextId: number = 1;

  public constructor() {
    effect(() => {
      const layout: Layout = this.layout.layout();
      untracked(() => this.dropMoved(layout));
    });
  }

  public show(tab: Tab, sides: readonly AccentEdgeSide[], reach: AccentEdgeReach = AccentEdgeReach.Card): () => void {
    const group = this.layout.layout().groupOf(tab);
    if (Object.isNull(group))
      return () => undefined;
    const edge = new AccentEdge(this.nextId++, tab, group.id, sides, reach);
    this.asked.update(t => new Map(t).set(tab.key, edge));
    return () => this.release(tab, edge.id);
  }

  public sidesOf(group: TabGroup): readonly AccentEdgeSide[] {
    return this.shownOn(group)?.sides ?? [];
  }

  public reachOf(group: TabGroup): AccentEdgeReach {
    return this.shownOn(group)?.reach ?? AccentEdgeReach.Card;
  }

  private shownOn(group: TabGroup): AccentEdge | undefined {
    const active = group.active;
    const edge = Object.isNull(active) ? undefined : this.asked().get(active.key);
    return Object.isUndefined(edge) || edge.groupId !== group.id ? undefined : edge;
  }

  private dropMoved(layout: Layout): void {
    const moved = [...this.asked().values()].filter(t => layout.groupOf(t.tab)?.id !== t.groupId);
    if (moved.length > 0)
      this.asked.update(t => new Map([...t].filter(([, edge]) => !moved.includes(edge))));
  }

  private release(tab: Tab, id: number): void {
    if (this.asked().get(tab.key)?.id === id)
      this.asked.update(t => new Map([...t].filter(([key]) => key !== tab.key)));
  }
}
