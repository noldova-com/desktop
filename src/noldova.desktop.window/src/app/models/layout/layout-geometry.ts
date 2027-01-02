/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../../resources.js";
import { BottomDockSpan } from "../../enums/bottom-dock-span.js";
import { DockSide } from "../../enums/dock-side.js";
import { SplitAxis } from "../../enums/split-axis.js";
import { ShellViews } from "../shell-views.js";
import { Bounds } from "./bounds.js";
import type { Dock } from "./dock.js";
import type { DockTurn } from "./dock-turn.js";
import { DockYield } from "./dock-yield.js";
import type { GroupFrame } from "./group-frame.js";
import type { Layout } from "./layout.js";
import { LayoutFit } from "./layout-fit.js";
import type { LayoutMetrics } from "./layout-metrics.js";
import type { SplitHandle } from "./split-handle.js";
import type { ViewRegistry } from "./view-registry.js";
import type { WindowRowRoom } from "./window-row-room.js";

export class LayoutGeometry {
  private readonly registry: ViewRegistry;
  private readonly layout: Layout;
  private readonly across: LayoutFit;
  private readonly down: LayoutFit;
  private readonly dockBounds: Readonly<Record<DockSide, Bounds>>;
  private readonly iconSides: ReadonlySet<DockSide>;
  private readonly yielded: DockYield;
  private readonly railBounds: ReadonlyMap<DockSide, Bounds>;
  private readonly rooms: ReadonlyMap<DockSide, number>;
  private readonly overHandles: ReadonlyMap<SplitHandle, DockSide>;
  private readonly turns: ReadonlyMap<DockSide, DockTurn>;
  public readonly width: number;
  public readonly height: number;
  public readonly metrics: LayoutMetrics;
  public readonly area: Bounds;
  public readonly middle: Bounds;
  public readonly frames: readonly GroupFrame[];
  public readonly pages: readonly GroupFrame[];
  public readonly restored: LayoutGeometry | null;
  public readonly isMaximized: boolean;
  public readonly handles: readonly SplitHandle[];

