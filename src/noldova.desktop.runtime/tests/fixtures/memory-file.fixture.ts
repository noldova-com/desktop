/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class MemoryFileFixture {
  public readonly id: number;
  public readonly owner: string;
  public text: string;
  public version: number = 1;

  public constructor(id: number, owner: string, text: string) {
    this.id = id;
    this.owner = owner;
    this.text = text;
  }

  public get print(): string {
    return `${this.id} ${this.text.length} ${this.version}`;
  }

  public get origin(): string {
    return `${this.id} 7`;
  }
}
