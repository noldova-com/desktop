/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { WebViewPagePress } from "../models/web-view-page-press.js";

export class WebViewPressProof {
  private readonly press: Promise<WebViewPagePress | null>;
  private readonly isHeld: () => boolean;

  public constructor(press: Promise<WebViewPagePress | null>, isHeld: () => boolean) {
    this.press = press;
    this.isHeld = isHeld;
  }

  public get isCurrent(): boolean {
    return this.isHeld();
  }

  public async takeAsync(used: Set<string>): Promise<boolean> {
    const press = await this.press;
    if (Object.isNull(press) || !this.isHeld() || used.has(press.id))
      return false;
    used.add(press.id);
    return true;
  }
}
