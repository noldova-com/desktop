/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

export class FolderReadsFixture implements Disposable {
  private readonly restore: () => void;
  private held: PromiseWithResolvers<void> | null = null;

  public count: number = 0;
  public unreadable: string | null = null;
  public gone: string | null = null;
  public inode: bigint | null = null;
  public onFirstRead: () => void = () => undefined;

  public constructor(folder: string) {
    const readdirSync = fs.readdirSync;
    const readdir = fs.promises.readdir;
    const statSync = fs.statSync;
    const stat = fs.promises.stat;
    const first = mock.method(fs, "readdirSync", (...values: Parameters<typeof fs.readdirSync>) => {
      if (String(values[0]) === folder)
        this.onFirstRead();
      return readdirSync(...values);
    });
    const later = mock.method(fs.promises, "readdir", async (...values: Parameters<typeof fs.promises.readdir>) => {
      if (String(values[0]) === folder) {
        this.count++;
        await this.held?.promise;
      }
      return await readdir(...values);
    });
    const firstEntry = mock.method(fs, "statSync", (target: fs.PathLike, options: fs.StatSyncOptions & { throwIfNoEntry: false }) => {
      this.refuse(target);
      return String(target) === this.gone ? undefined : this.number(statSync(target, options));
    });
    const laterEntry = mock.method(fs.promises, "stat", async (...values: Parameters<typeof fs.promises.stat>) => {
      this.refuse(values[0]);
      if (String(values[0]) === this.gone)
        throw Object.assign(new Error(`ENOENT: no such file or directory, stat '${this.gone}'`), { code: "ENOENT" });
      return this.number(await stat(...values));
    });
    this.restore = () => {
      firstEntry.mock.restore();
      laterEntry.mock.restore();
      first.mock.restore();
      later.mock.restore();
    };
    syncBuiltinESMExports();
  }

  public hold(): void {
    this.held = Promise.withResolvers<void>();
  }

  public release(): void {
    this.held?.resolve();
    this.held = null;
  }

  public [Symbol.dispose](): void {
    this.release();
    this.restore();
    syncBuiltinESMExports();
  }

  private number<T extends fs.Stats | fs.BigIntStats | undefined>(status: T): T {
    if (!Object.isNull(this.inode) && !Object.isUndefined(status))
      Object.assign(status, { ino: status instanceof fs.Stats ? Number(this.inode) : this.inode });
    return status;
  }

  private refuse(target: fs.PathLike): void {
    if (String(target) === this.unreadable)
      throw Object.assign(new Error(`EPERM: operation not permitted, stat '${String(target)}'`), { code: "EPERM" });
  }
}
