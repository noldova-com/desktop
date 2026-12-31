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
import { BottomDockSpan } from "../../enums/bottom-dock-span.js";
import { DockSide } from "../../enums/dock-side.js";
import type { PanelEdge } from "../../enums/panel-edge.js";
import { SplitAxis } from "../../enums/split-axis.js";
import { Dock } from "./dock.js";
import { DocumentGroup } from "./document-group.js";
import type { DocumentTab } from "./document-tab.js";
import type { LayoutNode } from "./layout.node.js";
import { SplitPart } from "./split-part.js";
import { SplitNode } from "./split.node.js";
import type { Tab } from "./tab.js";
import { TabGroup } from "./tab-group.js";
import { ToolbarLayout } from "./toolbar-layout.js";
import type { ViewRegistry } from "./view-registry.js";
import type { ViewType } from "./view-type.js";
import { ViewTab } from "./view-tab.js";

export class Layout {
  private readonly dockSides: Readonly<Record<DockSide, Dock>>;

  public readonly middle: LayoutNode;
  public readonly documentGroups: readonly TabGroup[];
  public readonly firstDocuments: TabGroup;
  public readonly documents: TabGroup;
  public readonly bottomSpan: BottomDockSpan;
  public readonly toolbars: ToolbarLayout;
  public readonly viewToolbars: ReadonlyMap<string, ToolbarLayout>;
  public readonly middleSize: number | null;

  public constructor(docks: readonly Dock[], middle: LayoutNode | null, bottomSpan: BottomDockSpan = BottomDockSpan.Full, toolbars: ToolbarLayout = ToolbarLayout.EMPTY, activeDocumentsId?: number,
    middleSize: number | null = null, viewToolbars: ReadonlyMap<string, ToolbarLayout> = new Map()) {
    const documents = middle?.groups.filter(t => t.isDocuments) ?? [];
    const [first] = documents;
    if (Object.isNull(middle) || Object.isUndefined(first))
      throw new ArgumentException(Resources.missingDocumentsGroup, Resources.middleParameterName);
    const docked = docks.flatMap(t => t.root?.groups ?? []);
    const tabs = [...docked, ...middle.groups].flatMap(t => t.tabs);
    const ids = [...docks.flatMap(t => t.root?.nodeIds ?? []), ...middle.nodeIds];
    if (docked.some(t => t.isDocuments))
      throw new ArgumentException(Resources.documentsInDock, Resources.docksParameterName);
    if (new Set(docks.map(t => t.side)).size !== docks.length)
      throw new ArgumentException(Resources.repeatedDock, Resources.docksParameterName);
    if (new Set(tabs.map(t => t.key)).size !== tabs.length)
      throw new ArgumentException(Resources.repeatedTab);
    if (new Set(ids).size !== ids.length)
      throw new ArgumentException(Resources.repeatedNodeId);
    if (!Object.isNull(middleSize) && !(middleSize >= 0 && middleSize <= Resources.middlePreferredSize))
      throw new ArgumentException(Resources.invalidMiddleSize, Resources.middleSizeParameterName);

    this.dockSides = {
      [DockSide.Left]: Layout.dockOn(DockSide.Left, docks),
      [DockSide.Right]: Layout.dockOn(DockSide.Right, docks),
      [DockSide.Bottom]: Layout.dockOn(DockSide.Bottom, docks)
    };
    this.middle = middle;
    this.documentGroups = documents;
    this.firstDocuments = first;
    this.documents = documents.find(t => t.id === activeDocumentsId) ?? first;
    this.bottomSpan = bottomSpan;
    this.toolbars = toolbars;
    this.viewToolbars = viewToolbars;
    this.middleSize = middleSize;
  }

