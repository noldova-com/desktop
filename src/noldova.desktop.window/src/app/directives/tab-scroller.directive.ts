/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, Directive, ElementRef, type Signal, type WritableSignal, afterNextRender, afterRenderEffect, inject, input, output, signal } from "@angular/core";

import { AppearanceService } from "@noldova/ui.components.angular";

import type { GroupFrame } from "../models/layout/group-frame.js";
import { Resources } from "../../resources.js";

@Directive({
  selector: "[nolTabScroller]",
  exportAs: "nolTabScroller",
  host: {
    "(wheel)": "scrollAcross($event)",
    "(focusin)": "revealFocused($event)"
  }
})
export class TabScrollerDirective {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly isOverflowingValue: WritableSignal<boolean> = signal(false);
  private readonly isCompactValue: WritableSignal<boolean> = signal(false);
  private readonly observer: ResizeObserver;
  private observed: readonly HTMLElement[] = [];
  private heldFocus: HTMLElement | null = null;
  private measured: readonly unknown[] = [];
  private revealed: readonly unknown[] = [];
  private actionsWidth: number = Number.NaN;
  private unfoldedWidth: number = 0;
  private isActiveWhole: boolean = false;
  private followedScroll: number = Number.NaN;
  private missedAt: number = Number.NaN;
  private grip: { readonly x: number; readonly scroll: number } | undefined;

  public readonly actionBar = input.required<HTMLElement>({ alias: "nolTabScroller" });
  public readonly thumb = input.required<HTMLElement>({ alias: "nolTabScrollerThumb" });
  public readonly frame = input.required<GroupFrame>({ alias: "nolTabScrollerFrame" });
  public readonly rowCount = input<number>(0, { alias: "nolTabScrollerRows" });
  public readonly shrinks = input<boolean>(false, { alias: "nolTabScrollerShrinks" });
  public readonly row = input<HTMLElement | null>(null, { alias: "nolTabScrollerRow" });
  public readonly isHeld = input<boolean>(false, { alias: "nolTabScrollerHeld" });
  public readonly headsWidth = input<number>(0, { alias: "nolTabScrollerHeads" });
  public readonly focusReleased = output();
  public readonly isOverflowing: Signal<boolean> = this.isOverflowingValue.asReadonly();
  public readonly isCompact: Signal<boolean> = this.isCompactValue.asReadonly();

  public constructor() {
    const appearance = inject(AppearanceService);
    this.observer = new ResizeObserver(() => {
      const wasActiveWhole = this.isActiveWhole && this.host.scrollLeft === this.followedScroll;
      const isMoved = this.measureActions();
      this.measureTabs();
      if (isMoved || wasActiveWhole)
        this.revealActive();
      this.follow();
    });
    const listening = new AbortController();
    this.host.ownerDocument.defaultView?.addEventListener(Resources.scrollEvent, event => this.scrolled(event), { capture: true, signal: listening.signal });
    inject(DestroyRef).onDestroy(() => {
      listening.abort();
      this.observer.disconnect();
    });
    afterNextRender(() => {
      this.observer.observe(this.host);
      this.observer.observe(this.actionBar());
    });
    afterRenderEffect(() => {
      const frame = this.frame();
      this.headsWidth();
      const view = [frame.group.active?.key, frame.bounds.width, this.isOverflowingValue(), this.isCompactValue(), appearance.typography()];
      const buttons = [this.rowCount(), appearance.typography(), this.shrinks()];
      const isStale = buttons.some((t, index) => t !== this.measured[index]);
      this.measured = buttons;
      if (isStale && this.isOverflowingValue()) {
        this.holdFocus(this.isCompactValue());
        this.isOverflowingValue.set(false);
        return;
      }
      const wasActiveWhole = this.isActiveWhole && this.host.scrollLeft === this.followedScroll;
      const isMoved = this.measureActions();
      if (!this.measureTabs())
        this.restoreFocus();
      const isMissed = !this.isHeld() && this.host.scrollLeft === this.missedAt;
      if (isMoved || wasActiveWhole || isMissed || view.some((t, index) => t !== this.revealed[index]))
        this.revealActive();
      this.revealed = view;
      this.follow();
    });
  }

  public grab(event: PointerEvent): void {
    if (event.button !== 0)
      return;
    event.preventDefault();
    this.thumb().setPointerCapture(event.pointerId);
    this.grip = { x: event.clientX, scroll: this.host.scrollLeft };
  }

  public drag(event: PointerEvent): void {
    if (Object.isUndefined(this.grip))
      return;
    this.host.scrollLeft = this.grip.scroll + (event.clientX - this.grip.x) * this.host.scrollWidth / this.host.clientWidth;
  }

  public release(): void {
    this.grip = undefined;
  }

  protected scrollAcross(event: WheelEvent): void {
    if (event.deltaX !== 0 || event.deltaY === 0 || this.host.scrollWidth <= this.host.clientWidth)
      return;
    event.preventDefault();
    this.host.scrollLeft += this.isRightToLeft() ? -event.deltaY : event.deltaY;
  }

  protected revealFocused(event: FocusEvent): void {
    if (event.target instanceof HTMLElement && event.target.matches(Resources.tabKeySelector))
      this.reveal(event.target);
    else if (this.isHeld())
      this.host.scrollLeft = this.followedScroll;
  }

  private scrolled(event: Event): void {
    if (event.target !== this.host)
      return;
    if (this.host.scrollLeft === this.followedScroll)
      this.placeThumb();
    else
      this.follow();
  }

