/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class DockKey {
  public readonly key: string;
  public readonly side: string;

  public constructor(key: string, side: string) {
    this.key = key;
    this.side = side;
  }
}
