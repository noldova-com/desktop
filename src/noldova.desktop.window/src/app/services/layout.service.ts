/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, ErrorHandler, Injectable, type Signal, type WritableSignal, computed, effect, inject, linkedSignal, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";

import { Resources } from "../../resources.js";
import type { BottomDockSpan } from "../enums/bottom-dock-span.js";
import { DockSide } from "../enums/dock-side.js";
import { DockStyle } from "../enums/dock-style.js";
import { StartupStateKind } from "../enums/startup-state-kind.js";
import type { IHeldOpen } from "../interfaces/i-held-open.js";
import type { ILayoutStore } from "../interfaces/i-layout-store.js";
import { BuildTokens } from "../models/build-tokens.js";
import { DockYield } from "../models/layout/dock-yield.js";
import { DocumentTab } from "../models/layout/document-tab.js";
import type { DropTarget } from "../models/layout/drop-target.js";
import { EarlyDocument } from "../models/layout/early-document.js";
import { Layout } from "../models/layout/layout.js";
import { LayoutGeometry } from "../models/layout/layout-geometry.js";
import { LayoutGeometrySource } from "../models/layout/layout-geometry-source.js";
import { LayoutMetrics } from "../models/layout/layout-metrics.js";
import { MiddleHold } from "../models/layout/middle-hold.js";
import type { ToolbarLayout } from "../models/layout/toolbar-layout.js";
import type { SplitHandle } from "../models/layout/split-handle.js";
import type { Tab } from "../models/layout/tab.js";
import type { TabGroup } from "../models/layout/tab-group.js";
import { TabDropTarget } from "../models/layout/tab-drop-target.js";
import { TabReveal } from "../models/layout/tab-reveal.js";
import { ViewRegistry } from "../models/layout/view-registry.js";
import type { ViewTab } from "../models/layout/view-tab.js";
import { LayoutStoreService } from "./layout-store.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { LayoutReader } from "./layout.reader.js";
import { SettingsService } from "./settings.service.js";
import { StartupService } from "./startup.service.js";
import { TabLabelService } from "./tab-label.service.js";

