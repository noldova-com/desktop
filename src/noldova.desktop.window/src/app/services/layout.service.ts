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
import { JsonException, type JsonObject } from "@noldova/context.json";

import { Resources } from "../../resources.js";
import type { BottomDockSpan } from "../enums/bottom-dock-span.js";
import { DockSide } from "../enums/dock-side.js";
import { DockStyle } from "../enums/dock-style.js";
import { StartupStateKind } from "../enums/startup-state-kind.js";
import type { IHeldOpen } from "../interfaces/i-held-open.js";
import type { ILayoutDecision } from "../interfaces/i-layout-decision.js";
import type { ILayoutStore } from "../interfaces/i-layout-store.js";
import { BuildTokens } from "../models/build-tokens.js";
import { DocumentLook } from "../models/document-look.js";
import type { DockTurn } from "../models/layout/dock-turn.js";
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
import { TabPairDropTarget } from "../models/layout/tab-pair-drop-target.js";
import { TabReveal } from "../models/layout/tab-reveal.js";
import { TabSet } from "../models/layout/tab-set.js";
import { TabSets } from "../models/layout/tab-sets.js";
import { ViewRegistry } from "../models/layout/view-registry.js";
import type { ViewTab } from "../models/layout/view-tab.js";
import { WindowRowRoom } from "../models/layout/window-row-room.js";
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
  private readonly isBelowSharedRow: WritableSignal<boolean> = signal(false);
  private readonly isRowShareable: WritableSignal<boolean> = signal(false);
  private readonly metrics: WritableSignal<LayoutMetrics | null> = signal(null);
  private readonly currentGroupId: WritableSignal<number | null> = signal(null);
  private readonly isLoadedState: WritableSignal<boolean> = signal(false);
  private readonly isReadyState: WritableSignal<boolean> = signal(false);
  private readonly revealedState: WritableSignal<TabReveal | null> = signal(null);
  private readonly tabSetsState: WritableSignal<TabSets> = signal(TabSets.empty);
  private readonly frozenState: WritableSignal<ReadonlySet<string>> = signal(new Set());
  private readonly postponed: Map<string, Tab> = new Map();
  private deciding: ILayoutDecision | null = null;
  private isRehearsing: boolean = false;
  private isArriving: boolean = false;
  private held: readonly (readonly [Tab, () => void])[] = [];
  private readonly reserved: Set<readonly Tab[]> = new Set();
  private readonly hiddenState: WritableSignal<Tab | null> = signal(null);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saved: Layout | null = null;
  private savedTitles: ReadonlyMap<string, string> = new Map();
  private savedTabSets: TabSets = TabSets.empty;
  private early: EarlyDocument[] | null = [];
  private reopening: readonly EarlyDocument[] = [];
  private requests: number = 0;
  private writing: Promise<void> = Promise.resolve();
  private readonly kept: WritableSignal<DockSide | null> = signal(null);
  private readonly turnsState: WritableSignal<ReadonlyMap<DockSide, DockTurn>> = signal(new Map());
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
  public readonly tabSets: Signal<TabSets> = this.tabSetsState.asReadonly();
  public readonly frozen: Signal<ReadonlySet<string>> = this.frozenState.asReadonly();
  public readonly hidden: Signal<Tab | null> = this.hiddenState.asReadonly();
  public readonly turns: Signal<ReadonlyMap<DockSide, DockTurn>> = this.turnsState.asReadonly();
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
  private readonly room: Signal<WindowRowRoom> = computed(() => {
    const growth = this.metrics()?.rowGrowth ?? 0;
    return new WindowRowRoom(this.height() + (this.isBelowSharedRow() ? growth : 0), this.isRowShareable() ? growth : 0, this.layoutState());
  });
  public readonly geometry: Signal<LayoutGeometry> = linkedSignal<LayoutGeometrySource, LayoutGeometry>({
    source: () => new LayoutGeometrySource(this.width(), this.shownLayout(), this.registryState(), this.metrics(), this.iconSides(), this.kept(), this.wantedMiddle(), this.turnsState(), this.room()),
    computation: (source, previous) => {
      const yielded = new DockYield(source.wanted ?? source.layout.middleSize ?? Resources.middlePreferredSize, previous?.value.yieldedSides ?? new Set(), source.kept);
      return source.room.arrange(t => new LayoutGeometry(source.width, t, source.layout, source.registry, source.metrics ?? LayoutMetrics.none, source.iconSides, yielded, source.turns, source.room));
    }
  });
  public readonly available: Signal<Layout> = computed(() => this.layoutState().withVisibleTabs(this.registryState()));
  public readonly shownTabSets: Signal<TabSets> = computed(() => this.tabSetsState().shownIn(this.available()));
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

  public setViewport(width: number, height: number, isBelowSharedRow: boolean = false): void {
    this.width.set(width);
    this.height.set(height);
    this.isBelowSharedRow.set(isBelowSharedRow);
    if (!untracked(() => this.geometry().isKeeping))
      this.kept.set(null);
  }

  public setRowSharing(isShareable: boolean): void {
    this.isRowShareable.set(isShareable);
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
    this.restoreLooks(layout, read?.[3] ?? new Map());
    this.savedTitles = this.titles();
    const [settled, sets] = (read?.[2] ?? TabSets.empty).settle(layout, layout);
    this.layoutState.set(settled);
    this.tabSetsState.set(sets);
    this.savedTabSets = sets;
    this.isLoadedState.set(!Object.isNull(read));
    this.isReadyState.set(true);
    return !Object.isNull(read);
  }

  public saveAsync(): Promise<boolean> {
    return this.queueSave(() => this.writeLatestAsync());
  }

  public saveToCloseAsync(): Promise<boolean> {
    return Object.isNull(this.deciding) ? this.saveAsync() : Promise.resolve(false);
  }

  public holdSavesAsync<T>(actAsync: () => Promise<T>): Promise<T> {
    return this.queueSave(() => actAsync().finally(() => this.scheduleSave()));
  }

  public async decideAsync(decision: ILayoutDecision, decideAsync: (layout: JsonObject) => Promise<boolean>): Promise<boolean> {
    if (Object.isNull(this.saved) || !this.startup.state().canSave)
      return false;
    this.deciding = decision;
    let isTaken = false;
    try {
      isTaken = await decideAsync(this.jsonIfTaken(decision));
    }
    finally {
      this.deciding = null;
    }
    if (isTaken)
      this.arrive(decision);
    return isTaken;
  }

  public holdOpens(tabs: readonly Tab[]): () => void {
    this.reserved.add(tabs);
    return () => {
      this.reserved.delete(tabs);
      const held = this.held;
      this.held = [];
      for (const [, open] of held)
        open();
    };
  }

  public dropHeldOpens(tab: Tab): void {
    this.held = this.held.filter(([t]) => !t.equals(tab));
  }

  public waitsToOpen(tab: Tab): boolean {
    return this.held.some(([t]) => t.equals(tab));
  }

  public holdsOpen(tab: Tab): boolean {
    return [...this.reserved].some(t => t.some(u => u.equals(tab)));
  }

  public keepSelection(from: Layout): void {
    this.update(this.layoutState().withSelectionOf(from));
  }

  public openDocument(tab: DocumentTab, isPreview: boolean = false, after: DocumentTab | null = null, activate: boolean = true): void {
    if (this.holds(tab, () => this.openDocument(tab, isPreview, after, activate)))
      return;
    this.early?.push(new EarlyDocument(tab, isPreview, after, activate, this.nextRequest()));
    this.postponed.delete(tab.key);
    const sets = this.tabSetsState();
    const joined = this.layoutState().isOpen(tab) ? null : sets.of(after);
    this.update(this.withFrozen(t => t.openDocument(tab, isPreview && this.previewTabs(), after, activate)), Object.isNull(joined) ? sets : sets.assign([tab], joined.id));
    if (activate)
      this.reveal(tab);
  }

  public openView(tab: ViewTab, isRevealing: boolean = true, side: DockSide | null = null): void {
    this.update(this.layoutState().openView(tab, this.registryState(), isRevealing, side));
  }

  public moveTab(tab: Tab, groupId: number, index: number, isRevealing: boolean): void {
    const layout = this.layoutState().moveTab(tab, groupId, index, isRevealing);
    this.update(layout, this.tabSetsState().assignByPlace(tab, layout));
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
    if (this.holds(tab, () => this.restoreDocument(tab, isPreview)))
      return;
    this.update(this.withFrozen(t => t.restoreDocument(tab, isPreview && this.previewTabs())));
  }

  public keep(tab: Tab): void {
    if (this.holds(tab, () => this.keep(tab)))
      return;
    this.update(this.layoutState().keep(tab));
  }

  public place(tab: Tab, target: DropTarget): void {
    const layout = target.place(this.layoutState(), tab, this.available());
    const sets = this.tabSetsState();
    if (target instanceof TabPairDropTarget)
      this.update(layout, sets.assign([tab], null).with(new TabSet(crypto.randomUUID(), String.empty, sets.nextColor(), false, [target.partner.key, tab.key])));
    else if (target instanceof TabDropTarget && Object.isNull(target.setId))
      this.placeOutside(layout, tab, sets.assign([tab], null));
    else
      this.update(layout, target instanceof TabDropTarget && !Object.isUndefined(target.setId) ? sets.assign([tab], target.setId) : sets.assignByPlace(tab, layout));
    this.keepShown(tab);
  }

  public joinSet(tab: Tab, id: string): void {
    const last = this.tabsOf(id).at(-1);
    const group = Object.isUndefined(last) ? null : this.layoutState().groupOf(last);
    if (Object.isUndefined(last) || Object.isNull(group) || !this.layoutState().takes(tab, group))
      return;
    const layout = group.has(tab) ? this.layoutState() : this.layoutState().moveTab(tab, group.id, group.tabs.findIndex(t => t.equals(last)) + 1);
    this.update(layout, this.tabSetsState().assign([tab], id));
  }

  public leaveSet(tab: Tab): void {
    const set = this.tabSetsState().of(tab);
    const layout = this.layoutState();
    const group = layout.groupOf(tab);
    if (Object.isNull(set) || Object.isNull(group))
      return;
    const others = group.tabs.filter(t => !t.equals(tab));
    const end = others.findLastIndex(t => set.has(t)) + 1;
    this.update(end === 0 ? layout : layout.withOrder(group.id, [...others.slice(0, end), tab, ...others.slice(end)]), this.tabSetsState().assign([tab], null));
  }

  public changeSets(change: (sets: TabSets) => TabSets): void {
    this.update(this.layoutState(), change(this.tabSetsState()));
  }

  public makeSet(tabs: readonly Tab[], set: TabSet): void {
    const layout = this.layoutState();
    const pane = TabSets.paneOf(set, layout);
    if (Object.isNull(pane))
      return;
    const others = tabs.filter(t => !pane.has(t));
    const gathered = others.reduce((from, t, index) => from.moveTab(t, pane.id, pane.tabs.length + index, false), layout);
    const active = others.length === 0 ? [] : layout.documents.tabs.filter(t => t.equals(layout.documents.active));
    this.update(active.reduce((from, t) => from.activate(t), gathered), this.tabSetsState().assign(tabs, null).with(set));
  }

  public placeSet(id: string, groupId: number, index: number): void {
    const layout = this.layoutState();
    const tabs = this.tabsOf(id);
    const shown = this.shownTabsOf(id);
    const group = layout.group(groupId);
    const [first] = shown;
    if (Object.isNull(group) || Object.isUndefined(first) || !tabs.every(t => layout.takes(t, group)))
      return;
    const available = this.available();
    const active = shown.find(t => available.groupOf(t)?.active?.equals(t) === true) ?? first;
    const isOther = (tab: Tab): boolean => !tabs.some(t => t.equals(tab));
    const others = group.tabs.filter(isOther);
    const next = available.group(groupId)?.tabs.slice(index).find(isOther) ?? null;
    const start = this.tabSetsState().outsideOf(others, Object.isNull(next) ? others.length : others.findIndex(t => t.equals(next)));
    const moved = tabs.reduce((from, t) => from.moveTab(t, groupId, group.tabs.length, false), layout);
    this.update(moved.withOrder(groupId, [...others.slice(0, start), ...tabs, ...others.slice(start)]).activate(active));
  }

  public tabsOf(id: string): readonly Tab[] {
    const set = this.tabSetsState().find(id);
    return Object.isNull(set) ? [] : this.layoutState().groups.flatMap(t => t.tabs).filter(t => set.has(t));
  }

  public shownTabsOf(id: string): readonly Tab[] {
    const set = this.shownTabSets().find(id);
    return Object.isNull(set) ? [] : this.available().groups.flatMap(t => t.tabs).filter(t => set.has(t));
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
    const frozen = this.frozenState();
    for (const tab of tabs.filter(t => frozen.has(t.key)))
      this.postponed.set(tab.key, tab);
    const closing = tabs.filter(t => !frozen.has(t.key));
    if (closing.length < tabs.length && closing.length === 0)
      return;
    this.update(closing.reduce((layout, t) => layout.close(t), this.layoutState()));
    this.labels.dropLooks(t => closing.some(u => u.equals(t)));
    for (const listener of [...this.closeListeners])
      listener(closing);
  }

  public freeze(tabs: readonly Tab[]): void {
    this.frozenState.update(t => new Set([...t, ...tabs.map(u => u.key)]));
  }

  public isCloseAsked(tab: Tab): boolean {
    return this.postponed.has(tab.key);
  }

  public thaw(tabs: readonly Tab[], closesPostponed: boolean): void {
    const keys = new Set(tabs.map(t => t.key));
    this.frozenState.update(t => new Set([...t].filter(u => !keys.has(u))));
    const asked = [...this.postponed.values()].filter(t => keys.has(t.key));
    for (const tab of asked)
      this.postponed.delete(tab.key);
    if (closesPostponed && asked.length > 0)
      this.closeTabs(asked);
  }

  public canToggleDock(side: DockSide): boolean {
    return !Object.isNull(this.available().dock(side).root) || !Object.isNull(this.layoutState().viewToShow(side, this.registryState()));
  }

  public isDockShown(side: DockSide): boolean {
    return this.shownLayout().withVisibleTabs(this.registryState()).dock(side).isExpanded && !this.geometry().closedSides.has(side);
  }

  public toggleDock(side: DockSide): void {
    if (Object.isNull(this.available().dock(side).root)) {
      this.fillDock(side);
      return;
    }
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

  public toggleAutoHide(side: DockSide): void {
    const layout = this.layoutState();
    this.update((this.geometry().closedSides.has(side) && layout.dock(side).isExpanded ? layout.toggleDock(side) : layout).toggleAutoHide(side));
    if (this.layoutState().dock(side).isExpanded)
      this.keepOpen(side);
  }

  public turn(side: DockSide, turn: DockTurn): void {
    this.turnsState.update(t => new Map(t).set(side, turn));
  }

  public endTurn(side: DockSide): void {
    if (this.turnsState().has(side))
      this.turnsState.update(t => new Map([...t].filter(([u]) => u !== side)));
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

  private fillDock(side: DockSide): void {
    const tab = this.layoutState().viewToShow(side, this.registryState());
    if (Object.isNull(tab))
      return;
    this.openView(tab, true, side);
    this.keepOpen(side);
  }

  private placeDock(side: DockSide, size: number): number | null {
    const layout = this.layoutState().resizeDock(side, Math.max(this.geometry().metrics.dockMinimum, size));
    if (side === DockSide.Bottom || layout.dock(side).isAutoHide && !layout.dock(side).isMaximized) {
      this.update(layout);
      return null;
    }
    const geometry = this.geometry();
    const other = side === DockSide.Left ? DockSide.Right : DockSide.Left;
    const shown = geometry.dock(other).width;
    const held = geometry.isCollapsed(other) || layout.dock(other).preferredTrack(geometry.metrics, geometry.width) <= shown + geometry.metrics.dockGap ? layout : layout.resizeDock(other, shown);
    const middle = Math.max(0, geometry.middle.width + geometry.dock(side).width - size);
    this.update(held.withMiddleSize(middle < Resources.middlePreferredSize ? middle : null));
    return middle;
  }

  private wideKey(): string | null {
    const active = this.layoutState().documents.active;
    return Object.isNull(active) || Object.isNull(this.registryState().preferredWidth(active.name)) ? null : active.key;
  }

  private keepShown(tab: Tab): void {
    if (this.isRehearsing)
      return;
    const layout = this.layoutState();
    const group = layout.groupOf(tab);
    const side = Object.isNull(group) ? null : layout.sideOf(group.id);
    if (!Object.isNull(side))
      this.keepOpen(side);
  }

  private reveal(tab: Tab): void {
    if (!this.isRehearsing)
      this.revealedState.set(new TabReveal(tab, (this.revealedState()?.sequence ?? 0) + 1));
  }

  private holds(tab: Tab, open: () => void): boolean {
    const isHeld = !this.isRehearsing && !this.isArriving && this.holdsOpen(tab);
    if (isHeld)
      this.held = [...this.held, [tab, open]];
    return isHeld;
  }

  private arrive({ arrive }: ILayoutDecision): void {
    this.isArriving = true;
    try {
      arrive?.();
    }
    finally {
      this.isArriving = false;
    }
  }

  private withFrozen(change: (layout: Layout) => Layout): Layout {
    const layout = this.layoutState();
    const changed = change(layout);
    const lost = layout.groups.flatMap(t => t.tabs).filter(t => this.frozenState().has(t.key) && !changed.isOpen(t));
    return lost.length === 0 ? changed : change(lost.reduce((from, t) => from.keep(t), layout));
  }

  private queueSave<T>(saveAsync: () => Promise<T>): Promise<T> {
    this.clearSaveTimer();
    const saving = this.writing.then(saveAsync);
    this.writing = saving.then(() => undefined, () => undefined);
    return saving;
  }

  private async writeLatestAsync(): Promise<boolean> {
    const layout = this.layoutState();
    const tabSets = this.tabSetsState();
    if (Object.isNull(this.saved))
      return false;
    if (layout === this.saved && tabSets === this.savedTabSets && LayoutService.isSame(this.titles(), this.savedTitles))
      return true;
    if (!this.startup.state().canSave)
      return false;
    const titles = this.titles();
    if (!await this.store.writeAsync(this.jsonWithout([])))
      return false;
    this.saved = layout;
    this.savedTabSets = tabSets;
    this.savedTitles = titles;
    this.isLoadedState.set(true);
    return true;
  }

  private jsonIfTaken({ arrive, goneIfTaken, listTitles }: ILayoutDecision, closing: readonly Tab[] = []): JsonObject {
    const [layout, tabSets, group] = [this.layoutState(), this.tabSetsState(), this.currentGroupId()];
    this.isRehearsing = true;
    try {
      arrive?.();
      return this.jsonWithout([...goneIfTaken, ...closing], listTitles?.());
    }
    finally {
      this.isRehearsing = false;
      this.layoutState.set(layout);
      this.tabSetsState.set(tabSets);
      this.currentGroupId.set(group);
    }
  }

  private jsonWithout(gone: readonly Tab[], arriving: ReadonlyMap<string, string> = new Map()): JsonObject {
    const layout = this.layoutState();
    const [keptLayout, keptSets] = gone.length === 0 ? [layout, this.tabSetsState()] : this.tabSetsState().settle(layout, gone.reduce((from, t) => from.close(t), layout));
    const titles = new Map([...this.titles(), ...arriving].filter(([key]) => !gone.some(t => t.key === key)));
    const titlesPart = titles.size === 0 ? {} : { [Resources.titlesField]: Object.fromEntries(titles) };
    const tabSetsPart = keptSets.sets.length === 0 ? {} : { [Resources.tabSetsField]: keptSets.toJson() };
    return { ...keptLayout.toJson(), ...titlesPart, ...tabSetsPart };
  }

  private restoreTitles(layout: Layout, titles: ReadonlyMap<string, string>): void {
    for (const tab of layout.groups.flatMap(t => t.tabs)) {
      const title = titles.get(tab.key);
      if (tab instanceof DocumentTab && !Object.isUndefined(title) && Object.isNull(this.labels.titleOf(tab)))
        this.labels.setTitle(tab, title);
    }
  }

  private restoreLooks(layout: Layout, looks: ReadonlyMap<string, DocumentLook>): void {
    for (const tab of layout.groups.flatMap(t => t.tabs)) {
      const look = looks.get(tab.key);
      if (!Object.isUndefined(look) && this.labels.lookOf(tab) === DocumentLook.none)
        this.labels.setLook(tab, look);
    }
  }

  private static isSame(titles: ReadonlyMap<string, string>, others: ReadonlyMap<string, string>): boolean {
    return titles.size === others.size && [...titles].every(([key, title]) => others.get(key) === title);
  }

  private read(saved: unknown): readonly [Layout, ReadonlyMap<string, string>, TabSets, ReadonlyMap<string, DocumentLook>] | null {
    try {
      return [LayoutReader.read(saved, this.formerDocumentNames), LayoutReader.readTitles(saved, this.formerDocumentNames), this.readTabSets(saved), LayoutReader.readLooks(saved)];
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      this.bridge.logError(null, Resources.formatLayoutDropped(error.message.slice(error.path.length + Resources.jsonPathSeparator.length)));
      return null;
    }
  }

  private readTabSets(saved: unknown): TabSets {
    try {
      return LayoutReader.readTabSets(saved, this.formerDocumentNames);
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      this.bridge.logError(null, Resources.formatTabSetsDropped(error.message));
      return TabSets.empty;
    }
  }

  private placeOutside(layout: Layout, tab: Tab, sets: TabSets): void {
    this.update(layout.documentGroups.filter(t => t.has(tab)).reduce((from, pane) => {
      const others = pane.tabs.filter(t => !t.equals(tab));
      const start = sets.outsideOf(others, pane.tabs.findIndex(t => t.equals(tab)));
      return from.withOrder(pane.id, [...others.slice(0, start), tab, ...others.slice(start)]);
    }, layout), sets);
  }

  private update(changed: Layout, changedSets: TabSets = this.tabSetsState()): void {
    const from = this.layoutState();
    if (changed === from && changedSets === this.tabSetsState())
      return;
    const [layout, sets] = changedSets.settle(from, changed.selectShown(from, this.registryState()));
    if (sets !== this.tabSetsState())
      this.tabSetsState.set(sets);
    if (layout === from) {
      this.scheduleSave();
      return;
    }
    if (!this.isRehearsing)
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
    const decision = this.deciding;
    const closing = [...this.postponed.values()];
    const saving = Object.isNull(decision) ? this.writeLatestAsync()
      : this.store.writeAsync(this.jsonIfTaken(decision, closing), this.jsonWithout(closing), decision.move);
    void saving.catch((error: unknown) => this.errors.handleError(error));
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
