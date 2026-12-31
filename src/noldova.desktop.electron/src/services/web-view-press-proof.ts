/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewLinkPress } from "../models/web-view-link-press.js";

export class WebViewPressProof {
  public readonly press: WebViewLinkPress;
  public readonly needsLink: boolean;
  public readonly wasLinkPressedAsync: () => Promise<boolean>;
  private readonly readRecent: () => boolean;
  private readonly readLast: () => boolean;

  public constructor(press: WebViewLinkPress, needsLink: boolean, wasLinkPressedAsync: () => Promise<boolean>, readRecent: () => boolean, readLast: () => boolean) {
    this.press = press;
    this.needsLink = needsLink;
    this.wasLinkPressedAsync = wasLinkPressedAsync;
    this.readRecent = readRecent;
    this.readLast = readLast;
  }

  public get isRecent(): boolean {
    return this.readRecent();
  }

  public get isLast(): boolean {
    return this.readLast();
  }
}
