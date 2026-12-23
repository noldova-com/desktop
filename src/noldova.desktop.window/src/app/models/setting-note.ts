/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SettingNoteAction } from "./setting-note-action.js";

export class SettingNote {
  public readonly text: string;
  public readonly action: SettingNoteAction | null;

  public constructor(text: string, action: SettingNoteAction | null) {
    this.text = text;
    this.action = action;
  }
}
