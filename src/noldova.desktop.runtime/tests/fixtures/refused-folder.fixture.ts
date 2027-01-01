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
import path from "node:path";

import "@noldova/context.core";

export class RefusedFolderFixture implements Disposable {
  private readonly mkdir: typeof fs.mkdir = fs.mkdir;

  public constructor(name: string) {
    const { mkdir } = this;
    Reflect.set(fs, "mkdir", async (target: PathLike, options?: object): Promise<unknown> => {
      if (path.basename(String(target)) === name)
        throw Object.assign(new Error("The folder can't be made."), { code: "EACCES" });
      return await mkdir(target, options);
    });
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.mkdir = this.mkdir;
    syncBuiltinESMExports();
  }
}
