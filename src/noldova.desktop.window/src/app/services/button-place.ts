/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../../resources.js";

export class ButtonPlace {
  private readonly button: HTMLElement;
  private readonly tell: (place: JsonObject | null) => void;
  private readonly view: Window | null;
  private readonly sizes: ResizeObserver = new ResizeObserver(() => this.follow());
  private readonly followScroll: () => void = () => this.follow();
  private readonly followPointer: (event: PointerEvent) => void = t => this.follow(t);
  private position: IntersectionObserver | null = null;
  private outline: string | null = null;
  private isWhole: boolean = true;
  private told: string | null = null;

  public constructor(button: HTMLElement, tell: (place: JsonObject | null) => void) {
    this.button = button;
    this.tell = tell;
    this.view = button.ownerDocument.defaultView;
    for (let element: HTMLElement | null = button; !Object.isNull(element); element = element.parentElement)
      this.sizes.observe(element);
    this.view?.addEventListener(Resources.scrollEvent, this.followScroll, { capture: true, passive: true });
    this.view?.addEventListener(Resources.pointerOverEvent, this.followPointer, { capture: true, passive: true });
    this.view?.addEventListener(Resources.pointerDownEvent, this.followPointer, { capture: true, passive: true });
  }

  public end(): void {
    this.sizes.disconnect();
    this.position?.disconnect();
    this.view?.removeEventListener(Resources.scrollEvent, this.followScroll, { capture: true });
    this.view?.removeEventListener(Resources.pointerOverEvent, this.followPointer, { capture: true });
    this.view?.removeEventListener(Resources.pointerDownEvent, this.followPointer, { capture: true });
    this.tell(null);
  }

  private follow(pointer?: PointerEvent): void {
    const bounds = this.button.getBoundingClientRect();
    this.watchPosition(bounds);
    const [x, y] = [Math.ceil(bounds.left), Math.ceil(bounds.top)];
    const place = this.isShown(bounds, pointer) ? { x, y, width: Math.floor(bounds.right) - x, height: Math.floor(bounds.bottom) - y } : null;
    const told = JSON.stringify(place);
    if (told === this.told)
      return;
    this.told = told;
    this.tell(place);
  }

  private watchPosition({ left, top, right, bottom }: DOMRect): boolean {
    const { clientWidth, clientHeight } = this.button.ownerDocument.documentElement;
    const outline = [top, clientWidth - right, clientHeight - bottom, left].map(t => `${-Math.floor(t)}px`).join(" ");
    if (outline === this.outline)
      return false;
    this.outline = outline;
    this.position?.disconnect();
    this.position = new IntersectionObserver(t => this.followPosition(t), { root: this.button.ownerDocument, rootMargin: outline, threshold: Resources.buttonPlaceThresholds });
    this.position.observe(this.button);
    return true;
  }

  private followPosition(entries: readonly IntersectionObserverEntry[]): void {
    if (!this.watchPosition(this.button.getBoundingClientRect()))
      this.isWhole = entries.every(t => t.intersectionRatio >= Resources.buttonPlaceWhole);
    this.follow();
  }

  private isShown({ left, top, right, bottom }: DOMRect, pointer?: PointerEvent): boolean {
    if (!this.isWhole || !this.button.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      return false;
    const isOver = !Object.isUndefined(pointer) && pointer.clientX >= left && pointer.clientX < right && pointer.clientY >= top && pointer.clientY < bottom;
    const [x, y] = isOver ? [pointer.clientX, pointer.clientY] : [(left + right) / 2, (top + bottom) / 2];
    return this.button.contains(this.button.ownerDocument.elementFromPoint(x, y));
  }
}
