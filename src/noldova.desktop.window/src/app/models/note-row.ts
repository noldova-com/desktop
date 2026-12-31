/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../resources.js";

export class NoteRow {
  public readonly isNote: true = true;
  public readonly text: string;

  public constructor(text: string) {
    this.text = text;
  }

  public get identity(): string {
    return Resources.noteIdentity;
  }
}
