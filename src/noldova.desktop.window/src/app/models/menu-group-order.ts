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
    const names = new Set(groups.map(t => t.name));
    const free = groups.filter(t => Object.isNull(t.anchor));
    const lost = groups.filter(t => !Object.isNull(t.anchor) && !names.has(t.anchor));
    return [...free, ...lost].flatMap(t => MenuGroupOrder.blockOf(t, groups));
  }

  private static blockOf(group: MenuGroup, groups: readonly MenuGroup[]): readonly MenuGroup[] {
    const before = groups.filter(t => t.before === group.name);
    const after = groups.filter(t => t.after === group.name);
    return [...before.flatMap(t => MenuGroupOrder.blockOf(t, groups)), group, ...after.flatMap(t => MenuGroupOrder.blockOf(t, groups))];
  }
}
