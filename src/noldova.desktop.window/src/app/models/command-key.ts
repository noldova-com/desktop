/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ICommandKey } from "../interfaces/i-command-key.js";

export class CommandKey implements ICommandKey {
  public readonly label: string;
  public readonly ariaKeyShortcuts: string;

  public constructor(label: string, ariaKeyShortcuts: string) {
    this.label = label;
    this.ariaKeyShortcuts = ariaKeyShortcuts;
  }
}
