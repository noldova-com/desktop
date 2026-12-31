/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

export class FailingReadsFixture implements Disposable {
  private readonly readFile: typeof fs.readFile = fs.readFile;
  private readonly readdir: typeof fs.readdir = fs.readdir;
  private readonly target: string;
  private readonly failing: readonly number[];
  private readsValue: number = 0;
  private failuresValue: number = 0;

  public constructor(target: string, failing: readonly number[]) {
    this.target = target;
    this.failing = failing;
    const { readFile, readdir } = this;
    Object.assign(fs, {
      readFile: (...values: Parameters<typeof fs.readFile>) => this.refuses(String(values[0])) ? this.refuseAsync() : readFile(...values),
      readdir: (...values: Parameters<typeof fs.readdir>) => this.refuses(String(values[0])) ? this.refuseAsync() : readdir(...values)
    });
    syncBuiltinESMExports();
  }

  public get failures(): number {
    return this.failuresValue;
  }

  public [Symbol.dispose](): void {
    fs.readFile = this.readFile;
    fs.readdir = this.readdir;
    syncBuiltinESMExports();
  }

  private refuses(file: string): boolean {
    if (file !== this.target)
      return false;
    this.readsValue++;
    return this.failing.includes(this.readsValue);
  }

  private refuseAsync(): Promise<never> {
    this.failuresValue++;
    return Promise.reject(Object.assign(new Error(`EIO: i/o error, read '${this.target}'`), { code: "EIO" }));
  }
}
