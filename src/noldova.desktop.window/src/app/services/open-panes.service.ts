/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { OverlayOutsideClickDispatcher, type OverlayRef } from "@angular/cdk/overlay";
import { Injectable, type Signal, type WritableSignal, signal } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class OpenPanesService extends OverlayOutsideClickDispatcher {
  private readonly panes: Set<OverlayRef> = new Set<OverlayRef>();
  private readonly pressed: Set<(page: Element) => void> = new Set<(page: Element) => void>();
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

  public onPagePress(listener: (page: Element) => void): () => void {
    this.pressed.add(listener);
    return () => this.pressed.delete(listener);
  }

  public noteOutsidePress(page: Element): void {
    for (const listener of [...this.pressed])
      listener(page);
    const press = new MouseEvent(Resources.contextMenuEvent);
    for (const overlay of [...this.panes].reverse())
      overlay._outsidePointerEvents.next(press);
  }

  private static closesAtPress(overlay: OverlayRef): boolean {
    const { hasBackdrop, panelClass } = overlay.getConfig();
    return hasBackdrop !== true && !Resources.standingPaneClasses.some(t => [panelClass].flat().includes(t));
  }
}
