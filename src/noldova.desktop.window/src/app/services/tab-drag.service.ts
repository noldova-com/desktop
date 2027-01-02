/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, type Signal, type WritableSignal, computed, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { DragGesture } from "@noldova/ui.components.angular";

import { Resources } from "../../resources.js";
import { BottomDockSpan } from "../enums/bottom-dock-span.js";
import { DockSide } from "../enums/dock-side.js";
import { PanelEdge } from "../enums/panel-edge.js";
import type { ITabCarrier } from "../interfaces/i-tab-carrier.js";
import type { DropTarget } from "../models/layout/drop-target.js";
import { GroupDropTarget } from "../models/layout/group-drop-target.js";
import { SideDropTarget } from "../models/layout/side-drop-target.js";
import { SplitDropTarget } from "../models/layout/split-drop-target.js";
import type { Tab } from "../models/layout/tab.js";
import type { TabGroup } from "../models/layout/tab-group.js";
import { TabDropTarget } from "../models/layout/tab-drop-target.js";
import { TabPairDropTarget } from "../models/layout/tab-pair-drop-target.js";
import { WindowPoint } from "../models/window-point.js";
import { LayoutService } from "./layout.service.js";
import { TabFocusService } from "./tab-focus.service.js";
import { TabPointer } from "./tab-pointer.js";

