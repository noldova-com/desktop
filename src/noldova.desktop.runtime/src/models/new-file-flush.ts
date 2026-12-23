/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DatabaseFlush } from "../services/database/database-flush.js";

export class NewFileFlush {
  public readonly file: string;
  public readonly isNew: boolean;
  public readonly background: DatabaseFlush;
  public isFileFlushed: boolean = false;

  public constructor(file: string, isNew: boolean, background: DatabaseFlush) {
    this.file = file;
    this.isNew = isNew;
    this.background = background;
  }
}