  private follow(): void {
    this.placeThumb();
    this.followedScroll = this.host.scrollLeft;
    const active = this.host.querySelector<HTMLElement>(Resources.selectedTabSelector);
    this.isActiveWhole = !Object.isNull(active) && Math.abs(this.shiftOf(active)) < TabScrollerDirective.SCROLL_STEP;
  }

  private placeThumb(): void {
    const thumb = this.thumb();
    const [view, content] = [this.host.clientWidth, this.host.scrollWidth];
    const isFitting = content <= view;
    thumb.hidden = isFitting;
    if (isFitting)
      return;
    thumb.style.inlineSize = Resources.formatPixels(view * view / content);
    thumb.style.insetInlineStart = Resources.formatPixels(Math.abs(this.host.scrollLeft) * view / content);
  }

  private measureTabs(): boolean {
    const tabs = [...this.host.querySelectorAll<HTMLElement>(Resources.tabKeySelector)];
    this.observed.filter(t => !tabs.includes(t)).forEach(t => this.observer.unobserve(t));
    tabs.filter(t => !this.observed.includes(t)).forEach(t => this.observer.observe(t));
    this.observed = tabs;
    const start = this.startOf();
    const isShrinking = this.shrinks();
    const tabsWidth = tabs.reduce((sum, t) => sum + (isShrinking ? TabScrollerDirective.minimumOf(t) : TabScrollerDirective.widthOf(t)), 0);
    this.host.style.setProperty(Resources.tabsWidthProperty, Resources.formatPixels(start + tabsWidth + this.unfoldedWidth));
    const room = this.viewWidth() - start - this.unfoldedWidth + (isShrinking ? this.actionsWidth : 0);
    const isCompact = this.isRowCompact();
    const overflows = isCompact || tabsWidth > room + TabScrollerDirective.TOLERANCE;
    const isChanged = isCompact !== this.isCompactValue() || overflows !== this.isOverflowingValue();
    if (isChanged)
      this.holdFocus(isCompact);
    this.isCompactValue.set(isCompact);
    this.isOverflowingValue.set(overflows);
    return isChanged;
  }

  private isRowCompact(): boolean {
    const row = this.row();
    const rem = parseFloat(getComputedStyle(this.host.ownerDocument.documentElement).fontSize);
    return !Object.isNull(row) && row.getBoundingClientRect().width <= Resources.compactTabRowRem * rem;
  }

  private holdFocus(isCompact: boolean): void {
    const focused = this.host.ownerDocument.activeElement;
    if (focused instanceof HTMLElement && this.row()?.contains(focused) === true && (isCompact || this.actionBar().contains(focused)))
      this.heldFocus = focused;
  }

  private restoreFocus(): void {
    const held = this.heldFocus;
    this.heldFocus = null;
    if (Object.isNull(held) || held.checkVisibility({ visibilityProperty: true }) || this.isFocusMoved(held))
      return;
    const list = this.actionBar().querySelector<HTMLElement>(Resources.tabListButtonSelector);
    if (Object.isNull(list))
      this.focusReleased.emit();
    else
      list.focus({ preventScroll: true });
  }

  private isFocusMoved(held: HTMLElement): boolean {
    const { activeElement, body } = this.host.ownerDocument;
    return activeElement !== body && activeElement !== held;
  }

  private measureActions(): boolean {
    const width = this.actionBar().getBoundingClientRect().width;
    if (!this.isOverflowingValue())
      this.unfoldedWidth = width;
    if (width === this.actionsWidth)
      return false;
    this.actionsWidth = width;
    this.host.style.setProperty(Resources.tabActionsWidthProperty, Resources.formatPixels(width));
    return true;
  }

  private revealActive(): void {
    this.missedAt = this.isHeld() ? this.host.scrollLeft : Number.NaN;
    const active = this.host.querySelector<HTMLElement>(Resources.selectedTabSelector);
    if (!this.isHeld() && !Object.isNull(active))
      this.reveal(active);
  }

  private reveal(tab: HTMLElement): void {
    const shift = this.shiftOf(tab);
    if (Math.abs(shift) > TabScrollerDirective.TOLERANCE)
      this.host.scrollLeft += this.isRightToLeft() ? -shift : shift;
  }

  private shiftOf(tab: HTMLElement): number {
    const [row, box] = [this.host.getBoundingClientRect(), tab.getBoundingClientRect()];
    const [from, to] = this.isRightToLeft() ? [row.right - box.right, row.right - box.left] : [box.left - row.left, box.right - row.left];
    const [start, end] = [this.startOf(), this.viewWidth() - (this.shrinks() ? 0 : this.actionsWidth)];
    return from < start ? from - start : to > end ? Math.min(to - end, from - start) : 0;
  }

  private viewWidth(): number {
    return this.shrinks() ? this.host.getBoundingClientRect().width : this.host.clientWidth;
  }

  private isRightToLeft(): boolean {
    return getComputedStyle(this.host).direction === Resources.rightToLeft;
  }

  private startOf(): number {
    return parseFloat(getComputedStyle(this.host).paddingInlineStart);
  }

  private static widthOf(tab: HTMLElement): number {
    const style = getComputedStyle(tab);
    return tab.getBoundingClientRect().width + (parseFloat(style.marginInlineStart) || 0) + (parseFloat(style.marginInlineEnd) || 0);
  }

  private static minimumOf(tab: HTMLElement): number {
    const style = getComputedStyle(tab);
    return parseFloat(style.minWidth) + (parseFloat(style.marginInlineStart) || 0) + (parseFloat(style.marginInlineEnd) || 0);
  }

  private static readonly TOLERANCE: number = 0.5;
  private static readonly SCROLL_STEP: number = 1;
}
