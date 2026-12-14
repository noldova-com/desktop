/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { QualifiedName } from "@noldova/desktop.protocol";

import type { MenuItem } from "./menu-item.js";
import { Resources } from "../../resources.js";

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
    if (items.length === 0 && !isDynamic)
      throw new ArgumentException(Resources.emptyMenuGroup, Resources.itemsParameter);
    if (items.length > 0 && isDynamic)
      throw new ArgumentException(Resources.itemsInDynamicGroup, Resources.itemsParameter);

    this.name = QualifiedName.parse(name, Resources.nameParameter).text;
    this.place = QualifiedName.parse(place, Resources.placeParameter).text;
    this.isExclusive = isExclusive;
    this.items = [...items];
    this.isDynamic = isDynamic;
    this.after = after;
    this.before = before;
  }

  public get anchor(): string | null {
    return this.after ?? this.before;
  }

  public static dynamic(name: string, place: string, isExclusive: boolean, after: string | null = null, before: string | null = null): MenuGroup {
    return new MenuGroup(name, place, isExclusive, [], true, after, before);
  }
}
