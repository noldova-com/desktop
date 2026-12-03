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
    this.title = title.replace(Resources.accessKeyMarkerPattern, Resources.accessKeyMarkerReplacement);
    this.accessKey = MenuPlace.readAccessKey(title);
    this.isMenuBar = isMenuBar;
    this.icon = icon;
    this.toolbar = toolbar;
  }

  private static readAccessKey(title: string): string | null {
    const keys: string[] = [];
    for (const match of title.matchAll(Resources.accessKeyMarkerPattern))
      keys.push(...match.slice(1).filter(t => t !== Resources.accessKeyMarker).map(t => t.toLocaleLowerCase()));
    return keys[0] ?? null;
  }
}
