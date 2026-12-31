/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewApp {
  public readonly name: string;
  public readonly handler: string | null;

  public constructor(name: string, handler: string | null) {
    this.name = name;
    this.handler = handler;
  }

  public isSame(other: WebViewApp): boolean {
    return this.name === other.name && this.handler === other.handler;
  }
}
