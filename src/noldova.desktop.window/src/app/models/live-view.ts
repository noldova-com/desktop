/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ComponentRef } from "@angular/core";

import "@noldova/context.core";

import type { TabContentComponent } from "../components/tab-content/tab-content.component.js";
import type { Tab } from "./layout/tab.js";
import { ScrollOffset } from "./scroll-offset.js";
import { Resources } from "../../resources.js";

export class LiveView {
  private readonly offsets: Map<Element, ScrollOffset> = new Map();
  private readonly scrolled: Set<Element> = new Set();
  private readonly lost: Set<Element> = new Set();
  private readonly placed: Map<Element, ScrollOffset> = new Map();
  private frame: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private focused: HTMLElement | null = null;
  private slotValue: HTMLElement | null = null;
  private waitingPlace: HTMLElement | null = null;
  private isInPlace: boolean = true;
  private isConcealedValue: boolean = false;
  private isFrozen: boolean = false;
  private frozenFocus: HTMLElement | null = null;

  public readonly tab: Tab;
  public readonly ref: ComponentRef<TabContentComponent>;

  public constructor(tab: Tab, ref: ComponentRef<TabContentComponent>) {
    this.tab = tab;
    this.ref = ref;
    this.element.addEventListener(Resources.scrollEvent, event => this.keep(event), { capture: true, passive: true });
  }

  public get element(): HTMLElement {
    return this.ref.instance.element;
  }

  public get slot(): HTMLElement | null {
    return this.slotValue;
  }

  public get isConcealed(): boolean {
    return this.isConcealedValue;
  }

  public get isWaiting(): boolean {
    return !Object.isNull(this.waitingPlace);
  }

  public get keepsPages(): boolean {
    const type = this.element.ownerDocument.defaultView?.customElements.get(Resources.webViewElement);
    return this.element.isConnected && Resources.moveBeforeMethod in this.element && !Object.isUndefined(type) && Resources.movedCallback in type.prototype
      && !Object.isNull(this.element.querySelector(Resources.webViewElement));
  }

  public wait(): void {
    const slot = this.slotValue;
    if (Object.isNull(slot) || this.isWaiting || !this.keepsPages)
      return;
    if (!this.isConcealedValue)
      this.keepPlace();
    const { left, top, width, height } = slot.getBoundingClientRect();
    const place = this.element.ownerDocument.createElement(Resources.divElement);
    place.className = Resources.tabContentPlaceClass;
    for (const [name, value] of Object.entries({ ...Resources.tabContentPlaceStyle, left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }))
      place.style.setProperty(name, value);
    this.element.ownerDocument.body.append(place);
    place.moveBefore(this.element, null);
    this.waitingPlace = place;
  }

  public stopWaiting(): void {
    this.waitingPlace?.remove();
    this.waitingPlace = null;
  }

  public freeze(isFrozen: boolean): void {
    if (this.isFrozen === isFrozen)
      return;
    const { activeElement, body } = this.element.ownerDocument;
    if (isFrozen)
      this.frozenFocus = activeElement instanceof HTMLElement && this.element.contains(activeElement) ? activeElement : null;
    if (isFrozen)
      this.frozenFocus?.blur();
    this.isFrozen = isFrozen;
    this.element.inert = isFrozen || this.isConcealedValue;
    if (!isFrozen && !this.isConcealedValue && (Object.isNull(activeElement) || activeElement === body))
      this.frozenFocus?.focus({ preventScroll: true });
  }

  public conceal(): void {
    this.keepPlace();
    this.element.inert = true;
    this.element.ariaHidden = Resources.trueValue;
    this.element.classList.add(Resources.concealedTabContentClass);
    this.isConcealedValue = true;
  }

  public leave(): void {
    if (!this.isConcealedValue && !this.isWaiting)
      this.keepPlace();
    this.uncover();
    if (!this.isWaiting)
      this.element.remove();
    this.slotValue = null;
  }

  public enter(slot: HTMLElement): void {
    if (this.isWaiting)
      slot.moveBefore(this.element, null);
    else
      slot.append(this.element);
    this.stopWaiting();
    this.slotValue = slot;
    for (const element of this.offsets.keys())
      this.lost.add(element);
  }

  public reveal(): void {
    for (const [element, offset] of this.offsets)
      if (offset.isLost)
        this.lost.add(element);
    this.uncover();
  }

  public place(): void {
    for (const [element, offset] of this.offsets)
      if (this.lost.has(element) && this.element.contains(element)) {
        offset.restore();
        this.placed.set(element, ScrollOffset.of(element));
      }
  }

  public restore(): void {
    this.isInPlace = true;
    for (const [element, offset] of this.offsets)
      if (!this.element.contains(element))
        this.offsets.delete(element);
      else if (this.placed.get(element)?.isCurrent === true)
        offset.restore();
      else
        this.scrolled.add(element);
    this.lost.clear();
    this.placed.clear();
    const focused = this.focused;
    this.focused = null;
    const document = this.element.ownerDocument;
    if (!Object.isNull(focused) && document.activeElement === document.body && this.element.isConnected && this.element.contains(focused))
      focused.focus({ preventScroll: true });
  }

  public readScrollOffsets(): void {
    this.cancelRead();
    if (this.element.isConnected) {
      for (const element of this.scrolled)
        this.offsets.set(element, ScrollOffset.of(element));
      if (this.isConcealedValue)
        this.keepMoved();
    }
    this.scrolled.clear();
  }

  public dispose(): void {
    this.cancelRead();
    this.stopWaiting();
    this.scrolled.clear();
    this.lost.clear();
    this.placed.clear();
  }

  private uncover(): void {
    this.element.inert = this.isFrozen;
    this.element.ariaHidden = null;
    this.element.classList.remove(Resources.concealedTabContentClass);
    this.isConcealedValue = false;
  }

  private keepPlace(): void {
    this.readScrollOffsets();
    const active = this.element.ownerDocument.activeElement;
    this.focused = active instanceof HTMLElement && this.element.contains(active) ? active : null;
    this.isInPlace = false;
  }

  private keepMoved(): void {
    for (const [element, offset] of this.offsets)
      if (!offset.isLost)
        this.offsets.set(element, ScrollOffset.of(element));
  }

  private keep(event: Event): void {
    if (!this.isInPlace || !this.element.isConnected || !(event.target instanceof Element))
      return;
    this.scrolled.add(event.target);
    if (Object.isNull(this.frame) && Object.isNull(this.timer))
      this.frame = requestAnimationFrame(() => {
        this.frame = null;
        this.timer = setTimeout(() => {
          this.timer = null;
          this.readScrollOffsets();
        });
      });
  }

  private cancelRead(): void {
    if (!Object.isNull(this.frame))
      cancelAnimationFrame(this.frame);
    if (!Object.isNull(this.timer))
      clearTimeout(this.timer);
    this.frame = null;
    this.timer = null;
  }
}
