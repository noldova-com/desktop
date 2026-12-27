/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewScrollAnchor } from "./web-view-scroll-anchor.js";

export class ScrollPosition {
  public readonly x: number;
  public readonly y: number;
  public readonly anchor: WebViewScrollAnchor | null;

  public constructor(x: number, y: number, anchor: WebViewScrollAnchor | null = null) {
    this.x = x;
    this.y = y;
    this.anchor = anchor;
  }

  public get isTop(): boolean {
    return this.x === 0 && this.y === 0;
  }

  public equals(other: ScrollPosition): boolean {
    return this.x === other.x && this.y === other.y;
  }
}
