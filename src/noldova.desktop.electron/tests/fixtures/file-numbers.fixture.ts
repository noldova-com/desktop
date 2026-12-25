/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

export class FileNumbersFixture implements Disposable {
  public static readonly FIRST: bigint = 0x0123_0000_0000_1000n;
  public static readonly NEIGHBOR: bigint = 0x0123_0000_0000_1001n;

  private static readonly CREATED: bigint = 1_766_000_000_000n;
  private readonly restore: () => void;

  public named: bigint = FileNumbersFixture.FIRST;
  public opened: bigint = FileNumbersFixture.FIRST;

  public constructor(file: string) {
    const { lstat, open } = fs.promises;
    const statSync = fs.statSync;
    const reading = mock.method(fs, "statSync", (target: fs.PathLike, options?: fs.StatSyncOptions) => {
      const status = statSync(target, options);
      return String(target) === file ? FileNumbersFixture.number(status, this.named) : status;
    });
    const naming = mock.method(fs.promises, "lstat", async (target: fs.PathLike, options?: fs.StatOptions) => {
      const status = await lstat(target, options);
      return String(target) === file ? FileNumbersFixture.number(status, this.named) : status;
    });
    const opening = mock.method(fs.promises, "open", async (...values: Parameters<typeof fs.promises.open>): Promise<FileHandle> => {
      const handle = await open(...values);
      const stat = handle.stat.bind(handle);
      if (String(values[0]) === file)
        mock.method(handle, "stat", async (options?: fs.StatOptions) => FileNumbersFixture.number(await stat(options), this.opened));
      return handle;
    });
    this.restore = () => {
      reading.mock.restore();
      naming.mock.restore();
      opening.mock.restore();
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    this.restore();
    syncBuiltinESMExports();
  }

  private static number(status: fs.Stats | fs.BigIntStats | undefined, inode: bigint): fs.Stats | fs.BigIntStats | undefined {
    if (status instanceof fs.Stats)
      return Object.assign(status, { ino: Number(inode), birthtimeMs: Number(FileNumbersFixture.CREATED) });
    return Object.isUndefined(status) ? status : Object.assign(status, { ino: inode, birthtimeNs: FileNumbersFixture.CREATED * 1_000_000n });
  }
}
