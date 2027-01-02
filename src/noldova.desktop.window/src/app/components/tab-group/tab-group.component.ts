/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { NgTemplateOutlet } from "@angular/common";
import {
  Component, DestroyRef, ElementRef, type Signal, type TemplateRef, type WritableSignal, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild
} from "@angular/core";

import "@noldova/context.core";
import {
  ContextMenuTriggerDirective, IconButtonComponent, MenuComponent, MenuItemComponent, MenuSeparatorComponent, MenuTriggerDirective, OverlayAlignment, OverlaySide,
  PanelCardComponent, PanelSurface, TabComponent, TooltipDirective
} from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import { TabScrollerDirective } from "../../directives/tab-scroller.directive.js";
import { AccentEdgeReach } from "../../enums/accent-edge-reach.js";
import type { AccentEdgeSide } from "../../enums/accent-edge-side.js";
import { DockSide } from "../../enums/dock-side.js";
import type { CommandRow } from "../../models/command-row.js";
import type { GroupFrame } from "../../models/layout/group-frame.js";
import { DocumentTab } from "../../models/layout/document-tab.js";
import type { Tab } from "../../models/layout/tab.js";
import type { TabSet } from "../../models/layout/tab-set.js";
import type { TabGroup } from "../../models/layout/tab-group.js";
import type { StripItem } from "../../models/strip-item.js";
import type { SubmenuRow } from "../../models/submenu-row.js";
import { AccentEdgeService } from "../../services/accent-edge.service.js";
import { AutoHideService } from "../../services/auto-hide.service.js";
import { CloseCheckService } from "../../services/close-check.service.js";
import { CommandService } from "../../services/command.service.js";
import { LayoutService } from "../../services/layout.service.js";
import { TabDestinationsService } from "../../services/tab-destinations.service.js";
import { TabDragService } from "../../services/tab-drag.service.js";
import { TabFocusService } from "../../services/tab-focus.service.js";
import { TabLabelService } from "../../services/tab-label.service.js";
import { TabSetMenuService } from "../../services/tab-set-menu.service.js";
import { TabWindowMenuService } from "../../services/tab-window-menu.service.js";
import { TabSetService } from "../../services/tab-set.service.js";
import { TabRenameService } from "../../services/tab-rename.service.js";
import { TabRowService } from "../../services/tab-row.service.js";
import { TabStripService } from "../../services/tab-strip.service.js";
import { WindowRowTabsService } from "../../services/window-row-tabs.service.js";
import { WindowTranslucencyService } from "../../services/window-translucency.service.js";
import { PlaceMenuComponent } from "../place-menu/place-menu.component.js";
import { TabSetHeadComponent } from "../tab-set-head/tab-set-head.component.js";
import { TabRowActionsComponent } from "../tab-row-actions/tab-row-actions.component.js";

