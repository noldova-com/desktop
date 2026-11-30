/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class TextEntry {
  public readonly text: string;
  public readonly message: string | null;

  public constructor(text: string, message: string | null) {
    this.text = text;
    this.message = message;
  }
}
