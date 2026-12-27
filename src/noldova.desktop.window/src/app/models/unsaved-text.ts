/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { KeptText } from "@noldova/desktop.protocol";

export class UnsavedText {
  public readonly moduleId: string;
  public readonly read: (() => KeptText) | null;
  public readonly keys: Set<string> = new Set();
  public isKept: boolean = false;
  public hasFailed: boolean = false;

  public constructor(moduleId: string, read: (() => KeptText) | null) {
    this.moduleId = moduleId;
    this.read = read;
  }
}
