/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { constants } from "node:fs";
import type { PathLike } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

import "@noldova/context.core";

export class FileCloneFixture implements Disposable {
  private readonly restore: () => void;

  public readonly clones: string[] = [];

  public constructor(refusalCode: string | null = null) {
    const copyFile = fs.promises.copyFile;
    const copying = mock.method(fs.promises, "copyFile", (source: PathLike, target: PathLike, mode: number = 0): Promise<void> => {
      if ((mode & constants.COPYFILE_FICLONE_FORCE) === 0)
        return copyFile(source, target, mode);
      this.clones.push(`${String(source)} > ${String(target)}`);
      if (!Object.isNull(refusalCode))
        return Promise.reject(Object.assign(new Error(`${refusalCode}: the clone was refused, copyfile '${String(source)}' -> '${String(target)}'`), { code: refusalCode }));
      return copyFile(source, target, constants.COPYFILE_EXCL);
    });
    syncBuiltinESMExports();
    this.restore = () => copying.mock.restore();
  }

  public [Symbol.dispose](): void {
    this.restore();
    syncBuiltinESMExports();
  }
}
