/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewRequest } from "@noldova/desktop.protocol";

export class WaitingRequest {
  public readonly request: WebViewRequest;
  public readonly answer: (isAllowed: Promise<boolean>) => void;

  public constructor(request: WebViewRequest, answer: (isAllowed: Promise<boolean>) => void) {
    this.request = request;
    this.answer = answer;
  }
}
