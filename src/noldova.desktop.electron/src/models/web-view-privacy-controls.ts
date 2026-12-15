/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WebViewPrivacyControls {
  public static readonly none: WebViewPrivacyControls = new WebViewPrivacyControls(false, null, null, null);

  public readonly blocksCookies: boolean;
  public readonly signal: string | null;
  public readonly script: string | null;
  public readonly workerScript: string | null;

  public constructor(blocksCookies: boolean, signal: string | null, script: string | null, workerScript: string | null) {
    this.blocksCookies = blocksCookies;
    this.signal = signal;
    this.script = script;
    this.workerScript = workerScript;
  }

  public get sendsSignal(): boolean {
    return !Object.isNull(this.signal);
  }

  public get reachesWorkers(): boolean {
    return !Object.isNull(this.script);
  }

  public get isActive(): boolean {
    return this.blocksCookies || this.sendsSignal || this.reachesWorkers;
  }

  public equals(other: WebViewPrivacyControls | null): boolean {
    return this.blocksCookies === other?.blocksCookies && this.signal === other.signal && this.script === other.script;
  }
}
