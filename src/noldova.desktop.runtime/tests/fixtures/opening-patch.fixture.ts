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

export class OpeningPatchFixture implements Disposable {
  private readonly open: typeof fs.open = fs.open;

  public constructor(file: string, beforeAsync: () => Promise<void>, isOnce: boolean = true) {
    const { open } = this;
    let isDone = false;
    fs.open = async (target: PathLike, ...rest) => {
      if (String(target) === file && !isDone) {
        isDone = isOnce;
        await beforeAsync();
      }
      return open(target, ...rest);
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.open = this.open;
    syncBuiltinESMExports();
  }
}
