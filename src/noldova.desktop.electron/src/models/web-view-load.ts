/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewInjection } from "@noldova/desktop.protocol";

export class WebViewLoad {
  public readonly request: number;
  public readonly origin: string;
  public readonly injection: Promise<WebViewInjection | null>;

  public constructor(request: number, origin: string, injection: Promise<WebViewInjection | null>) {
    this.request = request;
    this.origin = origin;
    this.injection = injection;
  }
}