@Component({
  selector: "nol-tab-group",
  imports: [
    ContextMenuTriggerDirective, IconButtonComponent, MenuComponent, MenuItemComponent, MenuSeparatorComponent, MenuTriggerDirective, NgTemplateOutlet, PanelCardComponent, PlaceMenuComponent,
    TabComponent, TabRowActionsComponent, TabScrollerDirective, TabSetHeadComponent, TooltipDirective
  ],
  templateUrl: "./tab-group.component.html",
  styleUrl: "./tab-group.component.css",
  host: {
    "[attr.data-group]": "group().id",
    "[class.nol-tab-group-concealed]": "isConcealed()",
    "[attr.data-side]": "frame().side",
    "[class.nol-tab-group-over]": "isOver()",
    "[attr.data-over]": "isOver() ? frame().side : null",
    "[attr.inert]": "isLeaving() || isConcealed() ? '' : null",
    "(pointerenter)": "autoHide.enter(frame().side)",
    "(pointerleave)": "autoHide.leave(frame().side)",
    "[attr.data-edges]": "edges()",
    "[attr.data-dock-edges]": "dockEdges()",
    "[class.nol-tab-group-see-through]": "isSeeThrough()",
    "[style.--nol-document-row-start.px]": "isDocumentsAtRow() ? rowStart() : null",
    "[style.--nol-document-row-end.px]": "isDocumentsAtRow() ? rowEnd() : null",
    "[class.nol-tab-group-at-row]": "isAtWindowRow()",
    "[class.nol-tab-group-header-at-row]": "isHeaderAtRow()",
    "[class.nol-tab-group-header-below-row]": "isHeaderBelowRow()",
    "[style.--nol-dock-row-left.rem]": "isHeaderAtRow() ? rowInsets().left : null",
    "[style.--nol-dock-row-right.rem]": "isHeaderAtRow() ? rowInsets().right : null",
    "[style.left.rem]": "frame().bounds.x",
    "[style.--nol-window-row-height.rem]": "isConcealed() && isDocumentsAtRow() ? resources.sharedWindowRowRem : null",
    "[style.top.rem]": "frame().bounds.y + (isConcealed() ? layout.geometry().restoredShift : 0)",
    "[style.width.rem]": "frame().bounds.width",
    "[style.height]": "resources.formatGroupHeight(frame().bounds.height, isAtWindowRow())",
    "(focusin)": "onFocus($event)",
    "(keydown)": "onKey($event)"
  }
})
export class TabGroupComponent {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly commands: CommandService = inject(CommandService);
  private readonly checks: CloseCheckService = inject(CloseCheckService);
  private readonly accents: AccentEdgeService = inject(AccentEdgeService);
  private readonly translucency: WindowTranslucencyService = inject(WindowTranslucencyService);
  private readonly overflowTrigger: Signal<MenuTriggerDirective | undefined> = viewChild("overflowTrigger", { read: MenuTriggerDirective });
  private readonly barTemplate: Signal<TemplateRef<unknown>> = viewChild.required<TemplateRef<unknown>>("bar");
  private readonly listTemplate: Signal<TemplateRef<unknown>> = viewChild.required<TemplateRef<unknown>>("list");
  private readonly barElement: Signal<ElementRef<HTMLElement> | undefined> = viewChild("barElement", { read: ElementRef });
  private readonly bodyElement: Signal<ElementRef<HTMLElement>> = viewChild.required("bodyElement", { read: ElementRef });

