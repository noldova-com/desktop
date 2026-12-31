/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Signal, afterRenderEffect, computed, inject, input, untracked } from "@angular/core";

import "@noldova/context.core";
import {
  AppearanceService, ContextMenuTriggerDirective, IconButtonComponent, OverlaySide, PanelCardComponent, PanelSurface, SashComponent, SashOrientation, ToolbarDirective, ToolbarItemDirective, ToolbarOrientation,
  TooltipDirective, ViewBadgeComponent
} from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import { DockGoal } from "../../enums/dock-goal.js";
import { DockSide } from "../../enums/dock-side.js";
import { PanelEdge } from "../../enums/panel-edge.js";
import { Bounds } from "../../models/layout/bounds.js";
import type { Dock } from "../../models/layout/dock.js";
import type { LayoutNode } from "../../models/layout/layout.node.js";
import { DockStripIcon } from "../../models/layout/dock-strip-icon.js";
import type { Tab } from "../../models/layout/tab.js";
import { TabDropTarget } from "../../models/layout/tab-drop-target.js";
import type { TabGroup } from "../../models/layout/tab-group.js";
import { AutoHideService } from "../../services/auto-hide.service.js";
import { DockSlideService } from "../../services/dock-slide.service.js";
import { LayoutService } from "../../services/layout.service.js";
import { TabFocusService } from "../../services/tab-focus.service.js";
import { TabDragService } from "../../services/tab-drag.service.js";
import { TabLabelService } from "../../services/tab-label.service.js";
import { WindowRowTabsService } from "../../services/window-row-tabs.service.js";
import { WindowTranslucencyService } from "../../services/window-translucency.service.js";
import { TabListComponent } from "../tab-list/tab-list.component.js";
import { ShellViews } from "../../models/shell-views.js";
import { PlaceMenuComponent } from "../place-menu/place-menu.component.js";

@Component({
  selector: "nol-dock",
  imports: [ContextMenuTriggerDirective, IconButtonComponent, PanelCardComponent, PlaceMenuComponent, SashComponent, TabListComponent, ToolbarDirective, ToolbarItemDirective, TooltipDirective, ViewBadgeComponent],
  templateUrl: "./dock.component.html",
  styleUrl: "./dock.component.css",
  host: {
    "[attr.data-side]": "side()",
    "[class.nol-dock-collapsed]": "isCollapsed()"
  }
})
export class DockComponent {
  private readonly appearance: AppearanceService = inject(AppearanceService);
  private readonly slides: DockSlideService = inject(DockSlideService);
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly documentTabs: WindowRowTabsService = inject(WindowRowTabsService);
  private readonly translucency: WindowTranslucencyService = inject(WindowTranslucencyService);

  protected readonly resources: typeof Resources = Resources;
  protected readonly surface: Signal<PanelSurface> = computed(() => this.translucency.isFaded() ? PanelSurface.Clear : PanelSurface.Shell);
  protected readonly layout: LayoutService = inject(LayoutService);
  protected readonly labels: TabLabelService = inject(TabLabelService);
  protected readonly drag: TabDragService = inject(TabDragService);
  protected readonly dock: Signal<Dock> = computed(() => this.layout.layout().dock(this.side()));
  protected readonly autoHide: AutoHideService = inject(AutoHideService);
  protected readonly goal: Signal<DockGoal> = computed(() => {
    if (this.autoHide.leaving().has(this.side()))
      return DockGoal.Closed;
    return this.layout.geometry().isTurned(this.side()) ? DockGoal.Docked : DockGoal.Open;
  });
  protected readonly isOver: Signal<boolean> = computed(() => this.layout.geometry().isOver(this.side()));
  protected readonly outside: Signal<Bounds | null> = computed(() => {
    const former = this.autoHide.former();
    return former?.side === this.side() ? this.layout.geometry().beyond(this.side(), former.bounds) : null;
  });
  protected readonly bounds: Signal<Bounds> = computed(() => this.layout.geometry().dock(this.side()));
  protected readonly isShown: Signal<boolean> = computed(() => this.layout.geometry().isShown(this.side()));
  protected readonly isCollapsed: Signal<boolean> = computed(() => this.layout.geometry().isCollapsed(this.side()));
  protected readonly orientation: Signal<SashOrientation> = computed(() => this.side() === DockSide.Bottom ? SashOrientation.Horizontal : SashOrientation.Vertical);
  protected readonly size: Signal<number> = computed(() => this.bounds().length(this.dock().axis));
  protected readonly minimumSize: Signal<number> = computed(() => Math.min(this.dock().minimumSize(this.layout.geometry().metrics), this.size()));
  protected readonly isVertical: Signal<boolean> = computed(() => this.side() !== DockSide.Bottom);
  protected readonly tooltipSide: Signal<OverlaySide> = computed(() => Resources.dockStripTooltipSides[this.side()]);
  protected readonly isRail: Signal<boolean> = computed(() => !Object.isNull(this.layout.geometry().rail(this.side())));
  protected readonly stripBounds: Signal<Bounds | null> = computed(() => this.layout.geometry().rail(this.side()) ?? (this.isCollapsed() ? this.bounds() : null));
  protected readonly stripOrientation: Signal<ToolbarOrientation> = computed(() => this.isVertical() ? ToolbarOrientation.Vertical : ToolbarOrientation.Horizontal);
  protected readonly axis: Signal<string> = computed(() => this.isVertical() ? Resources.verticalOrientation : Resources.horizontalOrientation);
  protected readonly separatorOrientation: Signal<string> = computed(() => this.isVertical() ? Resources.horizontalOrientation : Resources.verticalOrientation);
  protected readonly sash: Signal<Bounds> = computed(() => {
    const bounds = this.bounds();
    const { gap, dockGap } = this.layout.geometry().metrics;
    const lead = dockGap === 0 ? gap * Resources.sashPageShare : gap;
    switch (this.side()) {
      case DockSide.Left:
        return new Bounds(bounds.right + lead - gap, bounds.y, gap, bounds.height);
      case DockSide.Right:
        return new Bounds(bounds.x - lead, bounds.y, gap, bounds.height);
      default:
        return new Bounds(bounds.x, bounds.y - lead, bounds.width, gap);
    }
  });
  protected readonly isOverEdge: boolean = this.documentTabs.isBrowserStyle;
  protected readonly hasSash: Signal<boolean> = computed(() => !this.isCollapsed() && !(this.isOverEdge && this.layout.layout().maximizedSide === this.side()));

