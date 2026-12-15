/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewPrivacyControls {
  public static readonly none: WebViewPrivacyControls = new WebViewPrivacyControls(false, false);

  public readonly blocksCookies: boolean;
  public readonly sendsSignal: boolean;

  public constructor(blocksCookies: boolean, sendsSignal: boolean) {
    this.blocksCookies = blocksCookies;
    this.sendsSignal = sendsSignal;
  }

  public get isActive(): boolean {
    return this.blocksCookies || this.sendsSignal;
  }

  public equals(other: WebViewPrivacyControls | null): boolean {
    return this.blocksCookies === other?.blocksCookies && this.sendsSignal === other.sendsSignal;
  }
}
