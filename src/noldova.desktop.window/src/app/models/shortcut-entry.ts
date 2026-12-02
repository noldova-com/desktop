/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { KeyChord } from "@noldova/desktop.protocol";

export class ShortcutEntry {
  public readonly key: KeyChord;
  public readonly command: string;

  public constructor(key: KeyChord, command: string) {
    this.key = key;
    this.command = command;
  }
}
