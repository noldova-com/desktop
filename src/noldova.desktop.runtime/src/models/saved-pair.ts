/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SavedPair {
  public readonly text: string | null;
  public readonly mark: string | null;

  public constructor(text: string | null, mark: string | null) {
    this.text = text;
    this.mark = mark;
  }
}
