/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type WebViewEvent } from "@noldova/desktop.protocol";

export class ShownAppQuestion {
  public readonly view: string;
  public readonly id: string;
  public readonly origin: string;
  public readonly app: string;

  public constructor(view: string, event: WebViewEvent) {
    const { id, origin, app } = event.details;
    this.view = view;
    this.id = String(id);
    this.origin = String(origin);
    this.app = String(app);
  }
}
