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
import type { IDockPress } from "../interfaces/i-dock-press.js";
import type { IFormerPlace } from "../interfaces/i-former-place.js";
import type { Bounds } from "../models/layout/bounds.js";
import { DockTurn } from "../models/layout/dock-turn.js";
import { ShellViews } from "../models/shell-views.js";
import { DialogCoverService } from "./dialog-cover.service.js";
import { DockSlideService } from "./dock-slide.service.js";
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
  private readonly dialogs: DialogCoverService = inject(DialogCoverService);
  private readonly slides: DockSlideService = inject(DockSlideService);
  private readonly drag: TabDragService = inject(TabDragService);
  private readonly renames: TabRenameService = inject(TabRenameService);
  private readonly windowTabs: WindowRowTabsService = inject(WindowRowTabsService);
  private readonly leavingState: WritableSignal<ReadonlySet<DockSide>> = signal(new Set());
  private readonly isHeld: Signal<boolean> = computed(() => this.panes.isOpen() || this.dialogs.openDialogs().size > 0 || !Object.isNull(this.drag.dragging()) || !Object.isNull(this.renames.editing()));
  private readonly left: WritableSignal<DockSide | null> = signal(null);
  private readonly pointedState: WritableSignal<DockSide | null> = signal(null);
  private readonly formerState: WritableSignal<IFormerPlace | null> = signal(null);
  private fresh: ReadonlySet<DockSide> = new Set();
  private spot: DOMPointReadOnly | null = null;
  private slippedSide: DockSide | null = null;
  private readonly presses: Map<number, IDockPress> = new Map();
  private clicked: IDockPress | null = null;
  private isPressed: boolean = false;
  private restTimer: ReturnType<typeof setTimeout> | undefined = undefined;
  private leaveTimer: ReturnType<typeof setTimeout> | undefined = undefined;

  public readonly leaving: Signal<ReadonlySet<DockSide>> = this.leavingState.asReadonly();
  public readonly pointed: Signal<DockSide | null> = this.pointedState.asReadonly();
  public readonly former: Signal<IFormerPlace | null> = this.formerState.asReadonly();

  public constructor() {
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    this.document.addEventListener(Resources.pointerDownEvent, event => {
      this.fresh = new Set();
      this.notePress(event);
      this.closeOutside(event.target);
    }, options);
    this.document.addEventListener(Resources.focusInEvent, event => this.closeOutside(event.target, new Set([...this.fresh, this.pointedState()])), options);
    this.document.addEventListener(Resources.pointerUpEvent, event => {
      if (Object.isNull(this.pressOf(event)))
        this.presses.delete(event.pointerId);
    }, options);
    this.document.addEventListener(Resources.pointerCancelEvent, event => this.presses.delete(event.pointerId), options);
    this.document.addEventListener(Resources.clickEvent, event => {
      this.clicked = this.pressOf(event);
      this.presses.delete(event.pointerId);
    }, options);
    this.document.addEventListener(Resources.keyDownEvent, () => {
      this.fresh = new Set();
      this.clicked = null;
    }, options);
    for (const type of Resources.pointerPlaceEvents)
      this.document.addEventListener(type, event => this.notePointer(event), options);
    for (const type of Resources.windowEdgeEvents)
      this.document.documentElement.addEventListener(type, () => this.forgetPointer(), { signal: listening.signal });
    this.document.addEventListener(Resources.keyDownEvent, event => this.escape(event), { signal: listening.signal });
    const stop = this.panes.onPagePress(page => {
      this.fresh = new Set();
      this.closeOutside(page);
    });
    const forget = this.layout.onChange((from, to) => {
      const opened = Object.values(DockSide).filter(t => to.dock(t).isOver && !from.dock(t).isOver);
      if (opened.length > 0)
        this.fresh = new Set(opened);
    });
    effect(() => {
      const revealed = this.layout.revealed();
      untracked(() => {
        const group = Object.isNull(revealed) ? null : this.layout.layout().groupOf(revealed.tab);
        const side = Object.isNull(group) ? null : this.layout.layout().sideOf(group.id);
        if (!Object.isNull(side))
          this.stay(side);
      });
    });
    effect(() => {
      const geometry = this.layout.geometry();
      for (const side of this.leavingState())
        if (!geometry.isOver(side))
          this.setLeaving(side, false);
      for (const [side, turn] of this.layout.turns())
        if (!geometry.isTurned(side))
          untracked(() => this.dropTurn(side, turn));
    });
    effect(() => {
      if (Object.values(DockSide).some(t => this.listsTabs(t)))
        return;
      this.forgetLeave();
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
        this.closeLater(side);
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
    const press = this.clicked?.side === side ? this.clicked : null;
    this.clicked = null;
    if (!Object.isNull(press) && press.isShown !== this.layout.isDockShown(side)) {
      if (this.windowTabs.listSide() === side)
        this.forgetLeave();
      this.stay(side);
      return;
    }
    if (!this.layout.geometry().isHiding(side))
      this.layout.toggleDock(side);
    else if (this.slippedSide === side)
      this.slippedSide = null;
    else if (this.leavingState().has(side) && Object.isNull(press))
      this.stay(side);
    else
      this.close(side);
  }

  public switch(side: DockSide): void {
    const isHiding = !this.layout.layout().dock(side).isAutoHide;
    const bounds = this.layout.geometry().dock(side);
    const look = this.slides.look(side);
    const list = this.document.querySelector(Resources.formatTabList(side));
    if (!Object.isNull(list))
      this.windowTabs.listScroll = list.scrollTop;
    if (this.windowTabs.listSide() === side)
      this.forgetWork();
    if (isHiding && !Object.isNull(look.extent) && this.windowTabs.listSide() === side)
      this.keepFormer(side, bounds);
    this.layout.toggleAutoHide(side);
    if (isHiding ? Object.isNull(look.extent) : look.isDocked) {
      this.setLeaving(side, false);
      this.layout.endTurn(side);
      if (isHiding)
        this.layout.hideDock(side);
      return;
    }
    this.layout.turn(side, look.turn?.isHiding === isHiding ? look.turn : new DockTurn(isHiding));
    if (this.layout.geometry().isTurned(side)) {
      this.slides.start(side, look);
      this.setLeaving(side, isHiding);
    }
    else
      this.layout.endTurn(side);
  }

  public finish(side: DockSide): void {
    const isLeaving = this.leavingState().has(side);
    const isHiding = this.layout.geometry().isHiding(side);
    if (!isLeaving && (isHiding || !this.layout.turns().has(side)))
      return;
    this.setLeaving(side, false);
    this.layout.endTurn(side);
    if (!isLeaving || !isHiding)
      return;
    if (this.pointedState() === side)
      this.pointedState.set(null);
    this.layout.hideDock(side);
  }

  public rest(side: DockSide, event: PointerEvent): void {
    clearTimeout(this.restTimer);
    if (this.formerState()?.side === side || this.isPressed || event.buttons !== 0 || event.pointerType === Resources.touchPointerType || !this.opensAtRest(side))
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
      this.forgetLeave();
      this.pointedState.set(side);
    }
  }

  public leave(side: DockSide | null): void {
    this.pointedState.set(null);
    if (!Object.isNull(side) && this.listsTabs(side))
      this.closeLater(side);
  }

  public choose(event: MouseEvent): void {
    const side = Object.values(DockSide).find(t => this.listsTabs(t));
    if (Object.isUndefined(side))
      return;
    this.isPressed = this.document.elementsFromPoint(event.clientX, event.clientY).some(t => !Object.isNull(t.closest(Resources.dockStripSelector)));
    this.close(side);
  }

  private forgetLeave(): void {
    clearTimeout(this.leaveTimer);
    this.left.set(null);
  }

  private forgetWork(): void {
    clearTimeout(this.restTimer);
    this.forgetLeave();
    this.formerState.set(null);
  }

  private dropTurn(side: DockSide, turn: DockTurn): void {
    this.layout.endTurn(side);
    if (turn.isHiding && this.layout.layout().dock(side).isOver)
      this.layout.hideDock(side);
  }

  private closeLater(side: DockSide): void {
    clearTimeout(this.leaveTimer);
    this.leaveTimer = setTimeout(() => {
      if (this.isHeld())
        this.left.set(side);
      else if (this.listsTabs(side) && !this.leavingState().has(side)) {
        this.close(side);
        this.slippedSide = side;
      }
    }, Resources.autoHideLeaveDelay);
  }

  private close(side: DockSide): void {
    if (this.layout.geometry().isHiding(side))
      this.setLeaving(side, true);
  }

  private stay(side: DockSide): void {
    if (!this.leavingState().has(side))
      return;
    if (this.layout.turns().has(side)) {
      this.slides.start(side, this.slides.look(side));
      this.layout.endTurn(side);
    }
    this.setLeaving(side, false);
  }

  private setLeaving(side: DockSide, isLeaving: boolean): void {
    if (this.slippedSide === side)
      this.slippedSide = null;
    if (this.leavingState().has(side) !== isLeaving)
      this.leavingState.update(t => new Set(isLeaving ? [...t, side] : [...t].filter(u => u !== side)));
  }

  private keepFormer(side: DockSide, bounds: Bounds): void {
    const spot = this.spot;
    const boxes = [...this.document.querySelectorAll(Resources.formatDockGroups(side))].map(t => t.getBoundingClientRect());
    const [left, top] = [Math.min(...boxes.map(t => t.left)), Math.min(...boxes.map(t => t.top))];
    const box = new DOMRectReadOnly(left, top, Math.max(...boxes.map(t => t.right)) - left, Math.max(...boxes.map(t => t.bottom)) - top);
    if (!Object.isNull(spot) && AutoHideService.holds(box, spot))
      this.formerState.set({ side, bounds, box });
  }

  private notePress(event: PointerEvent): void {
    const side = Object.values(DockSide).find(t => AutoHideService.isToggle(t, event.target));
    this.clicked = null;
    this.presses.delete(event.pointerId);
    if (!Object.isUndefined(side) && event.button === 0)
      this.presses.set(event.pointerId, { side, isShown: this.layout.isDockShown(side) });
  }

  private pressOf(event: PointerEvent): IDockPress | null {
    const press = this.presses.get(event.pointerId);
    return Object.isUndefined(press) || !AutoHideService.isToggle(press.side, event.target) ? null : press;
  }

  private notePointer(event: PointerEvent): void {
    if (event.pointerType === Resources.touchPointerType)
      return;
    this.spot = new DOMPointReadOnly(event.clientX, event.clientY);
    const former = this.formerState();
    if (!Object.isNull(former) && !AutoHideService.holds(former.box, this.spot))
      this.formerState.set(null);
  }

  private forgetPointer(): void {
    this.spot = null;
    this.formerState.set(null);
  }

  private opensAtRest(side: DockSide): boolean {
    return this.windowTabs.foldedSide() === side && this.layout.layout().dock(side).isAutoHide;
  }

  private listsTabs(side: DockSide): boolean {
    return this.windowTabs.isPanel() && this.layout.geometry().isHiding(side) && this.windowTabs.listSide() === side && !this.windowTabs.isListFolded();
  }

  private closeOutside(target: EventTarget | null, kept: ReadonlySet<DockSide | null> = new Set()): void {
    if (!(target instanceof Element) || !Object.isNull(target.closest(Resources.overlaySelector)))
      return;
    for (const side of Object.values(DockSide))
      if (!kept.has(side) && !AutoHideService.isInside(side, target) && !AutoHideService.isToggle(side, target))
        this.close(side);
  }

  private escape(event: KeyboardEvent): void {
    if (event.key !== Resources.escapeKey || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || !(event.target instanceof Element))
      return;
    const target = event.target;
    const side = Object.values(DockSide).find(t => this.layout.geometry().isHiding(t) && AutoHideService.isInside(t, target));
    if (Object.isUndefined(side))
      return;
    event.preventDefault();
    this.close(side);
  }

  private static holds(box: DOMRectReadOnly, spot: DOMPointReadOnly): boolean {
    return spot.x >= box.left && spot.x < box.right && spot.y >= box.top && spot.y < box.bottom;
  }

  private static isToggle(side: DockSide, target: EventTarget | null): boolean {
    return target instanceof Element && !Object.isNull(target.closest(Resources.formatDockToggles(side)));
  }

  private static isInside(side: DockSide, target: Element): boolean {
    return !Object.isNull(target.closest(Resources.formatDockParts(side)));
  }
}
