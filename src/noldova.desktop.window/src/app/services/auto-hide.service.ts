/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, type Signal, type WritableSignal, computed, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { DockSide } from "../enums/dock-side.js";
import { ShellViews } from "../models/shell-views.js";
import { LayoutService } from "./layout.service.js";
import { OpenPanesService } from "./open-panes.service.js";
import { TabDragService } from "./tab-drag.service.js";
import { TabRenameService } from "./tab-rename.service.js";
import { WindowRowTabsService } from "./window-row-tabs.service.js";

@Injectable({ providedIn: "root" })
export class AutoHideService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly panes: OpenPanesService = inject(OpenPanesService);
  private readonly drag: TabDragService = inject(TabDragService);
  private readonly renames: TabRenameService = inject(TabRenameService);
  private readonly windowTabs: WindowRowTabsService = inject(WindowRowTabsService);
  private readonly leavingState: WritableSignal<DockSide | null> = signal(null);
  private readonly isHeld: Signal<boolean> = computed(() => this.panes.isOpen() || !Object.isNull(this.drag.dragging()) || !Object.isNull(this.renames.editing()));
  private readonly left: WritableSignal<DockSide | null> = signal(null);
  private readonly pointedState: WritableSignal<DockSide | null> = signal(null);
  private hasActed: boolean = false;
  private isPressed: boolean = false;
  private restTimer: ReturnType<typeof setTimeout> | undefined = undefined;
  private leaveTimer: ReturnType<typeof setTimeout> | undefined = undefined;

  public readonly leaving: Signal<DockSide | null> = this.leavingState.asReadonly();
  public readonly pointed: Signal<DockSide | null> = this.pointedState.asReadonly();

  public constructor() {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    this.document.addEventListener(Resources.pointerDownEvent, event => {
      this.hasActed = true;
      this.closeOutside(event.target);
    }, options);
    this.document.addEventListener(Resources.focusInEvent, event => {
      if (this.hasActed)
        this.closeOutside(event.target, this.pointedState());
    }, options);
    this.document.addEventListener(Resources.keyDownEvent, () => this.hasActed = true, options);
    this.document.addEventListener(Resources.keyDownEvent, event => this.escape(event), { signal: listening.signal });
    const stop = this.panes.onPagePress(page => {
      this.hasActed = true;
      this.closeOutside(page);
    });
    const forget = this.layout.onChange((from, to) => {
      if (Object.values(DockSide).some(t => to.dock(t).isOver && !from.dock(t).isOver))
        this.hasActed = false;
    });
    effect(() => {
      const revealed = this.layout.revealed();
      untracked(() => {
        const group = Object.isNull(revealed) ? null : this.layout.layout().groupOf(revealed.tab);
        if (!Object.isNull(group) && !Object.isNull(this.leavingState()) && this.layout.layout().sideOf(group.id) === this.leavingState())
          this.leavingState.set(null);
      });
    });
    effect(() => {
      const side = this.leavingState();
      if (!Object.isNull(side) && !this.layout.geometry().isOver(side))
        this.leavingState.set(null);
    });
    effect(() => {
      if (Object.isNull(this.windowTabs.foldedSide()))
        this.isPressed = false;
    });
    effect(() => {
      const side = this.left();
      if (Object.isNull(side) || this.isHeld())
        return;
      untracked(() => {
        this.left.set(null);
        this.close(side);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      listening.abort();
      stop();
      forget();
      clearTimeout(this.restTimer);
      clearTimeout(this.leaveTimer);
    });
  }

  public toggle(side: DockSide): void {
    if (!this.layout.geometry().isOver(side))
      this.layout.toggleDock(side);
    else if (this.leavingState() === side)
      this.leavingState.set(null);
    else
      this.close(side);
  }

  public finish(side: DockSide): void {
    if (this.leavingState() !== side)
      return;
    this.leavingState.set(null);
    this.pointedState.set(null);
    if (this.layout.geometry().isOver(side))
      this.layout.hideDock(side);
  }

  public rest(side: DockSide, event: PointerEvent): void {
    clearTimeout(this.restTimer);
    if (this.isPressed || event.buttons !== 0 || event.pointerType === Resources.touchPointerType || !this.opensAtRest(side))
      return;
    this.restTimer = setTimeout(() => {
      if (this.opensAtRest(side) && !this.isHeld())
        this.layout.openView(ShellViews.tabsTab);
    }, Resources.autoHideRestDelay);
  }

  public press(): void {
    clearTimeout(this.restTimer);
    this.isPressed = true;
  }

  public leaveStrip(): void {
    clearTimeout(this.restTimer);
    this.isPressed = false;
  }

  public enter(side: DockSide | null): void {
    if (!Object.isNull(side) && this.listsTabs(side)) {
      clearTimeout(this.leaveTimer);
      this.left.set(null);
      this.pointedState.set(side);
    }
  }

  public leave(side: DockSide | null): void {
    this.pointedState.set(null);
    if (Object.isNull(side) || !this.listsTabs(side))
      return;
    clearTimeout(this.leaveTimer);
    this.leaveTimer = setTimeout(() => this.left.set(side), Resources.autoHideLeaveDelay);
  }

  public choose(event: MouseEvent): void {
    const side = Object.values(DockSide).find(t => this.listsTabs(t));
    if (Object.isUndefined(side))
      return;
    this.isPressed = this.document.elementsFromPoint(event.clientX, event.clientY).some(t => !Object.isNull(t.closest(Resources.dockStripSelector)));
    this.close(side);
  }

  private close(side: DockSide): void {
    if (this.layout.geometry().isOver(side))
      this.leavingState.set(side);
  }

  private opensAtRest(side: DockSide): boolean {
    return this.windowTabs.foldedSide() === side && this.layout.layout().dock(side).isAutoHide;
  }

  private listsTabs(side: DockSide): boolean {
    return this.windowTabs.isPanel() && this.layout.geometry().isOver(side) && this.windowTabs.listSide() === side && !this.windowTabs.isListFolded();
  }

  private closeOutside(target: EventTarget | null, kept: DockSide | null = null): void {
    if (!(target instanceof Element) || !Object.isNull(target.closest(Resources.overlaySelector)))
      return;
    for (const side of Object.values(DockSide))
      if (side !== kept && !AutoHideService.isInside(side, target))
        this.close(side);
  }

  private escape(event: KeyboardEvent): void {
    if (event.key !== Resources.escapeKey || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || !(event.target instanceof Element))
      return;
    const target = event.target;
    const side = Object.values(DockSide).find(t => this.layout.geometry().isOver(t) && (t === this.pointedState() || AutoHideService.isInside(t, target)));
    if (Object.isUndefined(side))
      return;
    event.preventDefault();
    this.close(side);
  }

  private static isInside(side: DockSide, target: Element): boolean {
    return !Object.isNull(target.closest(Resources.formatDockParts(side)));
  }
}
