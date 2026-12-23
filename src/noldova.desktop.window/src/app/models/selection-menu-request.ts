/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SelectionMenuRequest {
  public readonly length: number;
  public readonly url: string | null;

  public constructor(length: number, url: string | null) {
    this.length = length;
    this.url = url;
  }
}
