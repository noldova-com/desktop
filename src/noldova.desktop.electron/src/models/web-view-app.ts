/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewApp {
  public readonly name: string;
  public readonly path: string;

  public constructor(name: string, path: string) {
    this.name = name;
    this.path = path;
  }

  public isSame(other: WebViewApp): boolean {
    return this.name === other.name && this.path === other.path;
  }
}