  public static createDefault(registry: ViewRegistry): Layout {
    let id = Resources.documentsGroupId;
    const docks = Object.values(DockSide).map(side => {
      const views = Layout.inDefaultOrder(registry.views.filter(t => t.isShownByDefault && t.defaultSide === side));
      const heads = views.filter((t, index) => views.findIndex(u => u.defaultGroup === t.defaultGroup) === index).sort((a, b) => a.defaultGroup - b.defaultGroup);
      const groups = heads.map(head => new TabGroup(++id, views.filter(t => t.defaultGroup === head.defaultGroup).map(t => new ViewTab(t.name)), new ViewTab(head.name)));
      const [first] = groups;
      const root = groups.length > 1 ? new SplitNode(++id, side === DockSide.Bottom ? SplitAxis.Horizontal : SplitAxis.Vertical, groups.map(t => new SplitPart(t, 1))) : first ?? null;
      return new Dock(side, root, null, Object.isNull(root) || registry.startsCollapsed(side));
    });
    return new Layout(docks, DocumentGroup.createEmpty());
  }

  public get docks(): readonly Dock[] {
    return Object.values(DockSide).map(t => this.dockSides[t]);
  }

  public get groups(): readonly TabGroup[] {
    return [...this.docks.flatMap(t => t.root?.groups ?? []), ...this.middle.groups];
  }

  public dock(side: DockSide): Dock {
    return this.dockSides[side];
  }

  public group(id: number): TabGroup | null {
    return this.groups.find(t => t.id === id) ?? null;
  }

  public groupOf(tab: Tab): TabGroup | null {
    return this.groups.find(t => t.has(tab)) ?? null;
  }

  public sideOf(groupId: number): DockSide | null {
    return this.docks.find(t => t.holds(groupId))?.side ?? null;
  }

  public isOpen(tab: Tab): boolean {
    return !Object.isNull(this.groupOf(tab));
  }

  public openView(tab: ViewTab, registry: ViewRegistry, isRevealing: boolean = true, side: DockSide | null = null): Layout {
    if (this.isOpen(tab))
      return isRevealing ? this.activate(tab) : this.showInGroup(tab);
    const dock = this.dock(side ?? registry.view(tab.name).defaultSide);
    const root = dock.root;
    const opened = Object.isNull(root) ? new TabGroup(this.nextId, [tab], tab) : root.withGroup(root.cornerGroup.insert(tab, root.cornerGroup.tabs.length));
    const placed = dock.withRoot(opened);
    return this.withDock(isRevealing ? placed.withCollapsed(false) : placed);
  }

  public openDocument(tab: DocumentTab, isPreview: boolean = false, after: DocumentTab | null = null, activate: boolean = true): Layout {
    if (this.isOpen(tab)) {
      const shown = activate ? this.activate(tab) : this;
      return isPreview ? shown : shown.keep(tab);
    }
    const group = Object.isNull(after) ? null : this.groupOf(after);
    if (!activate) {
      const target = group ?? this.documents;
      return this.withGroup(target.add(tab, Object.isNull(group) ? target.tabs.length : target.tabs.findIndex(t => t.equals(after)) + 1, isPreview));
    }
    if (Object.isNull(group))
      return this.withGroup(isPreview ? this.documents.openPreview(tab) : this.documents.insert(tab, this.documents.tabs.length)).reveal(this.documents.id);
    const index = group.tabs.findIndex(t => t.equals(after)) + 1;
    return this.withGroup(isPreview ? group.openPreview(tab, index) : group.insert(tab, index)).reveal(group.id).focusDocuments(group.id);
  }

  public restoreDocument(tab: DocumentTab, isPreview: boolean): Layout {
    if (this.isOpen(tab))
      return isPreview ? this : this.keep(tab);
    return this.withGroup(this.documents.append(tab, isPreview));
  }

  public keepPreviews(): Layout {
    return this.groups.flatMap(t => Object.isNull(t.preview) ? [] : [t.preview]).reduce<Layout>((layout, t) => layout.keep(t), this);
  }

  public focusDocuments(groupId: number): Layout {
    return groupId === this.documents.id || !this.documentGroups.some(t => t.id === groupId) ? this : new Layout(this.docks, this.middle, this.bottomSpan, this.toolbars, groupId, this.middleSize, this.viewToolbars);
  }

  public takes(tab: Tab, group: TabGroup): boolean {
    return group.accepts(tab) && !this.keepsToDocks(tab, group);
  }

  public canSplit(tab: Tab, groupId: number): boolean {
    const target = this.group(groupId);
    if (Object.isNull(target) || (!tab.isMovable && !target.isDocuments) || this.keepsToDocks(tab, target))
      return false;
    return !this.isOnlyTabOf(tab, target) || this.keepsEmptyDocuments(tab, target);
  }

