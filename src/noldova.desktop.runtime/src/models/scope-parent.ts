/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ScopeParent {
  public readonly name: string;
  public readonly id: string;

  public constructor(name: string, id: string) {
    this.name = name;
    this.id = id;
  }
}
