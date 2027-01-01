/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SaveFailure {
  public readonly title: string;
  public readonly text: string;
  public readonly isKept: boolean;
  public readonly isSaving: boolean;
  public readonly drafts: readonly string[];

  public constructor(title: string, text: string, isKept: boolean, isSaving: boolean = false, drafts: readonly string[] = []) {
    this.title = title;
    this.text = text;
    this.isKept = isKept;
    this.isSaving = isSaving;
    this.drafts = drafts;
  }
}
