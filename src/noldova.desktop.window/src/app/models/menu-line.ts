/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { CommandRow } from "./command-row.js";
import type { NoteRow } from "./note-row.js";
import type { SubmenuRow } from "./submenu-row.js";

export class MenuLine {
  public readonly key: string;
  public readonly entry: CommandRow | SubmenuRow | NoteRow;
  public readonly isApart: boolean;

  public constructor(key: string, entry: CommandRow | SubmenuRow | NoteRow, isApart: boolean = false) {
    this.key = key;
    this.entry = entry;
    this.isApart = isApart;
  }
}
