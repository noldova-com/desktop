/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { OverlayOutsideClickDispatcher, type OverlayRef } from "@angular/cdk/overlay";
import { Injectable, type Signal, type WritableSignal, signal } from "@angular/core";
import { Subject } from "rxjs";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class OpenPanesService extends OverlayOutsideClickDispatcher {
  private readonly panes: Set<OverlayRef> = new Set<OverlayRef>();
  private readonly open: WritableSignal<boolean> = signal(false);

  public readonly isOpen: Signal<boolean> = this.open.asReadonly();

  public override add(overlay: OverlayRef): void {
    super.add(overlay);
    if (!OpenPanesService.closesAtPress(overlay))
      return;
    this.panes.add(overlay);
    this.open.set(true);
  }

  public override remove(overlay: OverlayRef): void {
    super.remove(overlay);
    this.panes.delete(overlay);
    this.open.set(this.panes.size > 0);
  }

  public noteOutsidePress(): void {
    const press = new MouseEvent(Resources.contextMenuEvent);
    for (const overlay of [...this.panes].reverse()) {
      const presses = overlay.outsidePointerEvents();
      if (presses instanceof Subject)
        presses.next(press);
    }
  }

  private static closesAtPress(overlay: OverlayRef): boolean {
    const { hasBackdrop, panelClass } = overlay.getConfig();
    return hasBackdrop !== true && ![panelClass ?? []].flat().some(t => Resources.standingPaneClasses.includes(t));
  }
}
