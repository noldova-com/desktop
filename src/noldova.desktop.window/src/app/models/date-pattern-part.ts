/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class DatePatternPart {
  public readonly text: string;
  public readonly isToken: boolean;

  public constructor(text: string, isToken: boolean) {
    this.text = text;
    this.isToken = isToken;
  }
}