@Injectable({ providedIn: "root" })
export class TabDragService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly draggingState: WritableSignal<Tab | null> = signal(null);
  private readonly targetState: WritableSignal<DropTarget | null> = signal(null);
  private readonly hoveredState: WritableSignal<number | null> = signal(null);
  private readonly pointerXState: WritableSignal<number> = signal(0);
  private readonly pointerYState: WritableSignal<number> = signal(0);
  private readonly draggedSetState: WritableSignal<string | null> = signal(null);
  private pointer: TabPointer | null = null;
  private carrier: ITabCarrier | null = null;
  private grab: WindowPoint = new WindowPoint(0, 0);
  private outside: WindowPoint | null = null;
  private guides: Element | null = null;

  public readonly dragging: Signal<Tab | null> = this.draggingState.asReadonly();
  public readonly target: Signal<DropTarget | null> = this.targetState.asReadonly();
  public readonly hoveredGroup: Signal<number | null> = this.hoveredState.asReadonly();
  public readonly draggedSet: Signal<string | null> = this.draggedSetState.asReadonly();
  public readonly targetSet: Signal<string | null> = computed(() => {
    const target = this.targetState();
    return target instanceof TabDropTarget ? target.setId ?? null : null;
  });
  public readonly partner: Signal<Tab | null> = computed(() => {
    const target = this.targetState();
    return target instanceof TabPairDropTarget ? target.partner : null;
  });
  public readonly pointerX: Signal<number> = this.pointerXState.asReadonly();
  public readonly pointerY: Signal<number> = this.pointerYState.asReadonly();

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  public begin(tab: Tab, event: PointerEvent, setId: string | null = null): void {
    if (event.button !== Resources.primaryButton || (event.target instanceof Element && !Object.isNull(event.target.closest(Resources.tabButtonSelector))))
      return;
    this.stop();
    const startX = event.clientX;
    const startY = event.clientY;
    this.grab = new WindowPoint(startX, startY);
    this.pointer = new TabPointer(this.document.documentElement, event, moved => this.move(tab, startX, startY, moved, setId), () => this.end(), () => this.stop());
  }

  public follow(carrier: ITabCarrier): void {
    this.carrier = carrier;
  }

  public showArriving(tab: Tab, point: WindowPoint | null, isSet: boolean = false): TabDropTarget | null {
    if (!Object.isNull(this.draggingState()))
      return null;
    const element = Object.isNull(point) ? null : this.document.elementFromPoint(point.x, point.y);
    const group = this.groupAt(element);
    const isOverRow = !Object.isNull(element?.closest(Resources.dropTabsSelector) ?? null);
    const target = Object.isNull(point) || Object.isNull(element) || Object.isNull(group) || !isOverRow || !this.layout.layout().takes(tab, group) ? null
      : isSet ? this.setTargetAt(element, group, point.x, point.y) : this.rowTargetAt(tab, element, group, point.x, point.y);
    this.showTarget(target);
    return target;
  }

  public findGuidesIn(guides: Element | null): void {
    this.guides = guides;
  }

  public isDropBefore(groupId: number, index: number): boolean {
    const target = this.targetState();
    return target instanceof TabDropTarget && target.isAt(groupId, index);
  }

  private move(tab: Tab, startX: number, startY: number, event: PointerEvent, setId: string | null): void {
    if (Object.isNull(this.draggingState())) {
      if (!DragGesture.hasStarted(startX, startY, event.clientX, event.clientY))
        return;
      this.draggingState.set(tab);
      this.draggedSetState.set(setId);
      this.pointer?.start();
      this.document.body.classList.add(Resources.draggingClass);
    }
    this.pointerXState.set(event.clientX);
    this.pointerYState.set(event.clientY);
    if (this.isCarried(tab, event))
      return;
    const element = this.guideAt(event.clientX, event.clientY) ?? this.document.elementFromPoint(event.clientX, event.clientY);
    const group = this.groupAt(element);
    const isOverRow = !Object.isNull(element?.closest(Resources.dropTabsSelector) ?? null);
    this.hoveredState.set(isOverRow ? null : group?.id ?? null);
    const target = Object.isNull(element) ? null : this.targetAt(tab, element, group, isOverRow, event.clientX, event.clientY);
    this.showTarget(target);
  }

  private showTarget(target: DropTarget | null): void {
    if (!(target?.equals(this.targetState()) ?? Object.isNull(this.targetState())))
      this.targetState.set(target);
  }

  private isCarried(tab: Tab, event: PointerEvent): boolean {
    const { clientWidth, clientHeight } = this.document.documentElement;
    const isOutside = (event.clientX < 0 || event.clientY < 0 || event.clientX >= clientWidth || event.clientY >= clientHeight) && this.carrier?.canCarry(this.draggedTabs(tab)) === true;
    const wasOutside = !Object.isNull(this.outside);
    this.outside = isOutside ? new WindowPoint(event.screenX, event.screenY) : null;
    if (isOutside || wasOutside)
      this.carrier?.over(this.outside, this.draggedSetState());
    if (!isOutside)
      return false;
    this.targetState.set(null);
    this.hoveredState.set(null);
    return true;
  }

  private draggedTabs(tab: Tab): readonly Tab[] {
    const setId = this.draggedSetState();
    return Object.isNull(setId) ? [tab] : this.layout.shownTabsOf(setId);
  }

  private end(): void {
    const tab = this.draggingState();
    const target = this.targetState();
    const setId = this.draggedSetState();
    const outside = this.outside;
    if (!Object.isNull(outside) && !Object.isNull(tab)) {
      const tabs = this.draggedTabs(tab);
      this.outside = null;
      this.stop();
      this.carrier?.drop(tabs, setId, outside, this.grab);
      return;
    }
    this.stop();
    if (!Object.isNull(setId)) {
      if (target instanceof TabDropTarget)
        this.layout.placeSet(setId, target.groupId, target.index);
      return;
    }
    if (Object.isNull(tab) || Object.isNull(target) || !this.layout.layout().isOpen(tab))
      return;
    this.layout.place(tab, target);
    this.tabFocus.focus(tab);
  }

  private stop(): void {
    this.pointer?.stop();
    this.pointer = null;
    if (!Object.isNull(this.outside))
      this.carrier?.over(null, null);
    this.outside = null;
    this.draggingState.set(null);
    this.draggedSetState.set(null);
    this.targetState.set(null);
    this.hoveredState.set(null);
    this.document.body.classList.remove(Resources.draggingClass);
  }

  private guideAt(x: number, y: number): Element | null {
    const guide = this.guides?.ownerDocument.elementFromPoint(x, y) ?? null;
    return this.guides?.contains(guide) === true ? guide : null;
  }

  private groupAt(element: Element | null): TabGroup | null {
    const zone = element?.closest<HTMLElement>(Resources.dropGroupSelector) ?? null;
    return Object.isNull(zone) ? null : this.groupOf(Number(zone.dataset[Resources.dropGroupData]));
  }

  private groupOf(id: number): TabGroup | null {
    return this.layout.available().group(id) ?? this.layout.layout().group(id);
  }

  private targetAt(tab: Tab, element: Element, group: TabGroup | null, isOverRow: boolean, x: number, y: number): DropTarget | null {
    if (!Object.isNull(this.draggedSetState()))
      return Object.isNull(group) || !isOverRow ? null : this.setTargetAt(element, group, x, y);
    const docking = this.dockingTargetAt(tab, element, group);
    if (!Object.isNull(docking))
      return docking;
    const icon = element.closest<HTMLElement>(Resources.dropBeforeSelector);
    if (!Object.isNull(icon))
      return this.iconTargetAt(tab, icon, x, y);
    return Object.isNull(group) || !isOverRow ? null : this.rowTargetAt(tab, element, group, x, y);
  }

  private iconTargetAt(tab: Tab, icon: HTMLElement, x: number, y: number): DropTarget | null {
    const bounds = icon.getBoundingClientRect();
    const isBefore = icon.dataset[Resources.dropAxisData] === Resources.verticalOrientation ? y < bounds.top + bounds.height / 2 : !this.isAfter(icon, x);
    const encoded = String(icon.dataset[isBefore ? Resources.dropBeforeData : Resources.dropAfterData]);
    const separator = encoded.indexOf(Resources.dropTargetSeparator);
    const group = this.groupOf(Number(encoded.slice(0, separator)));
    return Object.isNull(group) || !this.layout.layout().takes(tab, group) ? null : new TabDropTarget(group.id, Number(encoded.slice(separator + 1)));
  }

  private dockingTargetAt(tab: Tab, element: Element, group: TabGroup | null): DropTarget | null {
    const sideGuide = tab.isMovable ? element.closest<HTMLElement>(Resources.dropSideSelector) : null;
    const side = Object.values(DockSide).find(t => t === sideGuide?.dataset[Resources.dropSideData]);
    if (!Object.isUndefined(side))
      return new SideDropTarget(side, Object.values(BottomDockSpan).find(t => t === sideGuide?.dataset[Resources.dropSpanData]) ?? null);
    const plate = element.closest(Resources.dropPlateSelector);
    const guide = element.closest<HTMLElement>(Resources.directionSelector);
    if (Object.isNull(plate) || Object.isNull(guide) || Object.isNull(group) || !this.layout.layout().takes(tab, group))
      return null;
    const edge = Object.values(PanelEdge).find(t => t === guide.dataset[Resources.directionData]);
    return Object.isUndefined(edge) ? new GroupDropTarget(group.id) : new SplitDropTarget(group.id, edge);
  }

  private rowTargetAt(tab: Tab, element: Element, group: TabGroup, x: number, y: number): TabDropTarget | null {
    if (!this.layout.layout().takes(tab, group))
      return null;
    const marker = element.closest<HTMLElement>(Resources.tabIndexSelector);
    const head = element.closest<HTMLElement>(Resources.tabSetSelector);
    if (!Object.isNull(head))
      return this.headTargetAt(head, group, x, y);
    if (Object.isNull(marker))
      return new TabDropTarget(group.id, group.tabs.length, null);
    const share = this.shareOf(marker, x, y);
    const index = Number(marker.dataset[Resources.tabIndexData]);
    const partner = group.tabs[index];
    const set = this.layout.tabSets().of(partner);
    if (Object.isNull(set) && !Object.isUndefined(partner) && !partner.equals(tab) && marker.matches(Resources.pairableTabSelector)
      && share > Resources.tabSetEdgeShare && share < 1 - Resources.tabSetEdgeShare)
      return new TabPairDropTarget(group.id, index + 1, partner);
    return new TabDropTarget(group.id, index + (share > 0.5 ? 1 : 0), set?.id ?? null);
  }

  private headTargetAt(head: HTMLElement, group: TabGroup, x: number, y: number): TabDropTarget | null {
    const set = this.layout.tabSets().find(String(head.dataset[Resources.tabSetData]));
    const first = group.tabs.findIndex(t => set?.has(t));
    if (Object.isNull(set) || first < 0)
      return null;
    return this.shareOf(head, x, y) < Resources.tabSetEdgeShare ? new TabDropTarget(group.id, first, null)
      : new TabDropTarget(group.id, set.isFolded ? group.tabs.findLastIndex(t => set.has(t)) + 1 : first, set.id);
  }

  private setTargetAt(element: Element, group: TabGroup, x: number, y: number): TabDropTarget | null {
    const marker = element.closest<HTMLElement>(Resources.tabIndexSelector) ?? element.closest<HTMLElement>(Resources.tabSetSelector);
    if (Object.isNull(marker))
      return new TabDropTarget(group.id, group.tabs.length, null);
    const over = this.layout.tabSets().find(String(marker.dataset[Resources.tabSetData])) ?? this.layout.tabSets().of(group.tabs[Number(marker.dataset[Resources.tabIndexData])]);
    const isAfter = this.shareOf(marker, x, y) > 0.5;
    const own = Object.isNull(over) ? [Number(marker.dataset[Resources.tabIndexData])] : group.tabs.flatMap((t, index) => over.has(t) ? [index] : []);
    return over?.id === this.draggedSetState() ? null : new TabDropTarget(group.id, isAfter ? Math.max(...own) + 1 : Math.min(...own), null);
  }

  private shareOf(marker: HTMLElement, x: number, y: number): number {
    const bounds = marker.getBoundingClientRect();
    if (marker.closest<HTMLElement>(Resources.dropTabsSelector)?.dataset[Resources.dropAxisData] === Resources.verticalOrientation)
      return (y - bounds.top) / bounds.height;
    const share = (x - bounds.left) / bounds.width;
    return getComputedStyle(marker).direction === Resources.rightToLeft ? 1 - share : share;
  }

  private isAfter(marker: HTMLElement, x: number): boolean {
    const bounds = marker.getBoundingClientRect();
    const isRight = x > bounds.left + bounds.width / 2;
    return getComputedStyle(marker).direction === Resources.rightToLeft ? !isRight : isRight;
  }
}
