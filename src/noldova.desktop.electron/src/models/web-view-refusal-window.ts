/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewRefusalWindow {
  public readonly request: string;
  public readonly origin: string;
  public readonly actions: number;
  public readonly end: AbortController = new AbortController();
  public isHeld: boolean = false;

  public constructor(request: string, origin: string, actions: number) {
    this.request = request;
    this.origin = origin;
    this.actions = actions;
  }
}