  public keep(tab: Tab): Layout {
    const group = this.groupOf(tab);
    return Object.isNull(group) ? this : this.withGroup(group.keep(tab));
  }

  public close(tab: Tab): Layout {
    const group = this.groupOf(tab);
    const side = Object.isNull(group) ? null : this.sideOf(group.id);
    const layout = this.without(tab);
    return Object.isNull(side) || !tab.reopensInDock ? layout : layout.withDock(layout.dock(side).withClosedView(tab.name));
  }

  public viewToShow(side: DockSide, registry: ViewRegistry): ViewTab | null {
    const ordered = Layout.inDefaultOrder(registry.views.filter(t => t.defaultSide === side));
    const first = [...ordered].sort((a, b) => a.defaultGroup - b.defaultGroup).map(t => t.name);
    const tabs = [...this.dock(side).closedViews, ...first].filter(t => registry.canShowView(t)).map(t => new ViewTab(t));
    return tabs.find(t => t.reopensInDock && !this.isOpen(t)) ?? null;
  }

  public activate(tab: Tab): Layout {
    const group = this.groupOf(tab);
    return Object.isNull(group) ? this : this.withGroup(group.activate(tab)).reveal(group.id).focusDocuments(group.id);
  }

  public withSelectionOf(other: Layout): Layout {
    const shown = other.documentGroups.reduce<Layout>((layout, t) => Object.isNull(t.active) ? layout : layout.showInGroup(t.active), this).focusDocuments(other.documents.id);
    return new Layout(other.docks, shown.middle, shown.bottomSpan, shown.toolbars, shown.documents.id, shown.middleSize, shown.viewToolbars);
  }

  public hasSelectionOf(other: Layout): boolean {
    const [active, others] = [this.documents.active, other.documents.active];
    return this.documents.id === other.documents.id && this.maximizedSide === other.maximizedSide && (active?.equals(others) ?? Object.isNull(others));
  }

  public showInGroup(tab: Tab): Layout {
    const group = this.groupOf(tab);
    return Object.isNull(group) ? this : this.withGroup(group.activate(tab));
  }

  public moveTab(tab: Tab, groupId: number, index: number, isRevealing: boolean = true): Layout {
    const target = this.group(groupId);
    if (Object.isNull(target) || !this.takes(tab, target))
      return this;
    const layout = target.has(tab) ? this : this.without(tab);
    const moved = layout.withGroup(target.insert(this.openOf(tab), index));
    return (isRevealing ? moved.reveal(groupId) : moved).focusDocuments(groupId);
  }

  public withOrder(groupId: number, tabs: readonly Tab[]): Layout {
    return this.groups.filter(t => t.id === groupId).reduce<Layout>((layout, t) => layout.withGroup(t.ordered(tabs)), this);
  }

  public splitGroup(tab: Tab, groupId: number, edge: PanelEdge): Layout {
    if (!this.canSplit(tab, groupId))
      return this;
    const layout = this.without(tab);
    const open = this.openOf(tab);
    const added = open.isMovable ? new TabGroup(layout.nextId, [open], open) : new DocumentGroup([open], open, null, layout.nextId);
    return layout.withRegions(t => t.splitGroup(groupId, added, edge, added.id + 1)).reveal(added.id).focusDocuments(added.id);
  }

  public dockOnSide(tab: Tab, side: DockSide): Layout {
    if (!tab.isMovable)
      return this;
    const source = this.groupOf(tab);
    if (!Object.isNull(source) && this.dock(side).root === source && source.tabs.length === 1)
      return this.withDock(this.dock(side).withCollapsed(false));
    const layout = this.without(tab);
    const dock = layout.dock(side);
    const open = this.openOf(tab);
    const added = new TabGroup(layout.nextId, [open], open);
    const root = Object.isNull(dock.root) ? added : SplitNode.beside(dock.root, added, Resources.dockEdges[side], added.id + 1);
    return layout.withDock(dock.withRoot(root).withCollapsed(false));
  }

  public get maximizedSide(): DockSide | null {
    return this.docks.find(t => t.isMaximized && t.isExpanded)?.side ?? null;
  }

