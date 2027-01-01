/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, type PathLike } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

import "@noldova/context.core";

export class ArchivedCopyFixture implements Disposable {
  private readonly copyFile: typeof fs.copyFile = fs.copyFile;

  public constructor() {
    const { copyFile } = this;
    fs.copyFile = (from: PathLike, to: PathLike, mode?: number): Promise<void> => {
      const unpacked = String(from).replace("app.asar", "app.asar.unpacked");
      return copyFile(existsSync(unpacked) ? unpacked : from, to, mode);
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.copyFile = this.copyFile;
    syncBuiltinESMExports();
  }
}
