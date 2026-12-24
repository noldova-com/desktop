/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ShellSaveKind } from "../enums/shell-save-kind.js";
import type { ShellChange } from "./shell-change.js";

export class ShellSave {
  public readonly changes: readonly ShellChange[];
  public readonly kind: ShellSaveKind;
  public readonly answer: PromiseWithResolvers<string | null> = Promise.withResolvers<string | null>();
  public isTriedAgain: boolean = false;

  public constructor(changes: readonly ShellChange[], kind: ShellSaveKind) {
    this.changes = changes;
    this.kind = kind;
  }

  public get isFlushed(): boolean {
    return this.kind === ShellSaveKind.Urgent || this.kind === ShellSaveKind.Kept;
  }
}