  public spanAroundMaximized(): Layout {
    return this.maximizedSide === DockSide.Bottom ? this.withBottomSpan(BottomDockSpan.Between) : this;
  }

  public toggleMaximized(side: DockSide): Layout {
    const isMaximizing = this.maximizedSide !== side && this.dock(side).isExpanded;
    const restored = this.docks.map(t => t.unfold());
    return new Layout(isMaximizing ? restored.map(t => t.side === side ? t.withMaximized(true) : t.fold()) : restored, this.middle, this.bottomSpan, this.toolbars,
      this.documents.id, this.middleSize, this.viewToolbars);
  }

  public toggleDock(side: DockSide): Layout {
    return this.withDock(this.dock(side).withCollapsed(!this.dock(side).isCollapsed));
  }

  public withAutoHide(side: DockSide, isAutoHide: boolean): Layout {
    return this.withDock(this.dock(side).withAutoHide(isAutoHide));
  }

  public toggleAutoHide(side: DockSide): Layout {
    const dock = this.dock(side);
    return this.withDock(dock.isAutoHide ? dock.withAutoHide(false).withCollapsed(Object.isNull(dock.root)) : dock.withAutoHide(true));
  }

  public resizeDock(side: DockSide, size: number | null): Layout {
    return this.withDock(this.dock(side).withSize(size));
  }

  public withBottomSpan(span: BottomDockSpan): Layout {
    return span === this.bottomSpan ? this : new Layout(this.docks, this.middle, span, this.toolbars, this.documents.id, this.middleSize, this.viewToolbars);
  }

  public toolbarsOf(band: string | null): ToolbarLayout {
    return Object.isNull(band) ? this.toolbars : this.viewToolbars.get(band) ?? ToolbarLayout.EMPTY;
  }

  public withToolbars(toolbars: ToolbarLayout, band: string | null = null): Layout {
    if (toolbars === this.toolbarsOf(band))
      return this;
    return Object.isNull(band) ? new Layout(this.docks, this.middle, this.bottomSpan, toolbars, this.documents.id, this.middleSize, this.viewToolbars)
      : new Layout(this.docks, this.middle, this.bottomSpan, this.toolbars, this.documents.id, this.middleSize, new Map([...this.viewToolbars, [band, toolbars]]));
  }

  public withMiddleSize(size: number | null): Layout {
    return size === this.middleSize ? this : new Layout(this.docks, this.middle, this.bottomSpan, this.toolbars, this.documents.id, size, this.viewToolbars);
  }

  public resizeSplit(split: SplitNode): Layout {
    return this.withRegions(t => t.withSplit(split));
  }

  public reset(registry: ViewRegistry): Layout {
    const fresh = Layout.createDefault(registry);
    const documents = this.documentGroups.flatMap(t => t.tabs).filter(t => !t.isMovable);
    const active = documents.find(t => t.equals(this.documents.active)) ?? documents[0] ?? null;
    const preview = documents.find(t => t.equals(this.documents.preview)) ?? documents.find(t => this.documentGroups.some(u => t.equals(u.preview))) ?? null;
    return fresh.withGroup(new DocumentGroup(documents, active, preview));
  }

  public withVisibleTabs(registry: ViewRegistry): Layout {
    return this.copy(this.docks.map(t => t.withVisibleTabs(registry)), this.middle.withVisibleTabs(registry)).withoutEmptyDocuments();
  }

  public selectShown(from: Layout, registry: ViewRegistry): Layout {
    return this.groups.reduce<Layout>((layout, t) => layout.withGroup(t.selectShown(from.group(t.id), registry)), this);
  }

  public toJson(): JsonObject {
    return {
      [Resources.versionField]: Resources.layoutFormatVersion,
      [Resources.docksField]: Object.fromEntries(this.docks.map(t => [t.side, t.toJson()])),
      [Resources.middleField]: this.middle.toJson(),
      [Resources.bottomSpanField]: this.bottomSpan,
      [Resources.activeDocumentsField]: this.documentGroups.findIndex(t => t.id === this.documents.id),
      ...this.toolbars.isEmpty ? {} : { [Resources.toolbarsField]: this.toolbars.toJson() },
      ...this.viewToolbars.size === 0 ? {} : { [Resources.viewToolbarsField]: Object.fromEntries([...this.viewToolbars].map(([band, t]) => [band, t.toJson()])) },
      ...Object.isNull(this.middleSize) ? {} : { [Resources.middleSizeField]: this.middleSize }
    };
  }

