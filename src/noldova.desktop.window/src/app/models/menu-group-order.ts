/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { MenuGroup } from "./menu-group.js";

export class MenuGroupOrder {
  public static of(groups: readonly MenuGroup[]): readonly MenuGroup[] {
    const ordered = groups.filter(t => Object.isNull(t.anchor));
    const waiting = groups.filter(t => !Object.isNull(t.anchor));
    for (;;) {
      const index = waiting.findIndex(t => ordered.some(u => u.name === t.anchor));
      if (index < 0)
        return [...ordered, ...waiting];
      for (const group of waiting.splice(index, 1))
        ordered.splice(MenuGroupOrder.indexFor(group, ordered), 0, group);
    }
  }

  private static indexFor(group: MenuGroup, ordered: readonly MenuGroup[]): number {
    const anchor = ordered.findIndex(t => t.name === group.anchor);
    if (Object.isNull(group.after))
      return anchor;
    const passed = new Set([group.after]);
    let index = anchor + 1;
    for (const next of ordered.slice(index)) {
      if (Object.isNull(next.after) || !passed.has(next.after))
        break;
      passed.add(next.name);
      index += 1;
    }
    return index;
  }
}
