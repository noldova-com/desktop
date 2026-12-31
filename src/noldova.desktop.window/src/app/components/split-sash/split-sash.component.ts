/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Signal, computed, inject, input } from "@angular/core";

import { AppearanceService, SashComponent, SashOrientation } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import type { DockSide } from "../../enums/dock-side.js";
import { SplitAxis } from "../../enums/split-axis.js";
import type { SplitHandle } from "../../models/layout/split-handle.js";
import { AutoHideService } from "../../services/auto-hide.service.js";
import { LayoutService } from "../../services/layout.service.js";
import { WindowRowTabsService } from "../../services/window-row-tabs.service.js";

@Component({
  selector: "nol-split-sash",
  imports: [SashComponent],
  templateUrl: "./split-sash.component.html",
  styleUrl: "./split-sash.component.css",
  host: {
    "[attr.data-split]": "handle().split.id",
    "[attr.data-index]": "handle().index",
    "[style.left.rem]": "handle().bounds.x",
    "[style.top.rem]": "handle().bounds.y",
    "[style.width.rem]": "handle().bounds.width",
    "[class.nol-split-sash-at-row]": "isAtWindowRow()",
    "[class.nol-split-sash-over]": "over() !== null",
    "[attr.data-over]": "over()",
    "(pointerenter)": "autoHide.enter(over())",
    "(pointerleave)": "autoHide.leave(over())",
    "[style.height]": "resources.formatGroupHeight(handle().bounds.height, isAtWindowRow())"
  }
})
export class SplitSashComponent {
  private readonly appearance: AppearanceService = inject(AppearanceService);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly documentTabs: WindowRowTabsService = inject(WindowRowTabsService);

  protected readonly resources: typeof Resources = Resources;
  protected readonly autoHide: AutoHideService = inject(AutoHideService);
  protected readonly over: Signal<DockSide | null> = computed(() => {
    const { split } = this.handle();
    return this.layout.geometry().isOverHandle(this.handle()) ? this.layout.layout().docks.find(t => t.root?.nodeIds.includes(split.id) === true)?.side ?? null : null;
  });
  protected readonly orientation: Signal<SashOrientation> = computed(() => this.handle().split.axis === SplitAxis.Horizontal ? SashOrientation.Vertical : SashOrientation.Horizontal);
  protected readonly value: Signal<number> = computed(() => this.pixels(this.handle().leadingLength));

  protected readonly isAtWindowRow: Signal<boolean> = computed(() => this.documentTabs.isRowShared() && Object.isNull(this.over()) && this.orientation() === SashOrientation.Vertical
    && this.handle().bounds.y === 0 && this.layout.geometry().middle.x <= this.handle().bounds.x && this.handle().bounds.right <= this.layout.geometry().middle.right);

  public readonly handle = input.required<SplitHandle>();

  protected pixels(length: number): number {
    return Math.round(length * this.appearance.typography().rootSize);
  }

  protected resize(delta: number): void {
    this.layout.resizeSplit(this.handle(), this.handle().leadingLength + delta / this.appearance.typography().rootSize);
  }
}
