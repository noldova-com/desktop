/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { KeptText } from "@noldova/desktop.protocol";

export class UnsavedText {
  public readonly id: number;
  public readonly moduleId: string;
  public readonly read: (() => KeptText) | null;
  public readonly keys: Set<string> = new Set();
  public isKept: boolean = false;
  public hasFailed: boolean = false;
  private edits: number = 0;
  private lastRead: string = String.empty;

  public constructor(id: number, moduleId: string, read: (() => KeptText) | null) {
    this.id = id;
    this.moduleId = moduleId;
    this.read = read;
  }

  public get draft(): string {
    return `${this.id} ${this.edits}`;
  }

  public note(text: KeptText): void {
    const read = JSON.stringify(text.toJson());
    if (read !== this.lastRead)
      this.edits++;
    this.lastRead = read;
  }
}
