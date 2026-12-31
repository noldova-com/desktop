/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";

export class WebViewPendingLoad {
  public readonly run: (() => void) | null;
  private isForm: boolean;

  public constructor(run: (() => void) | null, isForm: boolean = false) {
    this.run = run;
    this.isForm = isForm;
  }

  public get sendsForm(): boolean {
    return this.isForm;
  }

  public noteRequest(method: string | undefined): void {
    this.isForm ||= method === Resources.postMethod;
  }
}
