/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PathLike } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

import "@noldova/context.core";

export class AlteredCopyFixture implements Disposable {
  private readonly copyFile: typeof fs.copyFile = fs.copyFile;

  public constructor() {
    const { copyFile } = this;
    fs.copyFile = async (from: PathLike, to: PathLike, mode?: number): Promise<void> => {
      await copyFile(from, to, mode);
      await fs.appendFile(to, "altered");
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.copyFile = this.copyFile;
    syncBuiltinESMExports();
  }
}
