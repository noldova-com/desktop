/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewLinkPress {
  public readonly at: number;
  public readonly number: number;

  public constructor(at: number, number: number) {
    this.at = at;
    this.number = number;
  }
}
