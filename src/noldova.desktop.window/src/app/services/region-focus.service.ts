/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { InteractivityChecker } from "@angular/cdk/a11y";
import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject } from "@angular/core";

import "@noldova/context.core";

import { RegionStop } from "../models/region-stop.js";
import { WebViewFocusService } from "./web-view-focus.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class RegionFocusService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly checker: InteractivityChecker = inject(InteractivityChecker);
  private readonly viewFocus: WebViewFocusService = inject(WebViewFocusService);
  private readonly lastFocused: WeakMap<Element, WeakRef<HTMLElement>> = new WeakMap();

  public constructor() {
    const listening = new AbortController();
    this.document.addEventListener(Resources.focusInEvent, event => this.remember(event.target), { signal: listening.signal });
    inject(DestroyRef).onDestroy(() => listening.abort());
  }

  public move(step: number): void {
    const stops = this.stops();
    const focused = [this.document.activeElement].filter(t => !Object.isNull(t));
    const current = stops.findIndex(t => focused.some(u => t.holds(u)));
    const from = current >= 0 || step > 0 ? current : stops.length;
    const next = (from + step + stops.length) % stops.length;
    stops.slice(next, next + 1).forEach(t => this.viewFocus.focus(t.target));
  }

  public indexOf(element: Element | null): number {
    const region = element?.closest(Resources.regionSelector) ?? null;
    return Object.isNull(region) ? -1 : this.stops().findIndex(t => region.contains(t.target));
  }

  public focusAt(index: number): void {
    const stops = this.stops();
    const at = index < 0 || stops.length === 0 ? -1 : index % stops.length;
    stops.slice(at, at + 1).forEach(t => this.viewFocus.focus(t.target));
  }

  public hasStops(): boolean {
    return this.stops().length > 0;
  }

  private stops(): readonly RegionStop[] {
    return [...this.document.querySelectorAll<HTMLElement>(Resources.regionSelector)].flatMap(region => {
      const guests = [...region.querySelectorAll<HTMLElement>(Resources.webViewGuestSelector)].filter(t => t.checkVisibility(Resources.regionVisibility));
      const isInView = (element: Element, guest: HTMLElement): boolean => element.closest(Resources.webViewFrameSelector)?.contains(guest) === true;
      const isOutside = (element: Element): boolean => !guests.some(t => isInView(element, t));
      const target = this.lastFocusedIn(region, isOutside)
        ?? this.firstTabbable(region.querySelector<HTMLElement>(Resources.regionContentSelector), isOutside) ?? this.firstTabbable(region, isOutside);
      const own = Object.isNull(target) ? [] : [new RegionStop(target, t => region.contains(t) && isOutside(t))];
      return [...own, ...guests.map(guest => new RegionStop(guest, t => isInView(t, guest)))];
    });
  }

  private remember(target: EventTarget | null): void {
    if (!(target instanceof HTMLElement))
      return;
    const region = target.closest(Resources.regionSelector);
    if (!Object.isNull(region))
      this.lastFocused.set(region, new WeakRef(target));
  }

  private lastFocusedIn(region: Element, isOutside: (element: Element) => boolean): HTMLElement | null {
    const element = this.lastFocused.get(region)?.deref();
    if (Object.isUndefined(element) || !region.contains(element) || !isOutside(element) || element.matches(Resources.regionPassedSelector)
      || !this.checker.isFocusable(element))
      return null;
    return element;
  }

  private firstTabbable(root: HTMLElement | null, isOutside: (element: Element) => boolean): HTMLElement | null {
    if (Object.isNull(root))
      return null;
    return [...root.querySelectorAll<HTMLElement>(Resources.tabbableSelector)].find(t => isOutside(t) && !t.matches(Resources.regionPassedSelector) && this.checker.isFocusable(t) && this.checker.isTabbable(t)) ?? null;
  }
}
