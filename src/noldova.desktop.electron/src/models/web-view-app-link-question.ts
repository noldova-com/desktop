/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewApp } from "./web-view-app.js";

export class WebViewAppLinkQuestion {
  public readonly id: string;
  public readonly origin: string;
  public readonly scheme: string;
  public readonly app: WebViewApp;
  public readonly address: string;

  public constructor(id: string, origin: string, scheme: string, app: WebViewApp, address: string) {
    this.id = id;
    this.origin = origin;
    this.scheme = scheme;
    this.app = app;
    this.address = address;
  }
}
