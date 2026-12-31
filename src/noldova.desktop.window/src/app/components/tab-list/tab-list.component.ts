/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { NgTemplateOutlet } from "@angular/common";
import { Component, ElementRef, type Signal, type WritableSignal, afterRenderEffect, computed, inject, input, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { AppearanceService } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import { DockSide } from "../../enums/dock-side.js";
import type { ISelectedTab } from "../../interfaces/i-selected-tab.js";
import type { TabListPart } from "../../models/layout/tab-list-part.js";
import { AutoHideService } from "../../services/auto-hide.service.js";
import { LayoutService } from "../../services/layout.service.js";
import { WindowRowTabsService } from "../../services/window-row-tabs.service.js";

@Component({
  selector: "nol-tab-list",
  imports: [NgTemplateOutlet],
  templateUrl: "./tab-list.component.html",
  styleUrl: "./tab-list.component.css",
  host: {
    "[class.nol-tab-list-folded]": "isFolded()",
    "[class.nol-tab-list-across]": "isAcross()",
    "[class.nol-tab-list-over]": "isOver()",
    "[style.padding-top.px]": "isOver() ? top() : null",
    "[style.padding-bottom]": "resources.formatListEnd(spare())",
    "(scroll)": "noteScroll()",
    "(keydown)": "onKey($event)"
  }
})
export class TabListComponent {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly layout: LayoutService = inject(LayoutService);
  private readonly appearance: AppearanceService = inject(AppearanceService);
  private readonly autoHide: AutoHideService = inject(AutoHideService);

  protected readonly resources: typeof Resources = Resources;
  protected readonly documentTabs: WindowRowTabsService = inject(WindowRowTabsService);

  protected readonly parts: Signal<readonly TabListPart[]> = computed(() => this.isFolded() === this.documentTabs.isListFolded() ? this.documentTabs.parts() : []);
  protected readonly isAcross: Signal<boolean> = computed(() => this.isFolded() && this.documentTabs.foldedSide() === DockSide.Bottom);

  private readonly shown: Signal<ISelectedTab | null> = computed(() => {
    const part = this.documentTabs.shownPart();
    return Object.isNull(part) || this.parts().length === 0 || Object.isNull(this.documentTabs.barOf(part.group.id)) ? null
      : { groupId: part.group.id, tab: part.group.active?.key, index: part.group.tabs.findIndex(t => t.equals(part.group.active)), count: part.group.tabs.length };
  });
  private readonly place: Signal<string | null> = computed(() => {
    const geometry = this.layout.geometry();
    const side = this.documentTabs.listSide();
    const isKept = !Object.isNull(side) && side !== DockSide.Bottom && (this.layout.layout().dock(side).isAutoHide || geometry.isTurned(side));
    return isKept && this.isFolded() === this.documentTabs.isListFolded() ? `${side}${Resources.detailSeparator}${geometry.isOver(side)}` : null;
  });
  private revealed: ISelectedTab | null = null;
  private placed: string | null = null;

  protected readonly top: WritableSignal<number> = signal(0);
  protected readonly spare: WritableSignal<number> = signal(0);
  protected readonly isOver: Signal<boolean> = computed(() => {
    const side = this.documentTabs.listSide();
    return !this.isFolded() && !Object.isNull(side) && this.layout.geometry().coversStrip(side);
  });

  private readonly isPointed: Signal<boolean> = computed(() => this.isOver() && this.autoHide.pointed() === this.documentTabs.listSide());

  public readonly isFolded = input<boolean>(false);

  public constructor() {
    afterRenderEffect(() => {
      this.layout.geometry();
      this.appearance.painted();
      if (this.isOver())
        untracked(() => this.align());
    });
    afterRenderEffect(() => {
      const place = this.place();
      if (Object.isNull(place) || place === this.placed || this.parts().some(t => Object.isNull(this.documentTabs.barOf(t.group.id)))) {
        this.placed = Object.isNull(place) ? null : this.placed;
        return;
      }
      this.top();
      this.placed = place;
      this.revealed = this.shown();
      this.host.scrollTop = this.documentTabs.listScroll;
    });
    afterRenderEffect(() => {
      const [shown, before] = [this.shown(), this.revealed];
      this.revealed = shown;
      const isSame = shown?.groupId === before?.groupId && shown?.tab === before?.tab;
      const isMoved = shown?.count === before?.count && shown?.index !== before?.index;
      const isClosed = (shown?.count ?? 0) < (before?.count ?? 0);
      if ((!isSame || isMoved) && !(isClosed && untracked(this.isPointed)))
        this.reveal(shown);
    });
    afterRenderEffect(() => {
      this.parts();
      this.spare();
      if (this.isPointed())
        this.keepPlace();
      else
        this.spare.set(0);
    });
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented)
      this.reveal(this.shown());
  }

  protected noteScroll(): void {
    if (!Object.isNull(this.placed))
      this.documentTabs.listScroll = this.host.scrollTop;
  }

  private align(): void {
    for (const folded of this.host.ownerDocument.querySelectorAll(Resources.foldedTabListSelector))
      this.top.set(Math.max(0, folded.getBoundingClientRect().top - this.host.getBoundingClientRect().top));
  }

  private keepPlace(): void {
    const place = this.documentTabs.listScroll;
    if (place - this.host.scrollTop < 1)
      return;
    this.host.scrollTop = place;
    const short = place - this.host.scrollTop;
    if (short >= 1)
      this.spare.update(t => t + Math.ceil(short));
  }

  private reveal(shown: ISelectedTab | null): void {
    if (!Object.isNull(shown))
      this.host.querySelector(Resources.formatSelectedTab(shown.groupId))?.scrollIntoView(Resources.nearestPlace);
  }
}
