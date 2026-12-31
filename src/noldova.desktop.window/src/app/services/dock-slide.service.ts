/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { ErrorHandler, Injectable, inject } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { DockSide } from "../enums/dock-side.js";
import { LayoutService } from "./layout.service.js";

@Injectable({ providedIn: "root" })
export class DockSlideService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly shown: Set<DockSide> = new Set();
  private readonly running: Map<DockSide, readonly Animation[]> = new Map();

  public follow(side: DockSide, isOver: boolean, isLeaving: boolean, finished: () => void): void {
    if (!isOver) {
      this.shown.delete(side);
      this.stop(side);
      return;
    }
    if (isLeaving === !this.shown.has(side))
      return;
    if (isLeaving)
      this.shown.delete(side);
    else
      this.shown.add(side);
    this.stop(side);
    const slides = matchMedia(Resources.reducedMotionQuery).matches || this.document.hidden ? [] : this.slide(side, isLeaving);
    this.running.set(side, slides);
    if (isLeaving)
      this.finishAsync(side, slides, finished).catch((error: unknown) => this.errors.handleError(error));
  }

  private async finishAsync(side: DockSide, slides: readonly Animation[], finished: () => void): Promise<void> {
    await Promise.allSettled(slides.map(t => t.finished));
    if (this.running.get(side) === slides)
      finished();
  }

  private stop(side: DockSide): void {
    for (const slide of this.running.get(side) ?? [])
      slide.cancel();
    this.running.delete(side);
  }

  private slide(side: DockSide, isLeaving: boolean): readonly Animation[] {
    const rootSize = Number.parseFloat(getComputedStyle(this.document.documentElement).fontSize);
    const geometry = this.layout.geometry();
    const length = geometry.dock(side).length(this.layout.layout().dock(side).axis);
    const isStill = side !== DockSide.Bottom && geometry.coversStrip(side);
    const distance = (isStill ? length - geometry.metrics.strip : length) * rootSize;
    const slides: Animation[] = [];
    const move = (part: Element, shift: number): void => {
      const closed = { transform: DockSlideService.formatShift(side, shift) };
      const open = { transform: Resources.noTransform };
      slides.push(part.animate(isLeaving ? [open, closed] : [closed, open], { duration: Resources.dockSlideDuration, easing: Resources.dockSlideEasing, fill: isLeaving ? Resources.keptFill : Resources.noFill }));
    };
    for (const part of this.document.querySelectorAll(Resources.formatSlidParts(side))) {
      const isRevealed = isStill && part.matches(Resources.overGroupSelector);
      if (isRevealed)
        move(part, distance);
      for (const content of part.children)
        move(content, isRevealed ? -distance : distance);
    }
    return slides;
  }

  private static formatShift(side: DockSide, distance: number): string {
    switch (side) {
      case DockSide.Left:
        return Resources.formatShift(-distance, 0);
      case DockSide.Right:
        return Resources.formatShift(distance, 0);
      default:
        return Resources.formatShift(0, distance);
    }
  }
}
