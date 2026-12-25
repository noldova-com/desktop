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

import "@noldova/context.core";

export class DescriptorFolderPatchFixture implements Disposable {
  public static readonly OPENED: number = 42;

  private readonly restoreReads: () => void;
  private readonly openSync: typeof fs.openSync = fs.openSync;
  private readonly fstatSync: typeof fs.fstatSync = fs.fstatSync;
  private readonly closeSync: typeof fs.closeSync = fs.closeSync;

  public readonly opened: string[] = [];
  public readonly closed: number[] = [];
  public openFailure: string | null = null;
  public statFailure: string | null = null;
  public linkFailure: string | null = null;
  public openedFifo: boolean = true;
  public openedInode: bigint = 81234n;

  public constructor(folder: string, links: ReadonlyMap<string, string | null>, names: readonly string[] = [...links.keys()]) {
    const listing = mock.method(fs, "readdirSync", (target: fs.PathLike): string[] => {
      if (String(target) !== folder)
        throw Object.assign(new Error(`ENOENT: no such file or directory, scandir '${String(target)}'`), { code: "ENOENT" });
      return [...names];
    });
    const linking = mock.method(fs, "readlinkSync", (target: fs.PathLike): string => {
      if (!Object.isNull(this.linkFailure))
        throw Object.assign(new Error(`${this.linkFailure}: cannot read link '${String(target)}'`), { code: this.linkFailure });
      const link = links.get(String(target).slice(folder.length + 1));
      if (Object.isNullOrUndefined(link))
        throw Object.assign(new Error(`EINVAL: invalid argument, readlink '${String(target)}'`), { code: "EINVAL" });
      return link;
    });
    this.restoreReads = () => {
      listing.mock.restore();
      linking.mock.restore();
    };
    fs.openSync = (target: fs.PathLike, flags?: fs.OpenMode): number => {
      this.opened.push(`${String(target)} ${String(flags)}`);
      if (!Object.isNull(this.openFailure))
        throw Object.assign(new Error(`${this.openFailure}: cannot open '${String(target)}'`), { code: this.openFailure });
      return DescriptorFolderPatchFixture.OPENED;
    };
    Object.assign(fs, { fstatSync: (descriptor: number, options?: fs.StatOptions): Pick<fs.Stats | fs.BigIntStats, "isFIFO" | "ino"> => {
      if (!Object.isNull(this.statFailure))
        throw Object.assign(new Error(`${this.statFailure}: cannot stat descriptor ${descriptor}`), { code: this.statFailure });
      return { isFIFO: () => this.openedFifo, ino: options?.bigint === true ? this.openedInode : Number(this.openedInode) };
    } });
    fs.closeSync = (descriptor: number): void => {
      this.closed.push(descriptor);
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    this.restoreReads();
    fs.openSync = this.openSync;
    fs.fstatSync = this.fstatSync;
    fs.closeSync = this.closeSync;
    syncBuiltinESMExports();
  }
}
