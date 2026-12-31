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

  public constructor(group: string, entries: readonly (CommandRow | SubmenuRow | NoteRow)[], lines: readonly MenuLine[] = MenuSection.keyed(group, entries)) {
    this.group = group;
    this.entries = [...entries];
    this.rows = entries.filter(t => !t.isNote);
    this.lines = [...lines];
  }

  public static join(sections: readonly MenuSection[], parts: ReadonlyMap<string, string>): readonly MenuSection[] {
    const partOf = (section: MenuSection): string => parts.get(section.group) ?? section.group;
    const joined: MenuSection[] = [];
    for (const section of sections) {
      const previous = joined.at(-1);
      if (Object.isUndefined(previous) || partOf(section) !== partOf(previous))
        joined.push(section);
      else
        joined.splice(-1, 1, new MenuSection(previous.group, [...previous.entries, ...section.entries], [...previous.lines, ...section.lines]));
    }
    return joined;
  }

  public static linesOf(sections: readonly MenuSection[]): readonly MenuLine[] {
    return sections.flatMap((section, position) => section.lines.map((t, index) => new MenuLine(t.key, t.entry, position > 0 && index === 0)));
  }

  public where(isShown: (entry: CommandRow | SubmenuRow | NoteRow) => boolean): MenuSection {
    const lines = this.lines.filter(t => isShown(t.entry));
    return new MenuSection(this.group, lines.map(t => t.entry), lines);
  }

  private static keyed(group: string, entries: readonly (CommandRow | SubmenuRow | NoteRow)[]): readonly MenuLine[] {
    const identities = entries.map(t => t.identity);
    return entries.map((t, index) => new MenuLine(`${group} ${identities.slice(0, index).filter(u => u === t.identity).length} ${t.identity}`, t));
  }
}
