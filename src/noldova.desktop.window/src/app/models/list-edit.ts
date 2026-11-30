/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class ListEdit {
  public readonly index: number | null;
  public readonly text: string;
  public readonly message: string | null;

  public constructor(index: number | null, text: string, message: string | null = null) {
    this.index = index;
    this.text = text;
    this.message = message;
  }
}
