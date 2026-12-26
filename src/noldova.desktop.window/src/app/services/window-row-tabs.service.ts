/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, type TemplateRef, type WritableSignal, computed, inject, signal } from "@angular/core";

import "@noldova/context.core";

import type { PanelEdge } from "../enums/panel-edge.js";
import type { IProductTitleBar } from "../interfaces/i-product-title-bar.js";
import { BuildTokens } from "../models/build-tokens.js";
import type { Bounds } from "../models/layout/bounds.js";
import { WindowRowSegment } from "../models/window-row-segment.js";
import { LayoutService } from "./layout.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class WindowRowTabsService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly bars: WritableSignal<ReadonlyMap<number, TemplateRef<unknown>>> = signal<ReadonlyMap<number, TemplateRef<unknown>>>(new Map());

  private readonly titleBar: IProductTitleBar = inject(BuildTokens.titleBar);

  public readonly isEnabled: boolean = this.titleBar.documentTabs;
  public readonly isBrowserStyle: boolean = this.isEnabled && this.titleBar.tabStyle === Resources.browserTabStyle;
  public readonly hasPanelActions: boolean = this.titleBar.panelActions ?? true;
  public readonly groupId: Signal<number | null> = computed(() => this.isEnabled ? this.layout.layout().firstDocuments.id : null);
  public readonly segments: Signal<readonly WindowRowSegment[]> = computed(() => {
    const first = this.groupId();
    if (Object.isNull(first))
      return [];
    const frames = this.isBrowserStyle
      ? this.layout.geometry().frames.filter(t => Object.isNull(t.side) && t.bounds.y === 0).sort((a, b) => a.bounds.x - b.bounds.x)
      : [];
    return frames.length < 2 ? [new WindowRowSegment(first, null, null)]
      : frames.map((t, index) => new WindowRowSegment(t.group.id, index === 0 ? null : t.bounds.x, index === frames.length - 1 ? null : t.bounds.right));
  });
  public readonly firstEnd: Signal<number | null> = computed(() => this.segments().at(0)?.end ?? null);
  public readonly lastStart: Signal<number | null> = computed(() => this.segments().at(-1)?.start ?? null);

  public holds(groupId: number): boolean {
    return this.segments().some(t => t.groupId === groupId);
  }

  public barOf(groupId: number): TemplateRef<unknown> | null {
    return this.bars().get(groupId) ?? null;
  }

  public show(groupId: number, bar: TemplateRef<unknown>): void {
    this.bars.update(t => new Map(t).set(groupId, bar));
  }

  public withdraw(groupId: number, bar: TemplateRef<unknown>): void {
    this.bars.update(t => t.get(groupId) === bar ? new Map([...t].filter(([id]) => id !== groupId)) : t);
  }

  public edgesOf(bounds: Bounds): readonly PanelEdge[] {
    return this.isBrowserStyle ? bounds.sharedEdges(this.layout.geometry().area).filter(t => Resources.windowEdges.includes(t)) : [];
  }
}
