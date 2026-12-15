/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WebViewPrivacyControls {
  public static readonly none: WebViewPrivacyControls = new WebViewPrivacyControls(false, false, null, null);

  public readonly blocksCookies: boolean;
  public readonly sendsSignal: boolean;
  public readonly script: string | null;
  public readonly workerScript: string | null;

  public constructor(blocksCookies: boolean, sendsSignal: boolean, script: string | null, workerScript: string | null) {
    this.blocksCookies = blocksCookies;
    this.sendsSignal = sendsSignal;
    this.script = script;
    this.workerScript = workerScript;
  }

  public get reachesWorkers(): boolean {
    return !Object.isNull(this.script);
  }

  public get isActive(): boolean {
    return this.blocksCookies || this.sendsSignal || this.reachesWorkers;
  }

  public equals(other: WebViewPrivacyControls | null): boolean {
    return this.blocksCookies === other?.blocksCookies && this.sendsSignal === other.sendsSignal && this.script === other.script;
  }
}
