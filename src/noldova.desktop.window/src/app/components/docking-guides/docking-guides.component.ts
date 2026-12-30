/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, DestroyRef, ElementRef, type Signal, afterRenderEffect, computed, inject } from "@angular/core";

import "@noldova/context.core";
import { DockingDirection, DockingGuideComponent, DockingPlateComponent, type IOverlayLayerHold } from "@noldova/ui.components.angular";

import { Resources } from "../../../resources.js";
import { BottomDockSpan } from "../../enums/bottom-dock-span.js";
import { DockSide } from "../../enums/dock-side.js";
import type { Bounds } from "../../models/layout/bounds.js";
import { DockingOverlay } from "../../models/layout/docking-overlay.js";
import { GroupDropTarget } from "../../models/layout/group-drop-target.js";
import type { GroupFrame } from "../../models/layout/group-frame.js";
import { SideDropTarget } from "../../models/layout/side-drop-target.js";
import { SplitDropTarget } from "../../models/layout/split-drop-target.js";
import type { TabSet } from "../../models/layout/tab-set.js";
import { LayoutService } from "../../services/layout.service.js";
import { OverlayLayerService } from "../../services/overlay-layer.service.js";
import { TabDragService } from "../../services/tab-drag.service.js";
import { TabLabelService } from "../../services/tab-label.service.js";

@Component({
  selector: "nol-docking-guides",
  imports: [DockingGuideComponent, DockingPlateComponent],
  templateUrl: "./docking-guides.component.html",
  styleUrl: "./docking-guides.component.css"
})
export class DockingGuidesComponent {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly layer: OverlayLayerService = inject(OverlayLayerService);
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly home: Comment = this.host.ownerDocument.createComment(String.empty);
  private hold: IOverlayLayerHold | null = null;

  protected readonly resources: typeof Resources = Resources;
  protected readonly drag: TabDragService = inject(TabDragService);
  protected readonly labels: TabLabelService = inject(TabLabelService);
  protected readonly draggedSet: Signal<TabSet | null> = computed(() => {
    const id = this.drag.draggedSet();
    return Object.isNull(id) ? null : this.layout.shownTabSets().find(id);
  });
  protected readonly sides: readonly DockSide[] = Object.values(DockSide);
  protected readonly overlay: Signal<DockingOverlay> = computed(() => new DockingOverlay(this.layout.geometry()));
  protected readonly preview: Signal<Bounds | null> = computed(() => this.drag.target()?.preview(this.layout.geometry()) ?? null);
  protected readonly plateFrame: Signal<GroupFrame | null> = computed(() => {
    const tab = this.drag.dragging();
    const id = this.drag.hoveredGroup();
    const frame = Object.isNull(id) ? null : this.layout.geometry().frameOf(id);
    if (Object.isNull(tab) || Object.isNull(frame) || !this.layout.layout().canSplit(tab, frame.group.id))
      return null;
    return frame;
  });

  protected readonly outerTarget: SideDropTarget = new SideDropTarget(DockSide.Bottom, BottomDockSpan.Full);

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.leave());
    afterRenderEffect({
      mixedReadWrite: () => {
        if (this.layer.areas().length > 0 && !Object.isNull(this.drag.dragging()))
          this.enter();
        else
          this.leave();
      }
    });
  }

  protected targetOf(side: DockSide): SideDropTarget {
    return new SideDropTarget(side, side === DockSide.Bottom ? BottomDockSpan.Between : null);
  }

  protected isChosen(target: SideDropTarget): boolean {
    return target.equals(this.drag.target());
  }

  protected plateChoice(frame: GroupFrame): DockingDirection | null {
    const target = this.drag.target();
    if (target instanceof SplitDropTarget)
      return Resources.edgeDirections[target.edge];
    return new GroupDropTarget(frame.group.id).equals(target) ? DockingDirection.Center : null;
  }

  private enter(): void {
    if (!Object.isNull(this.hold))
      return;
    const page = this.host.ownerDocument.documentElement;
    const { left, top, width, height } = this.host.getBoundingClientRect();
    const hold = this.layer.show(new DOMRectReadOnly(0, 0, page.clientWidth, page.clientHeight), false);
    if (Object.isNull(hold))
      return;
    this.hold = hold;
    this.host.before(this.home);
    Object.assign(this.host.style, { inset: Resources.formatCornerInset(top, left), width: Resources.formatPixels(width), height: Resources.formatPixels(height) });
    hold.root.append(this.host);
    this.drag.findGuidesIn(this.host);
  }

  private leave(): void {
    const hold = this.hold;
    if (Object.isNull(hold))
      return;
    this.hold = null;
    this.drag.findGuidesIn(null);
    for (const name of Resources.dragLayerProperties)
      this.host.style.removeProperty(name);
    this.home.replaceWith(this.host);
    hold.close();
  }
}
