/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { CommandRow } from "./command-row.js";
import { MenuLine } from "./menu-line.js";
import type { NoteRow } from "./note-row.js";
import type { SubmenuRow } from "./submenu-row.js";

export class MenuSection {
  public readonly group: string;
  public readonly entries: readonly (CommandRow | SubmenuRow | NoteRow)[];
  public readonly rows: readonly (CommandRow | SubmenuRow)[];
  public readonly lines: readonly MenuLine[];

  public constructor(group: string, entries: readonly (CommandRow | SubmenuRow | NoteRow)[]) {
    this.group = group;
    this.entries = [...entries];
    this.rows = entries.filter(t => !t.isNote);
    const identities = entries.map(t => t.identity);
    this.lines = entries.map((t, index) => new MenuLine(`${identities.slice(0, index).filter(u => u === t.identity).length} ${t.identity}`, t));
  }

  public static join(sections: readonly MenuSection[], parts: ReadonlyMap<string, string>): readonly MenuSection[] {
    const partOf = (section: MenuSection): string => parts.get(section.group) ?? section.group;
    const joined: MenuSection[] = [];
    for (const section of sections) {
      const previous = joined.at(-1);
      if (Object.isUndefined(previous) || partOf(section) !== partOf(previous))
        joined.push(section);
      else
        joined.splice(-1, 1, new MenuSection(previous.group, [...previous.entries, ...section.entries]));
    }
    return joined;
  }
}
