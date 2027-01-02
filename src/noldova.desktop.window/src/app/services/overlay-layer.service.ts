/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT, DestroyRef, Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";
import type { IOverlayLayer, IOverlayLayerHold } from "@noldova/ui.components.angular";

import { Resources } from "../../resources.js";
import { LayerPressService } from "./layer-press.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { WindowDocumentsService } from "./window-documents.service.js";
import { WindowLayer } from "./window-layer.js";

@Injectable({ providedIn: "root" })
export class OverlayLayerService implements IOverlayLayer {
  private readonly everywhere: readonly DOMRectReadOnly[] = [new DOMRectReadOnly(0, 0, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)];

  private readonly menus: WindowLayer;
  private readonly covered: WritableSignal<readonly DOMRectReadOnly[]> = signal<readonly DOMRectReadOnly[]>([]);

  public readonly areas: Signal<readonly DOMRectReadOnly[]> = this.covered.asReadonly();

  public constructor() {
    const bridge = inject(PreloadBridgeService);
    const documents = inject(WindowDocumentsService);
    const passes = inject(LayerPressService);
    this.menus = new WindowLayer(inject(DOCUMENT), bridge, Resources.menuLayer, t => documents.add(t), (button, point) => passes.note(button, point));
    const stop = bridge.onCoveredAreas(t => this.cover(t));
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.menus.close();
    });
  }

  public get hasKeyboard(): boolean {
    return this.menus.hasKeyboard;
  }

  public show(place: DOMRectReadOnly, takesFocus: boolean, from: DOMRectReadOnly | null = null): IOverlayLayerHold | null {
    return this.menus.show(place, takesFocus, from);
  }

  private cover(areas: readonly DOMRectReadOnly[]): void {
    if (areas.length > 0)
      this.menus.open();
    this.covered.set(areas.length > 0 ? this.everywhere : areas);
  }
}
