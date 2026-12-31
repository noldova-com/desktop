/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../../../resources.js";
import type { DockSide } from "../../enums/dock-side.js";
import type { SplitAxis } from "../../enums/split-axis.js";
import type { LayoutMetrics } from "./layout-metrics.js";
import type { LayoutNode } from "./layout.node.js";
import type { ViewRegistry } from "./view-registry.js";

export class Dock {
  public readonly side: DockSide;
  public readonly root: LayoutNode | null;
  public readonly size: number | null;
  public readonly isCollapsed: boolean;
  public readonly isMaximized: boolean;
  public readonly isFolded: boolean;
  public readonly isAutoHide: boolean;
  public readonly closedViews: readonly string[];

  public constructor(side: DockSide, root: LayoutNode | null, size: number | null, isCollapsed: boolean, isMaximized: boolean = false, isFolded: boolean = false,
    isAutoHide: boolean = false, closedViews: readonly string[] = []) {
    if (!Object.isNull(size) && !(Number.isFinite(size) && size >= 0))
      throw new ArgumentOutOfRangeException(Resources.sizeParameterName, size, Resources.invalidSize);

    this.side = side;
    this.root = root;
    this.size = size;
    this.isCollapsed = isCollapsed;
    this.isMaximized = isMaximized;
    this.isFolded = isFolded;
    this.isAutoHide = isAutoHide;
    this.closedViews = closedViews;
  }

  public static createEmpty(side: DockSide): Dock {
    return new Dock(side, null, null, true);
  }

  public get axis(): SplitAxis {
    return Resources.edgeAxes[Resources.dockEdges[this.side]];
  }

  public get isExpanded(): boolean {
    return !Object.isNull(this.root) && !this.isCollapsed;
  }

  public get isOver(): boolean {
    return this.isAutoHide && this.isExpanded && !this.isMaximized;
  }

  public minimumSize(metrics: LayoutMetrics): number {
    return Math.max(metrics.dockMinimum, this.groupsMinimumSize(metrics));
  }

  public groupsMinimumSize(metrics: LayoutMetrics): number {
    return this.root?.minimumLength(this.axis, metrics) ?? 0;
  }

  public preferredSize(metrics: LayoutMetrics, length: number): number {
    const full = Resources.dockFullSizeLengths[this.side];
    const fallback = metrics.dockSizes[this.side];
    return this.size ?? (Object.isNull(full) ? fallback : fallback * Math.min(1, length / full));
  }

  public preferredTrack(metrics: LayoutMetrics, length: number): number {
    if (Object.isNull(this.root))
      return 0;
    if (this.isCollapsed)
      return metrics.strip + metrics.dockGap;
    return Math.max(this.preferredSize(metrics, length), this.minimumSize(metrics)) + metrics.dockGap;
  }

  public holds(groupId: number): boolean {
    return this.root?.groups.some(t => t.id === groupId) ?? false;
  }

  public withRoot(root: LayoutNode | null): Dock {
    return root === this.root ? this : new Dock(this.side, root, this.size, this.isCollapsed, this.isMaximized, this.isFolded, this.isAutoHide, this.closedViews);
  }

  public withSize(size: number | null): Dock {
    return size === this.size ? this : new Dock(this.side, this.root, size, this.isCollapsed, this.isMaximized, this.isFolded, this.isAutoHide, this.closedViews);
  }

  public withCollapsed(isCollapsed: boolean): Dock {
    return isCollapsed === this.isCollapsed ? this : new Dock(this.side, this.root, this.size, isCollapsed, this.isMaximized, this.isFolded, this.isAutoHide, this.closedViews);
  }

  public withMaximized(isMaximized: boolean): Dock {
    return isMaximized === this.isMaximized ? this : new Dock(this.side, this.root, this.size, this.isCollapsed, isMaximized, this.isFolded, this.isAutoHide, this.closedViews);
  }

  public withAutoHide(isAutoHide: boolean): Dock {
    return isAutoHide === this.isAutoHide ? this : new Dock(this.side, this.root, this.size, this.isCollapsed, this.isMaximized, this.isFolded, isAutoHide, this.closedViews);
  }

  public fold(): Dock {
    if (this.isAutoHide)
      return this.withCollapsed(true).withMaximized(false);
    return this.isExpanded ? new Dock(this.side, this.root, this.size, true, false, true, false, this.closedViews) : this.withMaximized(false);
  }

  public unfold(): Dock {
    return this.isFolded ? new Dock(this.side, this.root, this.size, false, false, false, this.isAutoHide, this.closedViews) : this.withMaximized(false);
  }

  public withClosedView(name: string): Dock {
    return new Dock(this.side, this.root, this.size, this.isCollapsed, this.isMaximized, this.isFolded, this.isAutoHide,
      [name, ...this.closedViews.filter(t => t !== name)]);
  }

  public withVisibleTabs(registry: ViewRegistry): Dock {
    return this.withRoot(this.root?.withVisibleTabs(registry) ?? null);
  }

  public toJson(): JsonObject {
    return {
      [Resources.rootField]: this.root?.toJson() ?? null, [Resources.sizeField]: this.size, [Resources.collapsedField]: this.isCollapsed || this.isOver,
      ...this.isMaximized ? { [Resources.maximizedField]: true } : {},
      ...this.isFolded ? { [Resources.foldedField]: true } : {},
      ...this.isAutoHide ? { [Resources.autoHideField]: true } : {},
      ...this.closedViews.length === 0 ? {} : { [Resources.closedViewsField]: [...this.closedViews] }
    };
  }
}
