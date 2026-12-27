/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class ListRow {
  public readonly key: number;
  public readonly text: string;

  public constructor(key: number, text: string) {
    this.key = key;
    this.text = text;
  }
}
