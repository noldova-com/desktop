/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
export class ListItems {
  public readonly shown: readonly string[];
  public readonly stored: readonly string[] | null;

  public constructor(shown: readonly string[], stored: readonly string[] | null) {
    this.shown = shown;
    this.stored = stored;
  }
}
