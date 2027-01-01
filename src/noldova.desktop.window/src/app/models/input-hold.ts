/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class InputHold {
  public readonly isHeld: boolean;
  public readonly moduleIds: readonly string[];
  public readonly isLeaving: boolean;

  public constructor(isHeld: boolean, moduleIds: readonly string[], isLeaving: boolean = false) {
    this.isHeld = isHeld;
    this.moduleIds = moduleIds;
    this.isLeaving = isLeaving;
  }
}