@Injectable({ providedIn: "root" })
export class LayoutService {
  private readonly store: ILayoutStore = inject(LayoutStoreService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly startup: StartupService = inject(StartupService);
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly labels: TabLabelService = inject(TabLabelService);
  private readonly formerDocumentNames: ReadonlyMap<string, string> = new Map(inject(BuildTokens.sources).flatMap(t => t.formerDocumentNames));
  private readonly registryState: WritableSignal<ViewRegistry> = signal(ViewRegistry.createEmpty());
  private readonly layoutState: WritableSignal<Layout> = signal(Layout.createDefault(this.registryState()));
  private readonly width: WritableSignal<number> = signal(0);
  private readonly height: WritableSignal<number> = signal(0);
  private readonly metrics: WritableSignal<LayoutMetrics | null> = signal(null);
  private readonly currentGroupId: WritableSignal<number | null> = signal(null);
  private readonly isLoadedState: WritableSignal<boolean> = signal(false);
  private readonly isReadyState: WritableSignal<boolean> = signal(false);
  private readonly revealedState: WritableSignal<TabReveal | null> = signal(null);
  private readonly hiddenState: WritableSignal<Tab | null> = signal(null);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saved: Layout | null = null;
  private savedTitles: ReadonlyMap<string, string> = new Map();
  private early: EarlyDocument[] | null = [];
  private reopening: readonly EarlyDocument[] = [];
  private requests: number = 0;
  private writing: Promise<void> = Promise.resolve();
  private readonly kept: WritableSignal<DockSide | null> = signal(null);
  private readonly changeListeners: Set<(from: Layout, to: Layout) => void> = new Set();
  private readonly closeListeners: Set<(tabs: readonly Tab[]) => void> = new Set();
  private readonly titles: Signal<ReadonlyMap<string, string>> = computed(() => {
    const titles = new Map<string, string>();
    for (const tab of this.layoutState().groups.flatMap(t => t.tabs)) {
      const title = tab instanceof DocumentTab ? this.labels.titleOf(tab) : null;
      if (!Object.isNull(title))
        titles.set(tab.key, title);
    }
    return titles;
  });
  private readonly shownLayout: Signal<Layout> = computed(() => {
    const hidden = this.hiddenState();
    return Object.isNull(hidden) ? this.layoutState() : this.layoutState().close(hidden);
  });

  public readonly layout: Signal<Layout> = this.layoutState.asReadonly();
  public readonly isLoaded: Signal<boolean> = this.isLoadedState.asReadonly();
  public readonly isReady: Signal<boolean> = this.isReadyState.asReadonly();
  public readonly revealed: Signal<TabReveal | null> = this.revealedState.asReadonly();
  public readonly registry: Signal<ViewRegistry> = this.registryState.asReadonly();
  public readonly hidden: Signal<Tab | null> = this.hiddenState.asReadonly();
  public readonly iconSides: Signal<ReadonlySet<DockSide>> = computed(() =>
    new Set([...Resources.dockStyleSettings].filter(([, name]) => this.settings.values().get(name) === DockStyle.Icons).map(([side]) => side)));
  public readonly isMeasured: Signal<boolean> = computed(() => !Object.isNull(this.metrics()));
  public readonly previewTabs: Signal<boolean> = computed(() => this.settings.values().get(Resources.previewTabsSetting) !== false);
  private readonly heldMiddles: WritableSignal<ReadonlyMap<string, number>> = signal(new Map());
  private readonly grownMiddles: WritableSignal<ReadonlyMap<string, MiddleHold>> = signal(new Map());
  private readonly wantedMiddle: Signal<number | null> = computed(() => {
    const active = this.layoutState().documents.active;
    const declared = Object.isNull(active) ? null : this.registryState().preferredWidth(active.name);
    if (Object.isNull(active) || Object.isNull(declared))
      return null;
    const grown = [...this.grownMiddles().values()].filter(t => t.key === active.key).at(-1);
    return grown?.width ?? this.heldMiddles().get(active.key) ?? declared;
  });
  public readonly geometry: Signal<LayoutGeometry> = linkedSignal<LayoutGeometrySource, LayoutGeometry>({
    source: () => new LayoutGeometrySource(this.width(), this.height(), this.shownLayout(), this.registryState(), this.metrics(), this.iconSides(), this.kept(), this.wantedMiddle()),
    computation: (source, previous) => new LayoutGeometry(source.width, source.height, source.layout, source.registry, source.metrics ?? LayoutMetrics.none, source.iconSides,
      new DockYield(source.wanted ?? source.layout.middleSize ?? Resources.middlePreferredSize, previous?.value.closedSides ?? new Set(), source.kept))
  });
  public readonly available: Signal<Layout> = computed(() => this.layoutState().withVisibleTabs(this.registryState()));
  public readonly currentGroup: Signal<TabGroup> = computed(() => {
    const id = this.currentGroupId();
    return (Object.isNull(id) ? null : this.available().group(id)) ?? this.available().documents;
  });

  public constructor() {
    const view = inject(DOCUMENT).defaultView;
    const hidden = (): void => this.sendOnHide();
    view?.addEventListener(Resources.pageHideEvent, hidden);
    inject(DestroyRef).onDestroy(() => {
      this.clearSaveTimer();
      view?.removeEventListener(Resources.pageHideEvent, hidden);
    });
    effect(() => {
      if (this.startup.state().kind === StartupStateKind.Ready)
        this.startSave();
    });
    effect(() => {
      if (!this.previewTabs())
        this.update(this.layoutState().keepPreviews());
    });
    effect(() => {
      const titles = this.titles();
      untracked(() => {
        if (!LayoutService.isSame(titles, this.savedTitles))
          this.scheduleSave();
      });
    });
  }

  public setRegistry(registry: ViewRegistry): void {
    this.registryState.set(registry);
  }

  public setViewport(width: number, height: number): void {
    this.width.set(width);
    this.height.set(height);
    if (!untracked(() => this.geometry().isKeeping))
      this.kept.set(null);
  }

  public setMetrics(metrics: LayoutMetrics): void {
    this.metrics.set(metrics);
  }

  public async loadAsync(): Promise<boolean> {
    const saved = await this.store.readAsync();
    const read = Object.isNull(saved) ? null : this.read(saved);
    const layout = read?.[0] ?? Layout.createDefault(this.registryState());
    this.clearSaveTimer();
    this.reopening = (this.early ?? []).filter(t => this.layoutState().isOpen(t.tab));
    this.early = null;
    this.layoutState.set(layout);
    this.saved = layout;
    this.restoreTitles(layout, read?.[1] ?? new Map());
    this.savedTitles = this.titles();
    this.isLoadedState.set(!Object.isNull(read));
    this.isReadyState.set(true);
    return !Object.isNull(read);
  }

  public saveAsync(): Promise<void> {
    this.clearSaveTimer();
    const saving = this.writing.then(() => this.writeLatestAsync());
    this.writing = saving.catch(() => undefined);
    return saving;
  }

  public openDocument(tab: DocumentTab, isPreview: boolean = false, after: DocumentTab | null = null, activate: boolean = true): void {
    this.early?.push(new EarlyDocument(tab, isPreview, after, activate, this.nextRequest()));
    this.update(this.layoutState().openDocument(tab, isPreview && this.previewTabs(), after, activate));
    if (activate)
      this.reveal(tab);
  }

  public openView(tab: ViewTab, isRevealing: boolean = true, side: DockSide | null = null): void {
    this.update(this.layoutState().openView(tab, this.registryState(), isRevealing, side));
  }

  public moveTab(tab: Tab, groupId: number, index: number, isRevealing: boolean): void {
    this.update(this.layoutState().moveTab(tab, groupId, index, isRevealing));
  }

  public nextRequest(): number {
    return this.requests++;
  }

  public reopenEarlyDocuments(held: readonly IHeldOpen[]): void {
    this.early = null;
    const reopening = this.reopening.map((t): IHeldOpen => ({ order: t.order, open: () => this.openDocument(t.tab, t.isPreview, t.after, t.activates) }));
    this.reopening = [];
    for (const t of [...held, ...reopening].sort((a, b) => a.order - b.order))
      t.open();
  }

  public activeAfterClose(groupId: number): Tab | null {
    return this.available().group(groupId)?.active ?? this.currentGroup().active;
  }

  public openInCurrentGroup(tab: Tab): void {
    const current = this.currentGroup();
    const group = this.available().takes(tab, current) ? current : this.available().documents;
    this.place(tab, new TabDropTarget(group.id, group.tabs.length));
    this.activate(tab);
  }

  public onChange(listener: (from: Layout, to: Layout) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  public onClosed(listener: (tabs: readonly Tab[]) => void): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  public hide(tab: Tab | null): void {
    this.hiddenState.set(tab);
  }

  public restoreDocument(tab: DocumentTab, isPreview: boolean): void {
    this.update(this.layoutState().restoreDocument(tab, isPreview && this.previewTabs()));
  }

  public keep(tab: Tab): void {
    this.update(this.layoutState().keep(tab));
  }

  public place(tab: Tab, target: DropTarget): void {
    this.update(target.place(this.layoutState(), tab, this.available()));
    this.keepShown(tab);
  }

  public activate(tab: Tab): void {
    this.update(this.layoutState().activate(tab));
    this.keepShown(tab);
    this.reveal(tab);
    const group = this.layoutState().groupOf(tab);
    if (!Object.isNull(group))
      this.focusGroup(group.id);
  }

  public showInGroup(tab: Tab): void {
    this.update(this.layoutState().showInGroup(tab));
  }

  public focusGroup(id: number): void {
    this.currentGroupId.set(id);
    this.update(this.layoutState().focusDocuments(id));
  }

  public close(tab: Tab): void {
    this.closeTabs([tab]);
  }

  public closeTabs(tabs: readonly Tab[]): void {
    this.update(tabs.reduce((layout, t) => layout.close(t), this.layoutState()));
    this.labels.dropLooks(t => tabs.some(u => u.equals(t)));
    for (const listener of [...this.closeListeners])
      listener(tabs);
  }

  public toggleDock(side: DockSide): void {
    if (this.geometry().closedSides.has(side)) {
      this.kept.set(side);
      return;
    }
    this.update(this.layoutState().toggleDock(side));
    if (this.kept() === side)
      this.kept.set(null);
    if (this.layoutState().dock(side).isExpanded)
      this.keepOpen(side);
  }

  public toggleMaximized(side: DockSide): void {
    this.update(this.layoutState().toggleMaximized(side));
  }

  public hideDock(side: DockSide): void {
    if (this.kept() === side)
      this.kept.set(null);
    if (this.layoutState().dock(side).isExpanded)
      this.update(this.layoutState().toggleDock(side));
  }

  public keepOpen(side: DockSide): void {
    if (this.geometry().closedSides.has(side))
      this.kept.set(side);
  }

  public resizeDock(side: DockSide, size: number): void {
    const middle = this.placeDock(side, size);
    const key = this.wideKey();
    if (Object.isNull(middle) || Object.isNull(key))
      return;
    this.heldMiddles.set(new Map(this.heldMiddles()).set(key, middle));
    this.grownMiddles.set(new Map([...this.grownMiddles()].filter(([, hold]) => hold.key !== key)));
  }

  public growDock(side: DockSide, size: number, owner: string): void {
    const middle = this.placeDock(side, size);
    const key = this.wideKey();
    if (Object.isNull(middle) || Object.isNull(key))
      return;
    const grown = new Map(this.grownMiddles());
    grown.delete(owner);
    this.grownMiddles.set(grown.set(owner, new MiddleHold(key, middle)));
  }

  public restoreDock(side: DockSide, size: number | null): void {
    if (Object.isNull(size))
      this.update(this.layoutState().resizeDock(side, null));
    else
      this.placeDock(side, size);
  }

  public releaseGrowth(owner: string): void {
    if (!this.grownMiddles().has(owner))
      return;
    const grown = new Map(this.grownMiddles());
    grown.delete(owner);
    this.grownMiddles.set(grown);
  }

  public setBottomSpan(span: BottomDockSpan): void {
    this.update(this.layoutState().withBottomSpan(span));
  }

  public resizeSplit(handle: SplitHandle, leadingLength: number): void {
    this.update(this.layoutState().resizeSplit(handle.resize(leadingLength)));
  }

  public setToolbars(toolbars: ToolbarLayout, band: string | null = null): void {
    this.update(this.layoutState().withToolbars(toolbars, band));
  }

  public closedByReset(): readonly Tab[] {
    const reset = this.layoutState().reset(this.registryState());
    return this.layoutState().groups.flatMap(t => t.tabs).filter(t => !reset.isOpen(t));
  }

  public reset(): void {
    const closed = this.closedByReset();
    this.heldMiddles.set(new Map());
    this.grownMiddles.set(new Map());
    this.update(this.layoutState().reset(this.registryState()));
    this.labels.dropLooks(t => closed.some(u => u.equals(t)));
  }

  private placeDock(side: DockSide, size: number): number | null {
    const layout = this.layoutState().resizeDock(side, Math.max(this.geometry().metrics.dockMinimum, size));
    if (side === DockSide.Bottom) {
      this.update(layout);
      return null;
    }
    const geometry = this.geometry();
    const other = side === DockSide.Left ? DockSide.Right : DockSide.Left;
    const shown = geometry.dock(other).width;
    const held = geometry.isCollapsed(other) || layout.dock(other).preferredTrack(geometry.metrics, geometry.width) <= shown + geometry.metrics.gap ? layout : layout.resizeDock(other, shown);
    const middle = Math.max(0, geometry.middle.width + geometry.dock(side).width - size);
    this.update(held.withMiddleSize(middle < Resources.middlePreferredSize ? middle : null));
    return middle;
  }

  private wideKey(): string | null {
    const active = this.layoutState().documents.active;
    return Object.isNull(active) || Object.isNull(this.registryState().preferredWidth(active.name)) ? null : active.key;
  }

  private keepShown(tab: Tab): void {
    const layout = this.layoutState();
    const group = layout.groupOf(tab);
    const side = Object.isNull(group) ? null : layout.sideOf(group.id);
    if (!Object.isNull(side))
      this.keepOpen(side);
  }

  private reveal(tab: Tab): void {
    this.revealedState.set(new TabReveal(tab, (this.revealedState()?.sequence ?? 0) + 1));
  }

  private async writeLatestAsync(): Promise<void> {
    const layout = this.layoutState();
    const titles = this.titles();
    if (Object.isNull(this.saved) || (layout === this.saved && LayoutService.isSame(titles, this.savedTitles)) || !this.startup.state().canSave)
      return;
    if (await this.store.writeAsync({ ...layout.toJson(), ...titles.size === 0 ? {} : { [Resources.titlesField]: Object.fromEntries(titles) } })) {
      this.saved = layout;
      this.savedTitles = titles;
    }
  }

  private restoreTitles(layout: Layout, titles: ReadonlyMap<string, string>): void {
    for (const tab of layout.groups.flatMap(t => t.tabs)) {
      const title = titles.get(tab.key);
      if (tab instanceof DocumentTab && !Object.isUndefined(title) && Object.isNull(this.labels.titleOf(tab)))
        this.labels.setTitle(tab, title);
    }
  }

  private static isSame(titles: ReadonlyMap<string, string>, others: ReadonlyMap<string, string>): boolean {
    return titles.size === others.size && [...titles].every(([key, title]) => others.get(key) === title);
  }

  private read(saved: unknown): readonly [Layout, ReadonlyMap<string, string>] | null {
    try {
      return [LayoutReader.read(saved, this.formerDocumentNames), LayoutReader.readTitles(saved, this.formerDocumentNames)];
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      this.bridge.logError(null, Resources.formatLayoutDropped(error.message.slice(error.path.length + Resources.jsonPathSeparator.length)));
      return null;
    }
  }

  private update(changed: Layout): void {
    const from = this.layoutState();
    if (changed === from)
      return;
    const layout = changed.selectShown(from, this.registryState());
    for (const listener of [...this.changeListeners])
      listener(from, layout);
    this.layoutState.set(layout);
    this.scheduleSave();
  }

  private scheduleSave(): void {
    this.clearSaveTimer();
    if (!Object.isNull(this.saved))
      this.saveTimer = setTimeout(() => this.startSave(), Resources.layoutSaveDelay);
  }

  private sendOnHide(): void {
    this.clearSaveTimer();
    void this.writeLatestAsync().catch((error: unknown) => this.errors.handleError(error));
  }

  private startSave(): void {
    void this.saveAsync().catch((error: unknown) => this.errors.handleError(error));
  }

  private clearSaveTimer(): void {
    if (!Object.isNull(this.saveTimer))
      clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }
}
