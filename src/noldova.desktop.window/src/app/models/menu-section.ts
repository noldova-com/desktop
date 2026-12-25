/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { CommandRow } from "./command-row.js";
import type { SubmenuRow } from "./submenu-row.js";

export class MenuSection {
  public readonly group: string;
  public readonly rows: readonly (CommandRow | SubmenuRow)[];

  public constructor(group: string, rows: readonly (CommandRow | SubmenuRow)[]) {
    this.group = group;
    this.rows = [...rows];
  }

  public static join(sections: readonly MenuSection[], parts: ReadonlyMap<string, string>): readonly MenuSection[] {
    const partOf = (section: MenuSection): string => parts.get(section.group) ?? section.group;
    const joined: MenuSection[] = [];
    for (const section of sections) {
      const previous = joined.at(-1);
      if (Object.isUndefined(previous) || partOf(section) !== partOf(previous))
        joined.push(section);
      else
        joined.splice(-1, 1, new MenuSection(previous.group, [...previous.rows, ...section.rows]));
    }
    return joined;
  }
}
