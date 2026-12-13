/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { MenuItem } from "./menu-item.ts";

export class MenuGroup {
  public readonly name: string;
  public readonly place: string;
  public readonly isExclusive: boolean;
  public readonly items: readonly MenuItem[];
  public readonly isDynamic: boolean;
  public readonly after: string | null;
  public readonly before: string | null;

  public constructor(name: string, place: string, isExclusive: boolean, items: readonly MenuItem[], isDynamic: boolean = false, after: string | null = null,
    before: string | null = null) {
    this.name = name;
    this.place = place;
    this.isExclusive = isExclusive;
    this.items = [...items];
    this.isDynamic = isDynamic;
    this.after = after;
    this.before = before;
  }

  public get anchor(): string | null {
    return this.after ?? this.before;
  }

  public toJson(): Readonly<Record<string, unknown>> {
    const anchors = { ...Object.isNull(this.after) ? {} : { after: this.after }, ...Object.isNull(this.before) ? {} : { before: this.before } };
    return this.isDynamic
      ? { name: this.name, place: this.place, exclusive: this.isExclusive, dynamic: true, ...anchors }
      : { name: this.name, place: this.place, exclusive: this.isExclusive, items: this.items.map(t => t.toJson()), ...anchors };
  }
}
