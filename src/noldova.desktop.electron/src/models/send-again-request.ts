/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewBoxKind } from "../enums/web-view-box-kind.js";
import type { IWebViewBoxRequest } from "../interfaces/i-web-view-box-request.js";

export class SendAgainRequest implements IWebViewBoxRequest {
  public readonly kind: WebViewBoxKind = WebViewBoxKind.SendAgain;
  public readonly text: string = String.empty;
  public readonly preset: string = String.empty;
  public readonly origin: string | null;
  public readonly isMainFrame: boolean = true;

  public constructor(origin: string | null) {
    this.origin = origin;
  }
}
