/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT, Injectable, inject } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class PageCoverService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly listeners: Set<() => void> = new Set();
  private readonly changed: () => void = () => this.schedule();
  private readonly changes: MutationObserver = new MutationObserver(this.changed);
  private frame: number | null = null;

  public watch(listener: () => void): () => void {
    this.listeners.add(listener);
    if (this.listeners.size === 1)
      this.start();
    return () => {
      if (this.listeners.delete(listener) && this.listeners.size === 0)
        this.stop();
    };
  }

  public isCovered(area: Element, place: DOMRectReadOnly): boolean {
    const drawn = [...this.document.querySelectorAll(Resources.pageCoverSelector)];
    return drawn.some(t => !area.contains(t) && PageCoverService.touches(t, place)) || PageCoverService.pointsOf(place).some(([x, y]) => {
      const top = this.document.elementFromPoint(x, y);
      return !Object.isNull(top) && !area.contains(top) && !top.contains(area) && Object.isNull(top.closest(Resources.dockOverPartsSelector)) && !top.matches(Resources.dockOutsideSelector);
    });
  }

  public findPart(area: Element, place: DOMRectReadOnly): DOMRectReadOnly | null {
    let part = place;
    for (const over of this.document.querySelectorAll(Resources.dockOverPartsSelector))
      part = PageCoverService.cut(part, PageCoverService.boxOf(over));
    const isPart = part.width > 0 && part.height > 0 && (part.width < place.width || part.height < place.height);
    return isPart && !this.isCovered(area, part) ? part : null;
  }

  public hasDialog(): boolean {
    return !Object.isNull(this.document.querySelector(Resources.dialogContainerSelector));
  }

  private start(): void {
    this.changes.observe(this.document.body, { subtree: true, childList: true, attributes: true, attributeFilter: [...Resources.pageCoverAttributes] });
    for (const event of Resources.pageCoverEvents)
      this.document.addEventListener(event, this.changed, true);
    this.document.defaultView?.addEventListener(Resources.resizeEvent, this.changed);
  }

  private stop(): void {
    this.changes.disconnect();
    for (const event of Resources.pageCoverEvents)
      this.document.removeEventListener(event, this.changed, true);
    this.document.defaultView?.removeEventListener(Resources.resizeEvent, this.changed);
    if (!Object.isNull(this.frame))
      cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private schedule(): void {
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      for (const listener of [...this.listeners])
        listener();
    });
  }

  private static touches(element: Element, place: DOMRectReadOnly): boolean {
    return PageCoverService.meets(PageCoverService.boxOf(element), place);
  }

  private static meets(box: DOMRectReadOnly, place: DOMRectReadOnly): boolean {
    return box.width > 0 && box.height > 0 && box.left < place.right && box.right > place.left && box.top < place.bottom && box.bottom > place.top;
  }

  private static cut(place: DOMRectReadOnly, box: DOMRectReadOnly): DOMRectReadOnly {
    if (!PageCoverService.meets(box, place))
      return place;
    const isAcross = box.top <= place.top && box.bottom >= place.bottom;
    const left = isAcross && box.left <= place.left ? Math.ceil(box.right) : place.left;
    const right = isAcross && box.right >= place.right ? Math.floor(box.left) : place.right;
    const bottom = box.left <= place.left && box.right >= place.right && box.bottom >= place.bottom ? Math.floor(box.top) : place.bottom;
    return new DOMRectReadOnly(left, place.top, Math.max(right - left, 0), Math.max(bottom - place.top, 0));
  }

  private static boxOf(element: Element): DOMRectReadOnly {
    if (!(element instanceof HTMLElement) || !element.matches(Resources.dockOverPartsSelector) || Object.isNull(element.offsetParent))
      return element.getBoundingClientRect();
    const around = element.offsetParent.getBoundingClientRect();
    return new DOMRectReadOnly(around.left + element.offsetLeft, around.top + element.offsetTop, element.offsetWidth, element.offsetHeight);
  }

  private static pointsOf(place: DOMRectReadOnly): readonly (readonly [number, number])[] {
    const across = [place.left + 1, (place.left + place.right) / 2, place.right - 2];
    const down = [place.top + 1, (place.top + place.bottom) / 2, place.bottom - 2];
    return across.flatMap(x => down.map((y): readonly [number, number] => [x, y]));
  }
}
