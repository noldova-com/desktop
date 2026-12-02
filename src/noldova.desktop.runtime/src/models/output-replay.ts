/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class OutputReplay {
  public readonly text: string;
  public readonly isTruncated: boolean;

  public constructor(text: string, isTruncated: boolean) {
    this.text = text;
    this.isTruncated = isTruncated;
  }
}
