/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FocusTrapFactory } from "@angular/cdk/a11y";
import { Component, DestroyRef, ElementRef, type Signal, type WritableSignal, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from "@angular/core";

import { AppearanceService } from "@noldova/ui.components.angular";

import { DockSide } from "../../enums/dock-side.js";
import type { ContributionMatch } from "../../models/contribution-match.js";
import type { Bounds } from "../../models/layout/bounds.js";
import { ShellViews } from "../../models/shell-views.js";
import type { GroupFrame } from "../../models/layout/group-frame.js";
import { LayoutMetrics } from "../../models/layout/layout-metrics.js";
import { AutoHideService } from "../../services/auto-hide.service.js";
import { LayoutService } from "../../services/layout.service.js";
import { StartupService } from "../../services/startup.service.js";
import { TabFocusService } from "../../services/tab-focus.service.js";
import { WindowPartHostService } from "../../services/window-part-host.service.js";
import { WindowRowTabsService } from "../../services/window-row-tabs.service.js";
import { WindowTranslucencyService } from "../../services/window-translucency.service.js";
import { DockComponent } from "../dock/dock.component.js";
import { DockingGuidesComponent } from "../docking-guides/docking-guides.component.js";
import { EmptyWindowComponent } from "../empty-window/empty-window.component.js";
import { PlaceholderContentComponent } from "../placeholder-content/placeholder-content.component.js";
import { SplitSashComponent } from "../split-sash/split-sash.component.js";
import { TabGroupComponent } from "../tab-group/tab-group.component.js";
import { TabSlotComponent } from "../tab-slot/tab-slot.component.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-workspace",
  imports: [DockComponent, DockingGuidesComponent, EmptyWindowComponent, PlaceholderContentComponent, SplitSashComponent, TabGroupComponent, TabSlotComponent],
  templateUrl: "./workspace.component.html",
  styleUrl: "./workspace.component.css",
  host: {
    "[attr.inert]": "startup.isReconnecting() ? '' : null",
    "(focusin)": "remember($event)",
    "(document:focusin)": "rememberRow($event)"
  }
})
export class WorkspaceComponent {
  private readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly width: WritableSignal<number> = signal(0);
  private readonly height: WritableSignal<number> = signal(0);
  private readonly isBelowSharedRow: WritableSignal<boolean> = signal(false);
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly focusTraps: FocusTrapFactory = inject(FocusTrapFactory);
  private readonly host: WindowPartHostService = inject(WindowPartHostService);
  private readonly translucency: WindowTranslucencyService = inject(WindowTranslucencyService);
  private readonly autoHide: AutoHideService = inject(AutoHideService);
  private readonly generation: Signal<number> = this.host.generation;
  private readonly placeholderContent: Signal<PlaceholderContentComponent | undefined> = viewChild(PlaceholderContentComponent);
  private focused: WeakRef<HTMLElement> | null = null;
  private focusedGroup: number | null = null;
  private readonly dockEntries: Map<DockSide, WeakRef<HTMLElement>> = new Map<DockSide, WeakRef<HTMLElement>>();

  protected readonly documentTabs: WindowRowTabsService = inject(WindowRowTabsService);
  protected readonly startup: StartupService = inject(StartupService);
  protected readonly layout: LayoutService = inject(LayoutService);
  protected readonly sides: readonly DockSide[] = Object.values(DockSide);
  protected readonly placeholder: Signal<ContributionMatch | null> = this.host.placeholder;
  protected readonly isTranslucent: Signal<boolean> = this.translucency.isTranslucent;
  protected readonly holes: Signal<readonly GroupFrame[]> = computed(() => this.layout.geometry().frames.filter(t => (Object.isNull(t.side) || !this.layout.geometry().isOver(t.side)) && (this.translucency.isFaded() || this.translucency.isSeeThrough(t.group.active))));

