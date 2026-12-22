/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class RegistryValueFixture {
  public readonly name: string;
  public readonly kind: string;
  public readonly text: string;

  public constructor(name: string, kind: string, text: string) {
    this.name = name;
    this.kind = kind;
    this.text = text;
  }
}
