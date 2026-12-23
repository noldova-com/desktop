/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewCutAddress, WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

export class WaitingRequest {
  public readonly request: WebViewRequest;
  public readonly answer: (verdict: Promise<WebViewVerdict | WebViewCutAddress>) => void;

  public constructor(request: WebViewRequest, answer: (verdict: Promise<WebViewVerdict | WebViewCutAddress>) => void) {
    this.request = request;
    this.answer = answer;
  }
}
