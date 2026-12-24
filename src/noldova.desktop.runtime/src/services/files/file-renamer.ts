/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rename } from "node:fs/promises";

import { HeldFileRetry } from "./held-file-retry.js";

export class FileRenamer {
  private readonly renameFileAsync: (from: string, to: string) => Promise<void>;

  public constructor(renameFileAsync: (from: string, to: string) => Promise<void> = rename) {
    this.renameFileAsync = renameFileAsync;
  }

  public renameAsync(from: string, to: string): Promise<void> {
    return HeldFileRetry.runAsync(() => this.renameFileAsync(from, to));
  }
}
