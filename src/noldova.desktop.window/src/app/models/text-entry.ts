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
  public readonly acceptedNumber: number | undefined;

  public constructor(text: string, message: string | null, acceptedNumber?: number) {
    this.text = text;
    this.message = message;
    this.acceptedNumber = acceptedNumber;
  }
}
