/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IOverlayLayerHold } from "@noldova/ui.components.angular";

export class WindowLayerHold implements IOverlayLayerHold {
  private readonly changed: () => void;
  private readonly closed: (hold: WindowLayerHold) => void;

  public readonly root: HTMLElement;
  public readonly takesFocus: boolean;
  public place: DOMRectReadOnly;

  public constructor(root: HTMLElement, place: DOMRectReadOnly, takesFocus: boolean, changed: () => void, closed: (hold: WindowLayerHold) => void) {
    this.root = root;
    this.place = place;
    this.takesFocus = takesFocus;
    this.changed = changed;
    this.closed = closed;
  }

  public move(place: DOMRectReadOnly): void {
    this.place = place;
    this.changed();
  }

  public close(): void {
    this.closed(this);
  }
}
