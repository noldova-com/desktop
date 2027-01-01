/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SavedTexts {
  public readonly texts: readonly (string | null)[];
  public readonly mark: string | null;

  public constructor(texts: readonly (string | null)[], mark: string | null) {
    this.texts = texts;
    this.mark = mark;
  }
}