  public readonly side = input.required<DockSide>();

  public constructor() {
    afterRenderEffect(() => {
      const isOver = this.isOver();
      const goal = this.goal();
      untracked(() => this.slides.follow(this.side(), isOver ? goal : null, () => this.autoHide.finish(this.side())));
    });
  }

  protected iconsOf(root: LayoutNode): readonly (readonly DockStripIcon[])[] {
    const groups = root.groups.map(t => [t, t.tabs.filter(u => u.isAvailable(this.layout.registry()) && !u.equals(this.layout.hidden()))] as const).filter(([, tabs]) => tabs.length > 0);
    return groups.map(([group, tabs], position) => tabs.map((tab, index) => {
      const previous = index === 0 ? groups[position - 1] : undefined;
      const before = Object.isUndefined(previous) ? new TabDropTarget(group.id, index) : new TabDropTarget(previous[0].id, previous[1].length);
      return new DockStripIcon(group, tab, before, new TabDropTarget(group.id, index + 1));
    }));
  }

  protected isTabList(tab: Tab): boolean {
    return (this.documentTabs.foldedSide() === this.side() || this.documentTabs.isPanel() && this.layout.geometry().coversStrip(this.side())) && tab.equals(ShellViews.tabsTab);
  }

  protected isAtWindowTop(box: Bounds, side: DockSide | null = null): boolean {
    return this.documentTabs.isAtWindowTop(box, side);
  }

  protected isTopTaken(box: Bounds): boolean {
    return this.documentTabs.isTopTaken(box);
  }

  protected edgesOf(strip: Bounds): string | null {
    return Resources.formatEdges(this.documentTabs.edgesOf(strip).filter(t => t !== PanelEdge.Top || !this.isTopTaken(strip)));
  }

  protected innerEdgesOf(strip: Bounds): string | null {
    return Resources.formatEdges(this.documentTabs.stripEdgesOf(strip));
  }

  protected cornerOf(strip: Bounds): Bounds {
    const { dockGap } = this.layout.geometry().metrics;
    return new Bounds(this.side() === DockSide.Right ? strip.x - dockGap : strip.x, strip.y, strip.width + dockGap, 0);
  }

  protected encode(target: TabDropTarget): string {
    return `${target.groupId}${Resources.dropTargetSeparator}${target.index}`;
  }

  protected isShowing(group: TabGroup, tab: Tab): boolean {
    return !this.isCollapsed() && tab.equals(group.active);
  }

  protected toggle(group: TabGroup, tab: Tab, event: MouseEvent): void {
    if (this.isShowing(group, tab))
      this.autoHide.toggle(this.side());
    else {
      this.layout.activate(tab);
      if (event.detail > 0 || this.isOver())
        this.tabFocus.focusContent(tab);
      else if (!this.isRail())
        this.tabFocus.focus(tab);
    }
  }

  protected pixels(rem: number): number {
    return Math.round(rem * this.appearance.typography().rootSize);
  }

  protected resize(delta: number): void {
    const rem = delta / this.appearance.typography().rootSize;
    const grow = this.side() === DockSide.Left ? rem : -rem;
    const size = Math.max(this.minimumSize(), Math.min(this.layout.geometry().maximumSize(this.side()), this.size() + grow));
    this.layout.resizeDock(this.side(), size);
  }
}
