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
    "[class.nol-tab-list-across]": "isAcross()"
  }
})
export class TabListComponent {
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly documentTabs: WindowRowTabsService = inject(WindowRowTabsService);

  protected readonly parts: Signal<readonly TabListPart[]> = computed(() => this.isFolded() === this.documentTabs.isListFolded() ? this.documentTabs.parts() : []);
  protected readonly isAcross: Signal<boolean> = computed(() => this.isFolded() && this.documentTabs.foldedSide() === DockSide.Bottom);

  private readonly shown: Signal<ISelectedTab | null> = computed(() => {
    const part = this.documentTabs.shownPart();
    return Object.isNull(part) || this.parts().length === 0 || Object.isNull(this.documentTabs.barOf(part.group.id)) ? null : { groupId: part.group.id, tab: part.group.active?.key };
  }, { equal: (a, b) => a?.groupId === b?.groupId && a?.tab === b?.tab });

  public readonly isFolded = input<boolean>(false);

  public constructor() {
    afterRenderEffect(() => {
      const groupId = this.shown()?.groupId;
      if (!Object.isUndefined(groupId))
        this.host.querySelector(Resources.formatSelectedTab(groupId))?.scrollIntoView(Resources.nearestPlace);
    });
  }
}
