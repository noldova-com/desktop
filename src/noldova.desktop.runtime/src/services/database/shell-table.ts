/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class ShellTable<TRows extends object> {
  private readonly read: () => TRows;
  private rows: TRows | null = null;

  public constructor(name: string, read: () => TRows, diagnostics: Writable) {
    this.read = read;
    try {
      this.rows = read();
    }
    catch (error) {
      diagnostics.write(Resources.formatShellTableNotRead(name, String(error)));
    }
  }

  public get value(): TRows {
    this.rows ??= this.read();
    return this.rows;
  }
}