  public constructor(width: number, height: number, layout: Layout, registry: ViewRegistry, metrics: LayoutMetrics, iconSides: ReadonlySet<DockSide> = new Set(), yielded: DockYield = DockYield.none,
    turns: ReadonlyMap<DockSide, DockTurn> = new Map(), room: WindowRowRoom | null = null) {
    const shown = layout.withVisibleTabs(registry);
    const maximized = shown.maximizedSide;
    const turned = new Map([...turns].filter(([t]) => Object.isNull(maximized) && shown.dock(t).isExpanded));
    const tabbed = [...turned.keys()].reduce((current, t) => current.withAutoHide(t, false), shown);
    const visible = tabbed.spanAroundMaximized();
    const fitYield = Object.isNull(maximized) ? yielded : new DockYield(0, new Set(), null);
    const margin = metrics.margin;
    const gap = metrics.dockGap;
    const over = visible.docks.filter(t => t.isOver);
    const fitting = (dock: Dock): Dock => dock.isOver ? dock.withCollapsed(true) : dock;
    const sides = [fitting(visible.dock(DockSide.Left)), fitting(visible.dock(DockSide.Right))];
    const railed = new Set(sides.filter(t => (iconSides.has(t.side) || visible.dock(t.side).isOver) && !Object.isNull(t.root)).map(t => t.side));
    const rail = (side: DockSide): number => railed.has(side) ? metrics.strip + gap : 0;
    const isFull = visible.bottomSpan === BottomDockSpan.Full;
    const middleMinimum = (axis: SplitAxis): number => Object.isNull(maximized) ? visible.middle.minimumLength(axis, metrics) : 0;
    const across = LayoutFit.of(width, 2 * margin + rail(DockSide.Left) + rail(DockSide.Right), sides, middleMinimum(SplitAxis.Horizontal), metrics, railed, fitYield);
    const upright = Math.max(middleMinimum(SplitAxis.Vertical), ...(isFull ? this.uprightMinimums(sides, across, metrics) : []));
    const below = new DockYield(0, new Set(), fitYield.kept === DockSide.Bottom ? DockSide.Bottom : null);
    const down = LayoutFit.of(height, margin, [fitting(visible.dock(DockSide.Bottom))], upright, metrics, new Set(), below);
    const inner = Math.max(0, height - margin);
    const covered = (side: DockSide, track: number): number => (turned.get(side)?.cover ?? 0) * Math.max(0, track - (railed.has(side) ? 0 : metrics.strip + gap));
    const [coveredLeft, coveredRight] = [covered(DockSide.Left, across.track(DockSide.Left)), covered(DockSide.Right, across.track(DockSide.Right))];
    const documentsHeight = down.middle + covered(DockSide.Bottom, down.track(DockSide.Bottom));
    const sideHeight = isFull ? documentsHeight : inner;
    const left = Math.max(0, across.track(DockSide.Left) - gap);
    const right = Math.max(0, across.track(DockSide.Right) - gap);
    const fitted = new Bounds(margin + rail(DockSide.Left) + across.track(DockSide.Left) - coveredLeft, 0, across.middle + coveredLeft + coveredRight, documentsHeight);
    const area = new Bounds(margin, 0, Math.max(0, width - 2 * margin), inner);
    const bottomSpan = isFull ? area : fitted;
    const frames: GroupFrame[] = [];
    const handles: SplitHandle[] = [];
    const pages: GroupFrame[] = [];
    this.width = width;
    this.height = height;
    this.registry = registry;
    this.layout = visible;
    this.across = across;
    this.down = down;
    this.area = area;
    this.iconSides = iconSides;
    this.yielded = yielded;
    this.metrics = metrics;
    this.turns = turned;
    const sideStrip = (side: DockSide): Bounds => new Bounds(side === DockSide.Left ? margin : width - margin - metrics.strip, 0, metrics.strip, sideHeight);
    const bottomStrip = new Bounds(bottomSpan.x, Math.max(0, inner - metrics.strip), bottomSpan.width, metrics.strip);
    this.railBounds = new Map([...new Set([...railed, ...turned.keys()])].map(t => [t, t === DockSide.Bottom ? bottomStrip : sideStrip(t)]));
    this.dockBounds = {
      [DockSide.Left]: new Bounds(margin + rail(DockSide.Left), 0, left, sideHeight),
      [DockSide.Right]: new Bounds(width - margin - rail(DockSide.Right) - right, 0, right, sideHeight),
      [DockSide.Bottom]: new Bounds(bottomSpan.x, down.middle + gap, bottomSpan.width, Math.max(0, down.track(DockSide.Bottom) - gap))
    };
    const rooms = new Map<DockSide, number>();
    if (over.length > 0) {
      const rails = new Map(this.railBounds);
      const bounds = { ...this.dockBounds };
      const stripTrack = (side: DockSide): number => railed.has(side) ? rail(side) : visible.dock(side).isExpanded && !across.isCollapsed(side) ? 0 : across.track(side);
      const start = area.x + stripTrack(DockSide.Left);
      const end = area.right - stripTrack(DockSide.Right);
      for (const dock of over) {
        const strip = rails.get(dock.side) ?? bounds[dock.side];
        rails.set(dock.side, strip);
        const covers = LayoutGeometry.covers(dock);
        const from = covers && dock.side === DockSide.Left ? strip.x : start;
        const to = covers && dock.side === DockSide.Right ? strip.right : end;
        const room = Math.max(0, dock.side === DockSide.Bottom ? strip.y - gap : to - from);
        const size = Math.min(room, Math.max(dock.minimumSize(metrics), dock.preferredSize(metrics, dock.side === DockSide.Bottom ? height : width)));
        rooms.set(dock.side, room);
        bounds[dock.side] = dock.side === DockSide.Bottom ? new Bounds(strip.x, strip.y - gap - size, strip.width, size)
          : new Bounds(dock.side === DockSide.Left ? from : to - size, 0, size, sideHeight);
      }
      this.railBounds = rails;
      this.dockBounds = bounds;
    }
    this.rooms = rooms;
    const isMaximized = !Object.isNull(maximized) && !this.isCollapsed(maximized);
    const middle = isMaximized ? new Bounds(fitted.x, 0, 0, 0) : fitted;
    if (isMaximized)
      this.dockBounds = { ...this.dockBounds, [maximized]: this.dockBounds[maximized].union(fitted) };
    const overHandles = new Map<SplitHandle, DockSide>();
    for (const dock of visible.docks.filter(t => !this.isCollapsed(t.side))) {
      const own: SplitHandle[] = [];
      dock.root?.arrange(this.dockBounds[dock.side], dock.side, frames, this.isOver(dock.side) ? own : handles, metrics);
      for (const handle of own)
        overHandles.set(handle, dock.side);
    }
    handles.push(...overHandles.keys());
    this.overHandles = overHandles;
    visible.middle.arrange(isMaximized ? area : middle, null, pages, isMaximized ? [] : handles, metrics);
    if (!isMaximized)
      frames.push(...pages);
    this.middle = middle;
    this.frames = frames;
    this.pages = pages;
    const restore = (length: number): LayoutGeometry => new LayoutGeometry(width, length, layout.withoutMaximized(), registry, metrics, iconSides, yielded, turns);
    this.restored = isMaximized ? room?.arrange(restore) ?? restore(height) : null;
    this.isMaximized = isMaximized;
    this.handles = handles;
  }

  public get concealed(): readonly GroupFrame[] {
    return this.restored?.pages ?? [];
  }

  public get restoredShift(): number {
    return Object.isNull(this.restored) ? 0 : this.height - this.restored.height;
  }

