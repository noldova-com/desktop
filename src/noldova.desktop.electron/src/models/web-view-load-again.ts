/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewLoadAgain {
  public readonly load: number | null | undefined;

  public constructor(load: number | null | undefined) {
    this.load = load;
  }
}
