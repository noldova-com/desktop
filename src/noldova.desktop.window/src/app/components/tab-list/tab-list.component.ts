/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { NgTemplateOutlet } from "@angular/common";
import { Component, ElementRef, type Signal, afterRenderEffect, computed, inject, input } from "@angular/core";

import { Resources } from "../../../resources.js";
import { DockSide } from "../../enums/dock-side.js";
import type { ISelectedTab } from "../../interfaces/i-selected-tab.js";
import type { TabListPart } from "../../models/layout/tab-list-part.js";
import { WindowRowTabsService } from "../../services/window-row-tabs.service.js";

@Component({
  selector: "nol-tab-list",
  imports: [NgTemplateOutlet],
  templateUrl: "./tab-list.component.html",
  styleUrl: "./tab-list.component.css",
  host: {
    "[class.nol-tab-list-folded]": "isFolded()",
    "[class.nol-tab-list-across]": "isAcross()",
    "(keydown)": "onKey($event)"
  }
})
export class TabListComponent {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly documentTabs: WindowRowTabsService = inject(WindowRowTabsService);

  protected readonly parts: Signal<readonly TabListPart[]> = computed(() => this.isFolded() === this.documentTabs.isListFolded() ? this.documentTabs.parts() : []);
  protected readonly isAcross: Signal<boolean> = computed(() => this.isFolded() && this.documentTabs.foldedSide() === DockSide.Bottom);

  private readonly shown: Signal<ISelectedTab | null> = computed(() => {
    const part = this.documentTabs.shownPart();
    return Object.isNull(part) || this.parts().length === 0 || Object.isNull(this.documentTabs.barOf(part.group.id)) ? null
      : { groupId: part.group.id, tab: part.group.active?.key, index: part.group.tabs.findIndex(t => t.equals(part.group.active)), count: part.group.tabs.length };
  });
  private revealed: ISelectedTab | null = null;

  public readonly isFolded = input<boolean>(false);

  public constructor() {
    afterRenderEffect(() => {
      const [shown, before] = [this.shown(), this.revealed];
      this.revealed = shown;
      const isSame = shown?.groupId === before?.groupId && shown?.tab === before?.tab;
      const isMoved = shown?.count === before?.count && shown?.index !== before?.index;
      if (!isSame || isMoved)
        this.reveal(shown);
    });
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented)
      this.reveal(this.shown());
  }

  private reveal(shown: ISelectedTab | null): void {
    if (!Object.isNull(shown))
      this.host.querySelector(Resources.formatSelectedTab(shown.groupId))?.scrollIntoView(Resources.nearestPlace);
  }
}
