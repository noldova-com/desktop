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
  private readonly followChange: () => void = () => this.follow();
  private readonly followPointer: (event: PointerEvent) => void = t => this.follow(t);
  private readonly sight: IntersectionObserver = new IntersectionObserver(() => this.follow(), Resources.buttonSightOptions);
  private readonly changes: MutationObserver = new MutationObserver(() => this.follow());
  private position: IntersectionObserver | null = null;
  private outline: string | null = null;
  private isWhole: boolean = true;
  private told: string | null = null;
  private frame: number | null = null;

  public constructor(button: HTMLElement, tell: (place: JsonObject | null) => void) {
    this.button = button;
    this.tell = tell;
    this.view = button.ownerDocument.defaultView;
    for (const element of this.readSurroundings()) {
      this.sizes.observe(element);
      this.changes.observe(element, Resources.buttonChanges);
    }
    this.changes.observe(button.ownerDocument.head, Resources.buttonChanges);
    this.sight.observe(button);
    for (const name of Resources.buttonAnimationEvents)
      this.view?.addEventListener(name, this.followChange, { capture: true, passive: true });
    this.view?.addEventListener(Resources.scrollEvent, this.followChange, { capture: true, passive: true });
    this.view?.addEventListener(Resources.pointerOverEvent, this.followPointer, { capture: true, passive: true });
    this.view?.addEventListener(Resources.pointerDownEvent, this.followPointer, { capture: true, passive: true });
  }

  public end(): void {
    this.sizes.disconnect();
    this.position?.disconnect();
    this.sight.disconnect();
    this.changes.disconnect();
    if (!Object.isNull(this.frame))
      cancelAnimationFrame(this.frame);
    for (const name of Resources.buttonAnimationEvents)
      this.view?.removeEventListener(name, this.followChange, { capture: true });
    this.view?.removeEventListener(Resources.scrollEvent, this.followChange, { capture: true });
    this.view?.removeEventListener(Resources.pointerOverEvent, this.followPointer, { capture: true });
    this.view?.removeEventListener(Resources.pointerDownEvent, this.followPointer, { capture: true });
    this.tell(null);
  }

  private static isUncut({ boundingClientRect: whole, intersectionRect: seen }: IntersectionObserverEntry): boolean {
    return Math.max(seen.left - whole.left, seen.top - whole.top, whole.right - seen.right, whole.bottom - seen.bottom) < 1;
  }

  private follow(pointer?: PointerEvent): void {
    const bounds = this.button.getBoundingClientRect();
    this.watchPosition(bounds);
    this.watchAnimations();
    const [x, y] = [Math.ceil(bounds.left), Math.ceil(bounds.top)];
    const place = this.isShown(bounds, pointer) ? { x, y, width: Math.floor(bounds.right) - x, height: Math.floor(bounds.bottom) - y } : null;
    const told = JSON.stringify(place);
    if (told === this.told)
      return;
    this.told = told;
    this.tell(place);
  }

  private readSurroundings(): readonly HTMLElement[] {
    const surroundings: HTMLElement[] = [];
    for (let element: HTMLElement | null = this.button; !Object.isNull(element); element = element.parentElement)
      surroundings.push(element);
    return surroundings;
  }

  private watchAnimations(): void {
    if (!Object.isNull(this.frame) || !this.readSurroundings().some(t => t.getAnimations().some(u => u.playState === Resources.runningAnimation)))
      return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.follow();
    });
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
      this.isWhole = entries.every(t => ButtonPlace.isUncut(t));
    this.follow();
  }

  private isShown({ left, top, right, bottom }: DOMRect, pointer?: PointerEvent): boolean {
    const opacity = this.readSurroundings().reduce((t, u) => t * Number(getComputedStyle(u).opacity), 1);
    if (!this.isWhole || opacity < Resources.buttonOpacity || !this.button.checkVisibility({ visibilityProperty: true }))
      return false;
    const isOver = !Object.isUndefined(pointer) && pointer.clientX >= left && pointer.clientX < right && pointer.clientY >= top && pointer.clientY < bottom;
    const [x, y] = isOver ? [pointer.clientX, pointer.clientY] : [(left + right) / 2, (top + bottom) / 2];
    return this.button.contains(this.button.ownerDocument.elementFromPoint(x, y));
  }
}