  private get nextId(): number {
    return Math.max(...this.docks.flatMap(t => t.root?.nodeIds ?? []), ...this.middle.nodeIds) + 1;
  }

  private static inDefaultOrder(views: readonly ViewType[]): readonly ViewType[] {
    return [...views].sort((a, b) => (a.defaultOrder ?? Number.MAX_SAFE_INTEGER) - (b.defaultOrder ?? Number.MAX_SAFE_INTEGER));
  }

  private static dockOn(side: DockSide, docks: readonly Dock[]): Dock {
    return docks.find(t => t.side === side) ?? Dock.createEmpty(side);
  }

  private openOf(tab: Tab): Tab {
    return this.groupOf(tab)?.tabs.find(t => t.equals(tab)) ?? tab;
  }

  private withGroup(group: TabGroup): Layout {
    return this.withRegions(t => t.withGroup(group));
  }

  private keepsToDocks(tab: Tab, group: TabGroup): boolean {
    return tab.staysInDock && Object.isNull(this.sideOf(group.id));
  }

  private isOnlyTabOf(tab: Tab, group: TabGroup): boolean {
    return group.has(tab) && group.tabs.length === 1;
  }

  private keepsEmptyDocuments(tab: Tab, group: TabGroup): boolean {
    return group.isDocuments && tab.isMovable && this.documentGroups.length === 1;
  }

  private without(tab: Tab): Layout {
    const group = this.groupOf(tab);
    if (Object.isNull(group))
      return this;
    const rest = group.without(tab);
    return Object.isNull(rest) || (rest.isDocuments && rest.tabs.length === 0 && this.documentGroups.length > 1)
      ? this.withoutGroup(group.id) : this.withGroup(rest);
  }

  private withoutGroup(id: number): Layout {
    const ids = this.documentGroups.map(t => t.id);
    const index = ids.indexOf(id);
    return this.copy(this.docks.map(t => t.withRoot(t.root?.withoutGroup(id) ?? null)), this.middle.withoutGroup(id), id === this.documents.id ? ids[index - 1] ?? ids[index + 1] : this.documents.id);
  }

  private withoutEmptyDocuments(): Layout {
    const empty = this.documentGroups.filter(t => t.tabs.length === 0);
    const kept = empty.length === this.documentGroups.length ? empty[0] : undefined;
    return empty.filter(t => t !== kept).reduce<Layout>((layout, t) => layout.withoutGroup(t.id), this);
  }

  private withRegions(change: (node: LayoutNode) => LayoutNode): Layout {
    return this.copy(this.docks.map(t => Object.isNull(t.root) ? t : t.withRoot(change(t.root))), change(this.middle));
  }

  private withDock(dock: Dock): Layout {
    return this.copy(this.docks.map(t => t.side === dock.side ? dock : t), this.middle);
  }

  private reveal(groupId: number): Layout {
    const side = this.sideOf(groupId);
    return Object.isNull(side) ? this.withoutMaximized() : this.withDock(this.dock(side).withCollapsed(false));
  }

  private withoutMaximized(): Layout {
    return Object.isNull(this.maximizedSide) ? this
      : new Layout(this.docks.map(t => t.unfold()), this.middle, this.bottomSpan, this.toolbars, this.documents.id, this.middleSize, this.viewToolbars);
  }

  private copy(docks: readonly Dock[], middle: LayoutNode | null, documentsId: number | undefined = this.documents.id): Layout {
    if (middle === this.middle && docks.every(t => t === this.dock(t.side)) && documentsId === this.documents.id)
      return this;
    const maximized = this.maximizedSide;
    const isEnded = !Object.isNull(maximized) && docks.some(t => t.side === maximized ? !t.isExpanded : t.isExpanded && !this.dock(t.side).isExpanded);
    return new Layout(isEnded ? docks.map(t => t.unfold()) : docks, middle, this.bottomSpan, this.toolbars, documentsId, this.middleSize, this.viewToolbars);
  }
}
