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
  public from: DOMRectReadOnly | null;

  public constructor(root: HTMLElement, place: DOMRectReadOnly, takesFocus: boolean, from: DOMRectReadOnly | null, changed: () => void, closed: (hold: WindowLayerHold) => void) {
    this.root = root;
    this.place = place;
    this.takesFocus = takesFocus;
    this.from = from;
    this.changed = changed;
    this.closed = closed;
  }

  public move(place: DOMRectReadOnly, from: DOMRectReadOnly | null = null): void {
    this.place = place;
    this.from = from;
    this.changed();
  }

  public boxWith(shadow: number): DOMRectReadOnly {
    const { left, top, right, bottom } = this.place;
    const from = this.from ?? this.place;
    const [first, above, last, below] = [Math.floor(left), Math.floor(top), Math.ceil(right), Math.ceil(bottom)];
    const x = from.right <= left ? Math.min(first, Math.max(first - shadow, Math.ceil(from.right))) : first - shadow;
    const y = from.bottom <= top ? Math.min(above, Math.max(above - shadow, Math.ceil(from.bottom))) : above - shadow;
    const end = from.left >= right ? Math.max(last, Math.min(last + shadow, Math.floor(from.left))) : last + shadow;
    const foot = from.top >= bottom ? Math.max(below, Math.min(below + shadow, Math.floor(from.top))) : below + shadow;
    return new DOMRectReadOnly(x, y, end - x, foot - y);
  }

  public close(): void {
    this.closed(this);
  }
}
