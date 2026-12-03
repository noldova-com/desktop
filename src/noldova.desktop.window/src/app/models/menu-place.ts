/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { QualifiedName } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";
import type { ToolbarPlacement } from "./toolbar-placement.js";

export class MenuPlace {
  public readonly name: string;
  public readonly title: string;
  public readonly accessKey: string | null;
  public readonly isMenuBar: boolean;
  public readonly icon: string | null;
  public readonly toolbar: ToolbarPlacement | null;

  public constructor(name: string, title: string, isMenuBar: boolean, icon: string | null = null, toolbar: ToolbarPlacement | null = null) {
    ArgumentException.throwIfNullOrWhitespace(title, Resources.titleParameter);
    if (!Object.isNull(icon))
      ArgumentException.throwIfNullOrWhitespace(icon, Resources.iconParameter);

    this.name = QualifiedName.parse(name, Resources.nameParameter).text;
    const [shown, accessKey] = MenuPlace.readMarker(title);
    this.title = shown;
    this.accessKey = accessKey;
    this.isMenuBar = isMenuBar;
    this.icon = icon;
    this.toolbar = toolbar;
  }

  private static readMarker(title: string): readonly [string, string | null] {
    const characters = [...title];
    let shown = String.empty;
    let accessKey: string | null = null;
    for (let index = 0; index < characters.length; index++) {
      const character = characters[index] ?? String.empty;
      const next = characters[index + 1] ?? String.empty;
      if (character === Resources.accessKeyMarker && (next === Resources.accessKeyMarker || Resources.accessKeyCharacter.test(next))) {
        index++;
        accessKey ??= next === Resources.accessKeyMarker ? null : next.toLocaleLowerCase();
        shown += next;
      }
      else
        shown += character;
    }
    return [shown, accessKey];
  }
}
