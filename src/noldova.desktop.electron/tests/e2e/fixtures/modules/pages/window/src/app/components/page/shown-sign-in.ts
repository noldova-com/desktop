/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type WebViewEvent } from "@noldova/desktop.protocol";

export class ShownSignIn {
  public readonly view: string;
  public readonly id: string;
  public readonly host: string;
  public readonly asked: string;

  public constructor(view: string, event: WebViewEvent) {
    const { id, host, isProxy, isSecure, isRetry } = event.details;
    this.view = view;
    this.id = String(id);
    this.host = String(host);
    this.asked = [isProxy === true ? "proxy" : "site", isSecure === true ? "secure" : "open", isRetry === true ? "again" : "first"].join(" ");
  }
}
