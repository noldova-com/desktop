/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, type Signal, type TemplateRef, type WritableSignal, computed, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";

import { PanelEdge } from "../enums/panel-edge.js";
import type { IProductTitleBar } from "../interfaces/i-product-title-bar.js";
import { DockSide } from "../enums/dock-side.js";
import { BuildTokens } from "../models/build-tokens.js";
import type { Bounds } from "../models/layout/bounds.js";
import type { GroupFrame } from "../models/layout/group-frame.js";
import type { LayoutGeometry } from "../models/layout/layout-geometry.js";
import { SideDropTarget } from "../models/layout/side-drop-target.js";
import { TabListPart } from "../models/layout/tab-list-part.js";
import { ShellViews } from "../models/shell-views.js";
import { WindowRowSegment } from "../models/window-row-segment.js";
import { LayoutService } from "./layout.service.js";
import { SettingsService } from "./settings.service.js";
import { ToolbarService } from "./toolbar.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class WindowRowTabsService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly toolbars: ToolbarService = inject(ToolbarService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly rowStartValue: WritableSignal<number> = signal(0);
  private readonly rowEndValue: WritableSignal<number> = signal(0);
  private readonly leadRem: WritableSignal<number> = signal(0);
  private readonly trailRem: WritableSignal<number> = signal(0);
  private readonly isLeaving: WritableSignal<boolean> = signal(false);
  private readonly bars: WritableSignal<ReadonlyMap<number, TemplateRef<unknown>>> = signal<ReadonlyMap<number, TemplateRef<unknown>>>(new Map());

  private readonly titleBar: IProductTitleBar = inject(BuildTokens.titleBar);
  private readonly pagesListSide: Signal<DockSide | null> = computed(() => this.listSideIn(this.pagesGeometry()));
  private readonly isPagesRowShared: Signal<boolean> = computed(() => !Object.isNull(this.pagesListSide()) && !this.toolbars.hasContent());
  private readonly topPages: Signal<readonly GroupFrame[]> = computed(() =>
    this.isBrowserStyle ? this.pagesGeometry().pages.filter(t => t.bounds.y === 0).sort((a, b) => a.bounds.x - b.bounds.x) : []);

  public readonly isEnabled: boolean = this.titleBar.documentTabs;
  public readonly isBrowserStyle: boolean = ShellViews.isTabsOffered(this.titleBar);
  public readonly hasPanelActions: boolean = this.titleBar.panelActions ?? true;
  public listScroll: number = 0;
  public readonly rowStart: Signal<number> = this.rowStartValue.asReadonly();
  public readonly rowEnd: Signal<number> = this.rowEndValue.asReadonly();
  public readonly isPanel: Signal<boolean> = computed(() => this.isBrowserStyle && this.settings.values().get(Resources.tabsSideSetting) === Resources.tabsInPanel);
  public readonly foldedSide: Signal<DockSide | null> = computed(() => this.foldedSideIn(this.layout.geometry()));
  public readonly listSide: Signal<DockSide | null> = computed(() => this.listSideIn(this.layout.geometry()));
  public readonly pagesGeometry: Signal<LayoutGeometry> = computed(() => this.layout.geometry().restored ?? this.layout.geometry());
  public readonly isListFolded: Signal<boolean> = computed(() => !Object.isNull(this.foldedSide()));
  public readonly isRowShared: Signal<boolean> = computed(() => !Object.isNull(this.listSide()) && !this.toolbars.hasContent());
  public readonly hiddenRise: Signal<number> = computed(() => (Number(this.isRowShared()) - Number(this.isPagesRowShared())) * this.layout.geometry().metrics.rowGrowth);
  public readonly documentsStart: Signal<number> = computed(() => this.layout.geometry().isMaximized ? this.layout.geometry().width : this.layout.geometry().middle.x);
  public readonly listEnd: Signal<number> = computed(() => {
    const geometry = this.layout.geometry();
    return geometry.isTurned(DockSide.Left) ? geometry.dock(DockSide.Left).right + geometry.metrics.dockGap : this.documentsStart();
  });
  public readonly documentsEnd: Signal<number> = computed(() => this.layout.geometry().isMaximized ? 0 : this.layout.geometry().width - this.layout.geometry().middle.right);
  public readonly parts: Signal<readonly TabListPart[]> = computed(() => {
    const geometry = this.layout.geometry();
    return Object.isNull(this.listSide()) ? [] : TabListPart.of(geometry.pages, geometry.isMaximized ? geometry.area : geometry.middle);
  });
  public readonly hiddenPages: Signal<readonly GroupFrame[]> = computed(() => this.layout.geometry().isMaximized && this.isPanel() ? this.layout.geometry().pages : []);
  public readonly shownPart: Signal<TabListPart | null> = computed(() => {
    const current = this.layout.currentGroup();
    return this.parts().find(t => t.group.id === current.id) ?? this.parts().find(t => t.group.id === this.layout.layout().documents.id) ?? null;
  });
  public readonly groupId: Signal<number | null> = computed(() => this.isEnabled && Object.isNull(this.listSide()) ? this.layout.layout().firstDocuments.id : null);
  public readonly segments: Signal<readonly WindowRowSegment[]> = computed(() => {
    const first = this.groupId();
    if (Object.isNull(first))
      return [];
    const geometry = this.layout.geometry();
    const hidden = TabListPart.of(this.hiddenPages(), geometry.area);
    if (hidden.length > 0)
      return hidden.map(t => new WindowRowSegment(t.group.id, null, null));
    const frames = geometry.isMaximized ? [] : this.topPages();
    return frames.length < 2 ? [new WindowRowSegment(first, null, null)]
      : frames.map((t, index) => new WindowRowSegment(t.group.id, index === 0 ? null : t.bounds.x, index === frames.length - 1 ? null : t.bounds.right));
  });
  public readonly firstEnd: Signal<number | null> = computed(() => this.segments().at(0)?.end ?? null);

  public constructor() {
    this.layout.onClosed(tabs => {
      if (!tabs.some(t => t.equals(ShellViews.tabsTab)))
        return;
      const side = this.layout.layout().maximizedSide;
      if (!Object.isNull(side))
        this.layout.toggleMaximized(side);
      if (this.isPanel())
        this.leavePanelAsync().catch((error: unknown) => this.errors.handleError(error));
    });
    effect(() => {
      if (!this.isBrowserStyle || !this.layout.isReady() || !this.layout.registry().hasView(ShellViews.tabs.name) || !this.settings.values().has(Resources.tabsSideSetting) || this.isLeaving())
        return;
      const isPanel = this.isPanel();
      const group = this.layout.layout().groupOf(ShellViews.tabsTab);
      if (isPanel && !Object.isNull(group) && Object.isNull(this.layout.layout().sideOf(group.id))) {
        untracked(() => this.layout.place(ShellViews.tabsTab, new SideDropTarget(DockSide.Left)));
        return;
      }
      if (isPanel !== Object.isNull(group))
        return;
      untracked(() => isPanel ? this.layout.openView(ShellViews.tabsTab) : this.layout.close(ShellViews.tabsTab));
    });
  }

  public reserveRow(start: number, end: number, lead: number, trail: number): void {
    this.rowStartValue.set(start);
    this.rowEndValue.set(end);
    this.leadRem.set(lead);
    this.trailRem.set(trail);
  }

  public isAtWindowTop(bounds: Bounds, side: DockSide | null = null): boolean {
    return this.isRowShared() && bounds.y === 0 && (Object.isNull(side) || !this.layout.geometry().isOver(side) || this.layout.geometry().isTurned(side));
  }

  public insetsOf(bounds: Bounds, side: DockSide | null = null): { readonly left: number; readonly right: number } {
    const inset = (length: number): number => length <= Resources.windowRowClearRem ? 0 : length;
    return this.isAtWindowTop(bounds, side) ? { left: inset(this.leadRem() - bounds.x), right: inset(this.trailRem() - (this.layout.geometry().width - bounds.right)) } : { left: 0, right: 0 };
  }

  public hasHeaderRoom(bounds: Bounds, side: DockSide | null = null): boolean {
    const { left, right } = this.insetsOf(bounds, side);
    return this.isAtWindowTop(bounds, side) && bounds.width - left - right >= Resources.dockHeaderMinimumRem;
  }

  public isTopTaken(bounds: Bounds): boolean {
    const { left, right } = this.insetsOf(bounds);
    return left > 0 || right > 0;
  }

  public titleOf(groupId: number): string | null {
    return this.parts().find(t => t.group.id === groupId)?.title ?? null;
  }

  public holds(groupId: number): boolean {
    return this.segments().some(t => t.groupId === groupId);
  }

  public keepsBar(groupId: number): boolean {
    const top = this.topPages();
    const isOnTop = top.length < 2 ? groupId === this.layout.layout().firstDocuments.id : top.some(t => t.group.id === groupId);
    return Object.isNull(this.pagesListSide()) && !(this.isEnabled && isOnTop);
  }

  public isGroupAtTop(frame: GroupFrame): boolean {
    return Object.isNull(frame.side) ? frame.bounds.y === 0 && this.isPagesRowShared() : this.isAtWindowTop(frame.bounds, frame.side);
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

  public edgesOf(bounds: Bounds, side: DockSide | null = null): readonly PanelEdge[] {
    return this.isBrowserStyle ? bounds.sharedEdges(this.layout.geometry().area).filter(t => Resources.windowEdges.includes(t) || this.isAtWindowTop(bounds, side)) : [];
  }

  public groupEdgesOf(frame: GroupFrame): readonly PanelEdge[] {
    return this.isBrowserStyle ? frame.bounds.sharedEdges(this.pagesGeometry().area).filter(t => Resources.windowEdges.includes(t) || this.isGroupAtTop(frame)) : [];
  }

  public dockEdgesOf(bounds: Bounds, side: DockSide | null): readonly PanelEdge[] {
    if (!this.isBrowserStyle)
      return [];
    const geometry = this.layout.geometry();
    const edges = Object.isNull(side) ? bounds.sharedEdges(this.pagesGeometry().middle).filter(t => Resources.windowEdges.includes(t)) : bounds.sharedEdges(geometry.dock(side));
    const inner = this.innerOf(bounds, edges, Object.isNull(side) ? this.pagesGeometry().area : geometry.area);
    return !Object.isNull(side) && geometry.isOver(side) && !geometry.isTurned(side) && this.isAtWindowTop(bounds) ? [...inner, PanelEdge.Top] : inner;
  }

  public stripEdgesOf(bounds: Bounds): readonly PanelEdge[] {
    if (!this.isBrowserStyle)
      return [];
    const edges = this.innerOf(bounds, Object.values(PanelEdge), this.layout.geometry().area);
    return this.isTopTaken(bounds) ? [...edges, PanelEdge.Top] : edges;
  }

  private foldedSideIn(geometry: LayoutGeometry): DockSide | null {
    return this.isPanel() ? this.layout.layout().docks.find(t => t.root?.groups.some(u => u.has(ShellViews.tabsTab)) === true && geometry.isShown(t.side)
      && (geometry.isCollapsed(t.side) || geometry.isHiding(t.side) && !t.root.groups.some(u => ShellViews.tabsTab.equals(u.active))))?.side ?? null : null;
  }

  private listSideIn(geometry: LayoutGeometry): DockSide | null {
    return this.foldedSideIn(geometry)
      ?? (this.isPanel() ? geometry.frames.find(t => !Object.isNull(t.side) && ShellViews.tabsTab.equals(t.group.active))?.side ?? null : null);
  }

  private innerOf(bounds: Bounds, edges: readonly PanelEdge[], area: Bounds): readonly PanelEdge[] {
    const windowEdges = bounds.sharedEdges(area).filter(t => t !== PanelEdge.Top || this.isAtWindowTop(bounds));
    return edges.filter(t => !windowEdges.includes(t));
  }

  private async leavePanelAsync(): Promise<void> {
    this.isLeaving.set(true);
    try {
      await this.settings.setAsync(Resources.tabsSideSetting, Resources.tabsOnTop);
    }
    finally {
      this.isLeaving.set(false);
    }
  }
}