  protected readonly autoHide: AutoHideService = inject(AutoHideService);
  protected readonly isOver: Signal<boolean> = computed(() => {
    const side = this.frame().side;
    return !Object.isNull(side) && this.layout.geometry().isOver(side);
  });
  protected readonly isLeaving: Signal<boolean> = computed(() => {
    const side = this.frame().side;
    return this.isOver() && !Object.isNull(side) && this.autoHide.leaving().has(side);
  });
  protected readonly scroller: Signal<TabScrollerDirective | undefined> = viewChild(TabScrollerDirective);
  protected readonly isOverflowing: Signal<boolean> = computed(() => this.scroller()?.isOverflowing() ?? false);
  protected readonly isCompact: Signal<boolean> = computed(() => this.scroller()?.isCompact() ?? false);
  protected readonly resources: typeof Resources = Resources;
  protected readonly windowRowTabs: WindowRowTabsService = inject(WindowRowTabsService);
  protected readonly below: OverlaySide = OverlaySide.below;
  protected readonly besides: OverlaySide = OverlaySide.end;
  protected readonly end: OverlayAlignment = OverlayAlignment.End;
  protected readonly layout: LayoutService = inject(LayoutService);
  protected readonly drag: TabDragService = inject(TabDragService);
  protected readonly labels: TabLabelService = inject(TabLabelService);
  protected readonly renames: TabRenameService = inject(TabRenameService);
  protected readonly tabRows: TabRowService = inject(TabRowService);
  protected readonly group: Signal<TabGroup> = computed(() => this.frame().group);
  protected readonly rowActions: Signal<readonly (CommandRow | SubmenuRow)[]> = computed(() => this.tabRows.rowsOf(this.group()));
  protected readonly tabSets: TabSetService = inject(TabSetService);
  protected readonly items: Signal<readonly StripItem[]> = computed(() => this.tabSets.itemsOf(this.group()));
  protected readonly setsShown: Signal<readonly TabSet[]> = computed(() => this.items().flatMap(t => Object.isNull(t.tab) && !Object.isNull(t.set) ? [t.set] : []));
  protected readonly tabCount: Signal<number> = computed(() => this.items().filter(t => !Object.isNull(t.tab)).length);
  protected readonly headsWidth: WritableSignal<number> = signal(0);
  protected readonly accentSides: Signal<readonly AccentEdgeSide[]> = computed(() => this.accents.sidesOf(this.group()));
  protected readonly isAccentOnContent: Signal<boolean> = computed(() => this.accents.reachOf(this.group()) === AccentEdgeReach.Content);
  protected readonly contentTop: WritableSignal<number> = signal(0);
  protected readonly surface: Signal<PanelSurface> = computed(() => Object.isNull(this.frame().side) ? PanelSurface.Panel : PanelSurface.Shell);
  protected readonly isShell: Signal<boolean> = computed(() => this.surface() === PanelSurface.Shell);
  protected readonly isStripCut: Signal<boolean> = computed(() => this.translucency.isFaded() && !this.isBrowserStyle());
  protected readonly isSeeThrough: Signal<boolean> = computed(() => this.translucency.isSeeThrough(this.group().active));
  protected readonly isInWindowRow: Signal<boolean> = computed(() => this.windowRowTabs.holds(this.group().id));
  protected readonly keepsBar: Signal<boolean> = computed(() => !Object.isNull(this.frame().side) || this.windowRowTabs.keepsBar(this.group().id));
  protected readonly isBarAway: Signal<boolean> = computed(() => this.isInWindowRow() || !Object.isNull(this.listSide()));
  protected readonly isBrowserStyle: Signal<boolean> = computed(() => this.windowRowTabs.isBrowserStyle && Object.isNull(this.frame().side));
  protected readonly listSide: Signal<DockSide | null> = computed(() => Object.isNull(this.frame().side) ? this.windowRowTabs.listSide() : null);
  protected readonly isAcross: Signal<boolean> = computed(() => this.listSide() === DockSide.Bottom && this.windowRowTabs.isListFolded());
  protected readonly isVertical: Signal<boolean> = computed(() => !Object.isNull(this.listSide()) && !this.isAcross());
  protected readonly isQuiet: Signal<boolean> = computed(() => this.windowRowTabs.shownPart()?.group.id !== this.group().id);
  protected readonly tabTooltipSide: Signal<OverlaySide> = computed(() => {
    const side = this.listSide();
    return Object.isNull(side) ? OverlaySide.below : Resources.dockStripTooltipSides[side];
  });
  protected readonly isAtWindowRow: Signal<boolean> = computed(() => this.windowRowTabs.isGroupAtTop(this.frame()));
  protected readonly rowInsets: Signal<{ readonly left: number; readonly right: number }> = computed(() => this.windowRowTabs.insetsOf(this.frame().bounds, this.frame().side));
  protected readonly isHeaderAtRow: Signal<boolean> = computed(() => !Object.isNull(this.frame().side) && this.windowRowTabs.hasHeaderRoom(this.frame().bounds, this.frame().side));
  protected readonly isHeaderBelowRow: Signal<boolean> = computed(() => !Object.isNull(this.frame().side) && this.isAtWindowRow() && !this.isHeaderAtRow());
  protected readonly isDocumentsAtRow: Signal<boolean> = computed(() => this.isAtWindowRow() && Object.isNull(this.frame().side));
  protected readonly isBelowWindowRow: Signal<boolean> = computed(() => {
    const active = this.group().active;
    return this.isDocumentsAtRow() && !(active instanceof DocumentTab && this.layout.registry().drawsWindowRow(active.name));
  });
  protected readonly rowStart: Signal<number> = computed(() => this.frame().bounds.x === this.windowRowTabs.pagesPlace().geometry.middle.x ? this.windowRowTabs.rowStart() : 0);
  protected readonly rowEnd: Signal<number> = computed(() => this.frame().bounds.right === this.windowRowTabs.pagesPlace().geometry.middle.right ? this.windowRowTabs.rowEnd() : 0);
  protected readonly edges: Signal<string | null> = computed(() => Resources.formatEdges(this.windowRowTabs.groupEdgesOf(this.frame())));
  protected readonly dockEdges: Signal<string | null> = computed(() => Resources.formatEdges(this.windowRowTabs.dockEdgesOf(this.frame().bounds, this.frame().side)));
  protected readonly foldedRows: Signal<readonly (CommandRow | SubmenuRow)[]> = computed(() => this.isBrowserStyle() ? [] : this.rowActions());
  protected readonly hasPanelActions: Signal<boolean> = computed(() => !this.isInWindowRow() || this.windowRowTabs.hasPanelActions);
  protected readonly panelId: Signal<string> = computed(() => `${Resources.tabPanelIdPrefix}${this.group().id}`);
  protected readonly isDropAtEnd: Signal<boolean> = computed(() => this.drag.isDropBefore(this.group().id, this.group().tabs.length));
  protected readonly activeTabId: Signal<string | null> = computed(() => {
    const index = this.group().tabs.findIndex(t => t.equals(this.group().active));
    return index < 0 ? null : this.tabId(index);
  });
  protected readonly header: Signal<Tab | null> = computed(() => {
    const side = this.frame().side;
    return !Object.isNull(side) && side !== DockSide.Bottom && this.layout.iconSides().has(side) ? this.group().active : null;
  });
  protected readonly hideSide: Signal<DockSide | null> = computed(() => {
    const side = this.frame().side;
    return !Object.isNull(side) && this.layout.layout().dock(side).root?.cornerGroup.id === this.group().id ? side : null;
  });

