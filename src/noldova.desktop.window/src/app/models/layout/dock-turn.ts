/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class DockTurn {
  public readonly isHiding: boolean;
  public readonly cover: number;

  public constructor(isHiding: boolean, cover: number = 1) {
    this.isHiding = isHiding;
    this.cover = Math.min(1, Math.max(0, cover));
  }
}