  public get mounted(): readonly GroupFrame[] {
    return [...this.frames, ...this.concealed];
  }

  public get closedSides(): ReadonlySet<DockSide> {
    return new Set([...this.across.collapsed, ...this.down.collapsed]);
  }

  public get yieldedSides(): ReadonlySet<DockSide> {
    return this.restored?.closedSides ?? this.closedSides;
  }

  public get isKeeping(): boolean {
    return this.restored?.isKeeping ?? (this.across.isKeeping || this.down.isKeeping);
  }

  public dock(side: DockSide): Bounds {
    return this.dockBounds[side];
  }

  public rail(side: DockSide): Bounds | null {
    return this.railBounds.get(side) ?? null;
  }

  public withBottomSpan(span: BottomDockSpan): LayoutGeometry {
    return span === this.layout.bottomSpan ? this : new LayoutGeometry(this.width, this.height, this.layout.withBottomSpan(span), this.registry, this.metrics, this.iconSides, this.yielded, this.turns);
  }

  public isShown(side: DockSide): boolean {
    return !Object.isNull(this.layout.dock(side).root);
  }

  public isCollapsed(side: DockSide): boolean {
    return this.layout.dock(side).isCollapsed || this.fitOf(side).isCollapsed(side);
  }

  public isOver(side: DockSide): boolean {
    return this.layout.dock(side).isOver || this.isTurned(side);
  }

  public isTurned(side: DockSide): boolean {
    return this.turns.has(side) && !this.isCollapsed(side);
  }

  public isHiding(side: DockSide): boolean {
    return this.isTurned(side) ? this.turns.get(side)?.isHiding === true : this.layout.dock(side).isOver;
  }

  public overSideOf(handle: SplitHandle): DockSide | null {
    return this.overHandles.get(handle) ?? null;
  }

  public coversStrip(side: DockSide): boolean {
    return this.isHiding(side) && LayoutGeometry.covers(this.layout.dock(side));
  }

  public uncovers(side: DockSide): boolean {
    return this.isOver(side) && LayoutGeometry.covers(this.layout.dock(side));
  }

  public extentOf(side: DockSide, bounds: Bounds): number {
    switch (side) {
      case DockSide.Left:
        return bounds.right - this.area.x;
      case DockSide.Right:
        return this.area.right - bounds.x;
      default:
        return this.area.bottom - bounds.y;
    }
  }

  public beyond(side: DockSide, bounds: Bounds): Bounds {
    switch (side) {
      case DockSide.Left:
        return new Bounds(bounds.right, 0, Math.max(0, this.area.right - bounds.right), this.area.height);
      case DockSide.Right:
        return new Bounds(this.area.x, 0, Math.max(0, bounds.x - this.area.x), this.area.height);
      default:
        return new Bounds(this.area.x, 0, this.area.width, bounds.y);
    }
  }

  public maximumSize(side: DockSide): number {
    return this.rooms.get(side) ?? this.fitOf(side).maximumSize(side);
  }

  public frameOf(groupId: number): GroupFrame | null {
    return this.frames.find(t => t.group.id === groupId) ?? null;
  }

  public sidePreview(side: DockSide): Bounds {
    const dock = this.layout.dock(side);
    const edge = Resources.dockEdges[side];
    if (this.isShown(side) && !this.isCollapsed(side))
      return this.dock(side).edgeHalf(edge, this.metrics.gap);
    const span = this.spanOf(side);
    return span.edgeStrip(edge, Math.min(span.length(dock.axis), Math.max(this.metrics.dockMinimum, dock.preferredSize(this.metrics, side === DockSide.Bottom ? this.height : this.width))));
  }

  private static covers(dock: Dock): boolean {
    return dock.side !== DockSide.Bottom && dock.root?.groups.some(t => ShellViews.tabsTab.equals(t.active)) === true;
  }

  private uprightMinimums(sides: readonly Dock[], across: LayoutFit, metrics: LayoutMetrics): readonly number[] {
    return sides.flatMap(t => Object.isNull(t.root) || t.isCollapsed || across.isCollapsed(t.side) ? [] : [t.root.minimumLength(SplitAxis.Vertical, metrics)]);
  }

  private spanOf(side: DockSide): Bounds {
    const isFull = this.layout.bottomSpan === BottomDockSpan.Full;
    if (side === DockSide.Bottom)
      return isFull ? this.area : new Bounds(this.middle.x, 0, this.middle.width, this.area.height);
    const left = this.railTrack(DockSide.Left);
    const right = this.railTrack(DockSide.Right);
    return new Bounds(this.area.x + left, 0, this.area.width - left - right, isFull ? this.down.middle : this.area.height);
  }

  private railTrack(side: DockSide): number {
    return this.railBounds.has(side) ? this.metrics.strip + this.metrics.dockGap : 0;
  }

  private fitOf(side: DockSide): LayoutFit {
    return side === DockSide.Bottom ? this.down : this.across;
  }
}
