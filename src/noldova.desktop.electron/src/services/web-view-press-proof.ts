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
  public readonly takeLinkAsync: () => Promise<boolean | null>;
  private readonly readRecent: () => boolean;
  private readonly readLast: () => boolean;

  public constructor(press: WebViewLinkPress, needsLink: boolean, takeLinkAsync: () => Promise<boolean | null>, readRecent: () => boolean, readLast: () => boolean) {
    this.press = press;
    this.needsLink = needsLink;
    this.takeLinkAsync = takeLinkAsync;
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