  public constructor() {
    const appearance = inject(AppearanceService);
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        this.width.set(entry.contentRect.width);
        this.height.set(entry.contentRect.height);
        this.isBelowSharedRow.set(parseFloat(getComputedStyle(this.element).marginTop) > 0);
      }
    });
    observer.observe(this.element);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
    effect(() => {
      if (appearance.painted() > 0)
        this.layout.setMetrics(this.measure(untracked(() => appearance.typography().rootSize)));
    });
    effect(() => {
      const rem = appearance.typography().rootSize;
      this.layout.setViewport(this.width() / rem, this.height() / rem, this.isBelowSharedRow());
    });
    effect(() => this.layout.setRestoredRow(this.documentTabs.pagesPlace().isRowShared));
    afterRenderEffect(() => {
      this.generation();
      if (!this.startup.isReconnecting())
        untracked(() => this.restoreFocus());
    });
    afterRenderEffect(() => {
      this.layout.geometry();
      this.autoHide.leaving();
      untracked(() => this.returnDockFocus());
    });
    afterRenderEffect(() => {
      const content = this.placeholderContent();
      if (content?.isLoaded() === true)
        untracked(() => this.focusPlaceholder(content));
    });
  }

  protected remember(event: FocusEvent): void {
    const target = event.target;
    if (!(target instanceof HTMLElement))
      return;
    const group = WorkspaceComponent.groupOf(target);
    const side = this.sideOf(group);
    const before = this.focused;
    if (!Object.isUndefined(side) && !Object.isNull(before) && this.sideOf(WorkspaceComponent.groupOf(before.deref())) !== side)
      this.dockEntries.set(side, before);
    this.focused = new WeakRef(target);
    this.focusedGroup = group;
  }

  protected rememberRow(event: FocusEvent): void {
    const bar = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>(Resources.windowRowTabsSelector) : null;
    if (!Object.isNull(bar))
      this.focusedGroup = Number(bar.dataset[Resources.dropGroupData]);
  }

  private static groupOf(element: HTMLElement | undefined): number | null {
    const group = element?.closest<HTMLElement>(Resources.tabGroupSelector)?.dataset[Resources.tabGroupData];
    return Object.isUndefined(group) ? null : Number(group);
  }

  private sideOf(group: number | null): DockSide | undefined {
    const layout = this.layout.layout();
    return this.sides.find(t => layout.dock(t).root?.groups.some(u => u.id === group) === true);
  }

  protected holeOf(frame: GroupFrame): Bounds {
    return frame.bounds.extended(this.documentTabs.edgesOf(frame.bounds), Resources.holeExtension);
  }

  protected isEmptyDocuments(frame: GroupFrame): boolean {
    return frame.group.isDocuments && this.generation() > 0 && this.layout.registry().views.every(t => t.name === ShellViews.tabs.name);
  }

  private measure(rootSize: number): LayoutMetrics {
    const probe = this.element.ownerDocument.createElement(Resources.lookProbeElement);
    this.element.append(probe);
    const metrics = LayoutMetrics.measure(probe, rootSize, this.documentTabs.isBrowserStyle);
    probe.remove();
    return metrics;
  }

  private restoreFocus(): void {
    const document = this.element.ownerDocument;
    if (document.activeElement !== document.body)
      return;
    const focused = this.focused?.deref();
    if (!Object.isUndefined(focused) && this.element.contains(focused)) {
      focused.focus({ preventScroll: true });
      return;
    }
    const tab = this.layout.layout().groups.find(t => t.id === this.focusedGroup)?.active;
    if (!Object.isNullOrUndefined(tab))
      this.tabFocus.focusIfLost(tab);
  }

  private focusPlaceholder(content: PlaceholderContentComponent): void {
    const document = this.element.ownerDocument;
    if (document.activeElement !== document.body || this.focusedGroup !== this.layout.layout().documents.id)
      return;
    const trap = this.focusTraps.create(content.element, true);
    trap.focusFirstTabbableElement({ preventScroll: true });
    trap.destroy();
  }

  private returnDockFocus(): void {
    const document = this.element.ownerDocument;
    const side = this.sideOf(this.focusedGroup);
    if (Object.isUndefined(side))
      return;
    const isLeaving = this.autoHide.leaving().has(side);
    const isLost = document.activeElement === document.body || isLeaving && document.activeElement?.closest(Resources.overGroupSelector)?.getAttribute(Resources.sideAttribute) === side;
    if (!isLost || !(isLeaving || this.layout.geometry().isCollapsed(side)))
      return;
    const before = this.dockEntries.get(side)?.deref();
    this.dockEntries.delete(side);
    if (!Object.isUndefined(before) && before.isConnected && before.checkVisibility(Resources.regionVisibility) && Object.isNull(before.closest(Resources.dockStripSelector))) {
      before.focus({ preventScroll: true });
      if (document.activeElement === before)
        return;
    }
    const page = this.layout.layout().documents.active;
    if (!Object.isNullOrUndefined(page))
      this.tabFocus.focusIfLost(page);
  }
}
