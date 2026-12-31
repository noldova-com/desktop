/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { ErrorHandler, Injectable, Injector, afterNextRender, inject } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { DockGoal } from "../enums/dock-goal.js";
import { DockSide } from "../enums/dock-side.js";
import type { IDockLook } from "../interfaces/i-dock-look.js";
import type { IDockSlide } from "../interfaces/i-dock-slide.js";
import { DockTurn } from "../models/layout/dock-turn.js";
import { LayoutService } from "./layout.service.js";

@Injectable({ providedIn: "root" })
export class DockSlideService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly injector: Injector = inject(Injector);
  private readonly goals: Map<DockSide, DockGoal> = new Map();
  private readonly looks: Map<DockSide, IDockLook> = new Map();
  private readonly running: Map<DockSide, IDockSlide> = new Map();
  private readonly glides: Map<DockSide, readonly Animation[]> = new Map();

  public follow(side: DockSide, goal: DockGoal | null, finished: () => void): void {
    if (Object.isNull(goal)) {
      this.goals.delete(side);
      this.looks.delete(side);
      this.stop(side);
      return;
    }
    const before = this.goals.get(side);
    const look = this.looks.get(side) ?? null;
    const [open, closed] = this.extentsOf(side);
    const from = this.currentOf(side) ?? look?.extent ?? (Object.isUndefined(before) ? closed : open);
    const to = goal === DockGoal.Closed ? closed : open;
    this.goals.set(side, goal);
    this.looks.delete(side);
    this.stop(side);
    const isAtOnce = matchMedia(Resources.reducedMotionQuery).matches || this.document.hidden || goal === DockGoal.Closed && from === to;
    const slide = { from, to, animations: isAtOnce ? [] : this.slide(side, open - from, open - to, goal) };
    this.running.set(side, slide);
    if (!Object.isNull(look) && !isAtOnce)
      queueMicrotask(() => this.glide(side, slide, look));
    if (goal === DockGoal.Open)
      return;
    this.finishAsync(side, slide, finished).catch((error: unknown) => this.errors.handleError(error));
    if (goal === DockGoal.Docked)
      requestAnimationFrame(() => this.uncover(side, slide, open));
  }

  public look(side: DockSide): IDockLook {
    return this.looks.get(side) ?? this.measure(side);
  }

  public start(side: DockSide, look: IDockLook): void {
    this.looks.set(side, look);
    afterNextRender({ read: () => this.looks.delete(side) }, { injector: this.injector });
  }

  private measure(side: DockSide): IDockLook {
    const geometry = this.layout.geometry();
    const isOpen = geometry.isShown(side) && !geometry.isCollapsed(side);
    const tops = [...this.document.querySelectorAll(Resources.formatDockGroups(side))].map(t => t.getBoundingClientRect().top);
    return {
      extent: isOpen ? this.currentOf(side) ?? geometry.extentOf(side, geometry.dock(side)) : null,
      top: Math.min(...tops),
      isDocked: isOpen && !geometry.isOver(side),
      turn: this.layout.turns().get(side) ?? null,
      rows: [...this.document.querySelectorAll(Resources.formatListParts(side))].map(t => DockSlideService.rowOf(t))
    };
  }

  private async finishAsync(side: DockSide, slide: IDockSlide, finished: () => void): Promise<void> {
    await Promise.allSettled(slide.animations.map(t => t.finished));
    if (this.running.get(side) === slide)
      finished();
  }

  private stop(side: DockSide): void {
    for (const animation of [...this.running.get(side)?.animations ?? [], ...this.glides.get(side) ?? []])
      animation.cancel();
    this.running.delete(side);
    this.glides.delete(side);
  }

  private currentOf(side: DockSide): number | null {
    const slide = this.running.get(side);
    const progress = DockSlideService.progressOf(slide);
    return Object.isUndefined(slide) || Object.isNull(progress) ? null : slide.from + (slide.to - slide.from) * progress;
  }

  private extentsOf(side: DockSide): readonly [number, number] {
    const geometry = this.layout.geometry();
    const bounds = geometry.dock(side);
    const open = geometry.extentOf(side, bounds);
    const strip = this.isStill(side) ? geometry.rail(side) : null;
    return [open, Object.isNull(strip) ? open - bounds.length(this.layout.layout().dock(side).axis) : geometry.extentOf(side, strip)];
  }

  private isStill(side: DockSide): boolean {
    return side !== DockSide.Bottom && this.layout.geometry().uncovers(side);
  }

  private uncover(side: DockSide, slide: IDockSlide, open: number): void {
    const progress = DockSlideService.progressOf(slide);
    const geometry = this.layout.geometry();
    const strip = geometry.rail(side);
    if (this.running.get(side) !== slide || Object.isNull(progress) || !geometry.isTurned(side) || Object.isNull(strip))
      return;
    const hidden = (open - slide.from - (slide.to - slide.from) * progress) / (open - geometry.extentOf(side, strip));
    this.layout.turn(side, new DockTurn(false, Math.max(1 - progress, hidden)));
    requestAnimationFrame(() => this.uncover(side, slide, open));
  }

  private slide(side: DockSide, from: number, to: number, goal: DockGoal): readonly Animation[] {
    const rootSize = Number.parseFloat(getComputedStyle(this.document.documentElement).fontSize);
    const isStill = this.isStill(side);
    const isWhole = !isStill && this.layout.geometry().isTurned(side);
    const fill = goal === DockGoal.Closed ? Resources.keptFill : Resources.noFill;
    const animations: Animation[] = [];
    const move = (part: Element, direction: number): void => {
      const frames = [from, to].map(t => ({ transform: DockSlideService.formatShift(side, t * rootSize * direction) }));
      animations.push(part.animate(frames, { duration: Resources.dockSlideDuration, easing: Resources.dockSlideEasing, fill }));
    };
    for (const part of this.document.querySelectorAll(Resources.formatSlidParts(side))) {
      const isGroup = part.matches(Resources.overGroupSelector);
      if (isGroup && (isStill || isWhole))
        move(part, 1);
      if (isGroup && isWhole)
        continue;
      for (const content of part.children)
        move(content, isGroup && isStill ? -1 : 1);
    }
    return animations;
  }

  private glide(side: DockSide, slide: IDockSlide, before: IDockLook): void {
    const { top } = this.measure(side);
    const rise = Number.isFinite(before.top) ? before.top - top : 0;
    for (const part of this.document.querySelectorAll(Resources.formatSlidParts(side)))
      for (const moved of part.matches(Resources.overGroupSelector) ? [part] : part.children)
        this.move(side, slide, moved, rise, 0);
    this.glideRows(side, slide, before, top, rise);
  }

  private glideRows(side: DockSide, slide: IDockSlide, before: IDockLook, top: number, rise: number): void {
    if (this.running.get(side) !== slide || Object.isNull(DockSlideService.progressOf(slide)))
      return;
    const parts = [...this.document.querySelectorAll(Resources.formatListParts(side))];
    if (parts.length < before.rows.length) {
      requestAnimationFrame(() => this.glideRows(side, slide, before, top, rise));
      return;
    }
    const moved = this.measure(side).top - top;
    const end = this.stripLift(side, moved);
    for (const [index, part] of parts.entries())
      this.move(side, slide, part, Number(before.rows[index]) - DockSlideService.rowOf(part) + moved - rise, end);
  }

  private stripLift(side: DockSide, moved: number): number {
    const list = this.document.querySelector(Resources.formatTabList(side));
    const folded = this.document.querySelector(Resources.formatFoldedTabList(side));
    return Object.isNull(list) || Object.isNull(folded) ? 0 : Math.min(0, folded.getBoundingClientRect().top - list.getBoundingClientRect().top + moved);
  }

  private move(side: DockSide, slide: IDockSlide, part: Element, from: number, to: number): void {
    if (!(Math.max(Math.abs(from), Math.abs(to)) >= Resources.leastGlide))
      return;
    const glide = part.animate([{ translate: Resources.formatGlide(from) }, { translate: Resources.formatGlide(to) }],
      { duration: Resources.dockSlideDuration, easing: Resources.dockSlideEasing, fill: Resources.keptFill });
    for (const { currentTime } of slide.animations.slice(0, 1))
      glide.currentTime = currentTime;
    this.glides.set(side, [...this.glides.get(side) ?? [], glide]);
  }

  private static rowOf(part: Element): number {
    return part.querySelector(Resources.tabSelector)?.getBoundingClientRect().top ?? Number.NaN;
  }

  private static progressOf(slide: IDockSlide | undefined): number | null {
    return slide?.animations[0]?.effect?.getComputedTiming().progress ?? null;
  }

  private static formatShift(side: DockSide, distance: number): string {
    if (distance === 0)
      return Resources.noTransform;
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