  protected readonly isMaximized: Signal<boolean> = computed(() => {
    const side = this.hideSide();
    return !Object.isNull(side) && this.layout.layout().maximizedSide === side;
  });

  public readonly frame = input.required<GroupFrame>();
  public readonly isConcealed = input<boolean>(false);

  public constructor() {
    const strips = inject(TabStripService);
    inject(TabDestinationsService);
    inject(TabSetMenuService);
    inject(TabWindowMenuService);
    effect(() => strips.setOverflowing(this.group().id, this.isOverflowing()));
    effect(() => {
      const group = this.group();
      untracked(() => this.tabFocus.followActive(group.tabs, group.active));
    });
    effect(() => {
      const trigger = this.overflowTrigger();
      if (!Object.isUndefined(trigger) && strips.takeListRequest(this.group().id)) {
        trigger.open();
        trigger.getMenu()?.focusFirstItem(Resources.keyboardFocusOrigin);
      }
    });
    effect(() => {
      const [bar, list] = [this.barTemplate(), this.listTemplate()];
      const isListed = !this.isConcealed() || this.windowRowTabs.isPanel();
      const row = this.isInWindowRow() ? bar : null;
      const shown = isListed ? Object.isNull(this.listSide()) ? row : list : null;
      for (const template of [bar, list].filter(t => t !== shown))
        this.windowRowTabs.withdraw(this.group().id, template);
      if (!Object.isNull(shown))
        this.windowRowTabs.show(this.group().id, shown);
    });
    effect(onCleanup => {
      if (!this.isAccentOnContent())
        return;
      const body = this.bodyElement().nativeElement;
      const measure = (): void => this.contentTop.set(body.getBoundingClientRect().top - this.host.getBoundingClientRect().top);
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(body);
      onCleanup(() => observer.disconnect());
    });
    afterRenderEffect({
      read: () => {
        this.items();
        this.tabSets.card();
        const heads = [...this.barElement()?.nativeElement.querySelectorAll(Resources.tabSetHeadSelector) ?? []];
        this.headsWidth.set(heads.reduce((sum: number, t: Element) => sum + t.getBoundingClientRect().width, 0));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      strips.setOverflowing(this.group().id, false);
      for (const template of [this.barTemplate(), this.listTemplate()])
        this.windowRowTabs.withdraw(this.group().id, template);
    });
  }

  protected tabId(index: number): string {
    return `${Resources.tabIdPrefix}${this.group().id}${Resources.tabIdSeparator}${index}`;
  }

  protected keepFocus(): void {
    const { tabs, active } = this.group();
    for (const tab of tabs.filter(t => t.equals(active)))
      this.tabFocus.focusTabIfLost(tab);
  }

  protected choose(tab: Tab): void {
    this.layout.activate(tab);
    this.tabFocus.focus(tab);
  }

  protected onTabPointerDown(tab: Tab, event: PointerEvent): void {
    if (!tab.equals(this.renames.editing()))
      this.drag.begin(tab, event);
  }

  protected onSetPointerDown(set: TabSet, event: PointerEvent): void {
    for (const first of this.group().tabs.filter(t => set.has(t)).slice(0, 1))
      this.drag.begin(first, event, set.id);
  }

  protected onTabClick(tab: Tab, event: MouseEvent): void {
    if (!Object.isNull(this.listSide()))
      this.autoHide.choose(event);
    if (event.detail > 0)
      this.tabFocus.focusContent(tab);
  }

  protected close(tab: Tab): void {
    const active = this.host.ownerDocument.activeElement;
    const hadFocus = this.host.contains(active) || this.barElement()?.nativeElement.contains(active) === true;
    this.checks.close([tab], () => {
      if (hadFocus)
        this.focusAfterClose();
    });
  }

  protected pressButton(tab: Tab, command: string): void {
    this.commands.run(command, { [Resources.tabArgument]: tab.key });
  }

  protected onTabDoubleClick(tab: Tab): void {
    if (this.renames.canRename(tab))
      this.renames.begin(tab);
    else
      this.commands.run(Resources.keepTabCommand, { [Resources.tabArgument]: tab.key });
  }

  protected closeAll(): void {
    this.checks.close(this.group().tabs, () => this.focusAfterClose());
  }

  private focusAfterClose(): void {
    const next = this.layout.activeAfterClose(this.group().id);
    if (Object.isNull(next))
      return;
    if (!Object.isNull(this.listSide()) && this.autoHide.pointed() === this.listSide())
      this.tabFocus.focusTabIfLost(next);
    else
      this.tabFocus.focusPage(next);
  }

  protected onFocus(event: FocusEvent): void {
    if (!(event.target instanceof Element && !Object.isNull(event.target.closest(Resources.tabListSelector))))
      this.layout.focusGroup(this.group().id);
  }

  protected onKey(event: KeyboardEvent): void {
    const side = this.frame().side;
    if (event.key !== Resources.escapeKey || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || Object.isNull(side)
      || this.layout.layout().maximizedSide !== side)
      return;
    event.preventDefault();
    this.layout.toggleMaximized(side);
  }

  protected onStripKey(event: KeyboardEvent, strip: HTMLElement): void {
    const stops = this.items();
    const heads = [...strip.querySelectorAll<HTMLElement>(Resources.tabSetHeadSelector)];
    const target = heads.find(t => event.composedPath().includes(t)) ?? null;
    const current = stops.findIndex(t => Object.isNull(target) ? t.tab?.equals(this.group().active) : Object.isNull(t.tab) && t.key === target.dataset[Resources.tabSetData]);
    const key = event.ctrlKey || event.metaKey || event.altKey ? String.empty : event.key;
    const active = this.group().active;
    if (key === Resources.renameKey && Object.isNull(target) && !Object.isNull(active) && this.renames.canRename(active)) {
      event.preventDefault();
      this.renames.begin(active);
      return;
    }
    const stop = stops[this.indexFor(this.isVertical() ? Resources.listKeys.get(key) ?? String.empty : key, current, stops.length)];
    if (Object.isUndefined(stop))
      return;
    event.preventDefault();
    if (Object.isNull(stop.tab))
      heads.find(t => t.dataset[Resources.tabSetData] === stop.key)?.focus();
    else
      this.choose(stop.tab);
  }

  private indexFor(key: string, current: number, count: number): number {
    switch (key) {
      case Resources.arrowLeftKey:
        return (current - 1 + count) % count;
      case Resources.arrowRightKey:
        return (current + 1) % count;
      case Resources.homeKey:
        return 0;
      case Resources.endKey:
        return count - 1;
      default:
        return -1;
    }
  }
}
