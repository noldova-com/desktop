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

  public constructor(isHeld: boolean, moduleIds: readonly string[]) {
    this.isHeld = isHeld;
    this.moduleIds = moduleIds;
  }
}
