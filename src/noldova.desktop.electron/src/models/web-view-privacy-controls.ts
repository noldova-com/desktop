/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewPrivacyControls {
  public static readonly none: WebViewPrivacyControls = new WebViewPrivacyControls(false, false, null);

  public readonly blocksCookies: boolean;
  public readonly sendsSignal: boolean;
  public readonly script: string | null;

  public constructor(blocksCookies: boolean, sendsSignal: boolean, script: string | null) {
    this.blocksCookies = blocksCookies;
    this.sendsSignal = sendsSignal;
    this.script = script;
  }

  public get reachesWorkers(): boolean {
    return this.script !== null;
  }

  public get isActive(): boolean {
    return this.blocksCookies || this.sendsSignal || this.reachesWorkers;
  }

  public equals(other: WebViewPrivacyControls | null): boolean {
    return this.blocksCookies === other?.blocksCookies && this.sendsSignal === other.sendsSignal && this.script === other.script;
  }
}
