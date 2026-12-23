/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewDownloadPlace {
  public readonly chosen: string | null;

  public constructor(chosen: string | null) {
    this.chosen = chosen;
  }
}
