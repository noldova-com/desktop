/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ThemeMode } from "@noldova/ui.components.angular";

export class ColorScheme {
  public static readonly all: readonly ColorScheme[] = [new ColorScheme("light", ThemeMode.Light), new ColorScheme("dark", ThemeMode.Dark)];

  public readonly name: string;
  public readonly mode: ThemeMode;

  public constructor(name: string, mode: ThemeMode) {
    this.name = name;
    this.mode = mode;
  }
}
