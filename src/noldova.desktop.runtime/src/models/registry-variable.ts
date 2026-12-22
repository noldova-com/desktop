/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class RegistryVariable {
  public readonly name: string;
  public readonly value: string;
  public readonly isExpandable: boolean;

  public constructor(name: string, value: string, isExpandable: boolean) {
    this.name = name;
    this.value = value;
    this.isExpandable = isExpandable;
  }
}
