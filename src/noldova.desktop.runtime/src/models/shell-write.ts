/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ShellChange } from "./shell-change.js";

export class ShellWrite {
  public readonly changes: readonly ShellChange[];
  public readonly synchronous: string;
  public readonly isRewriting: boolean;

  public constructor(changes: readonly ShellChange[], synchronous: string, isRewriting: boolean) {
    this.changes = changes;
    this.synchronous = synchronous;
    this.isRewriting = isRewriting;
  }
}
