/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class PersonPress {
  public readonly owner: string | null;
  public readonly until: number;

  public constructor(owner: string | null, until: number) {
    this.owner = owner;
    this.until = until;
  }
}
