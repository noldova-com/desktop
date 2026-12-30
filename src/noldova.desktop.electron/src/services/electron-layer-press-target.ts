/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Point, WebContents } from "electron";

import type { ILayerPressTarget } from "../interfaces/i-layer-press-target.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";

export class ElectronLayerPressTarget implements ILayerPressTarget {
  private readonly page: Pick<WebContents, "isDestroyed" | "focus" | "sendInputEvent">;
  private readonly origin: Point;

  public readonly isPage: boolean;

  public constructor(page: Pick<WebContents, "isDestroyed" | "focus" | "sendInputEvent">, origin: Point, isPage: boolean) {
    this.page = page;
    this.origin = origin;
    this.isPage = isPage;
  }

  public isSameAs(other: ILayerPressTarget): boolean {
    return other instanceof ElectronLayerPressTarget && other.page === this.page && other.origin.x === this.origin.x && other.origin.y === this.origin.y;
  }

  public focus(): void {
    if (!this.page.isDestroyed())
      this.page.focus();
  }

  public sendMouse(event: IWebViewMouseEvent): void {
    if (!this.page.isDestroyed())
      this.page.sendInputEvent({ ...event, x: event.x - this.origin.x, y: event.y - this.origin.y, modifiers: [...event.modifiers] });
  }
}
