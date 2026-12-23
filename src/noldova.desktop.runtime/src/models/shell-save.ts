/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ShellChange } from "./shell-change.js";

export class ShellSave {
  public readonly changes: readonly ShellChange[];
  public readonly isLasting: boolean;
  public readonly answer: PromiseWithResolvers<string | null> = Promise.withResolvers<string | null>();

  public constructor(changes: readonly ShellChange[], isLasting: boolean) {
    this.changes = changes;
    this.isLasting = isLasting;
  }
}
