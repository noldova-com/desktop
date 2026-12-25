/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import type { PathLike, StatsFs } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { mock } from "node:test";

export class FullDiskFixture implements Disposable {
  private readonly restores: readonly (() => void)[];

  public readonly refused: string[] = [];

  public constructor(folder: string, freeBytes: number, code: string = "ENOSPC") {
    const { mkdir, writeFile } = fs.promises;
    const refuse = (target: unknown): void => {
      if (!String(target).startsWith(folder + path.sep))
        return;
      this.refused.push(path.basename(String(target)));
      throw FullDiskFixture.create(code);
    };
    const writing = mock.method(fs.promises, "writeFile", (...values: Parameters<typeof writeFile>): Promise<void> => Promise.try(() => {
      refuse(values[0]);
      return writeFile(...values);
    }));
    const making = mock.method(fs.promises, "mkdir", (target: PathLike, options?: fs.MakeDirectoryOptions): Promise<string | undefined> => Promise.try(() => {
      if (!fs.existsSync(target))
        refuse(target);
      return mkdir(target, options);
    }));
    const measuring = mock.method(fs.promises, "statfs", (): Promise<StatsFs> =>
      Promise.resolve({ type: 0, bsize: 1, frsize: 1, blocks: freeBytes, bfree: freeBytes, bavail: freeBytes, files: 10, ffree: 5 }));
    syncBuiltinESMExports();
    this.restores = [() => writing.mock.restore(), () => making.mock.restore(), () => measuring.mock.restore()];
  }

  public static create(code: string): Error {
    return Object.assign(new Error(`${code}: the write was refused`), { code });
  }

  public [Symbol.dispose](): void {
    for (const restore of this.restores)
      restore();
    syncBuiltinESMExports();
  }
}
