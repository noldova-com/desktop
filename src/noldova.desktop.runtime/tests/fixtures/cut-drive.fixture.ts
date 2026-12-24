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

import { DatabaseIo } from "../../src/services/database/database-io.js";
import { DatabaseSnapshot } from "../../src/services/database/database-snapshot.js";
import { FileFlush } from "../../src/services/files/file-flush.js";
import { FolderSpaceFixture } from "./folder-space.fixture.js";

export class CutDriveFixture implements Disposable {
  private readonly restores: readonly (() => void)[];
  private readonly space: FolderSpaceFixture = new FolderSpaceFixture(() => 1e15);
  private first: number = 0;
  private last: number = 0;
  private steps: number = 0;

  public hasFailed: boolean = false;

  public constructor() {
    const { link, rename, rm, writeFile } = fs.promises;
    const change = <T>(actionAsync: () => Promise<T>): Promise<T> => {
      if (++this.steps < this.first || this.steps > this.last)
        return actionAsync();
      this.hasFailed = true;
      return Promise.reject(new Error("The drive stopped."));
    };
    const openAsync = DatabaseSnapshot.openAsync.bind(DatabaseSnapshot);
    let source = "";
    const patches = [
      mock.method(DatabaseSnapshot, "openAsync", (file: string, wait: number, report: () => void) => {
        source = file;
        return openAsync(file, wait, report);
      }),
      mock.method(DatabaseIo, "runAsync", (file: string) => fs.promises.copyFile(source, file)),
      mock.method(FileFlush, "flushAsync", () => change(() => Promise.resolve())),
      mock.method(FileFlush, "flushFolderAsync", () => change(() => Promise.resolve()))
    ];
    Object.assign(fs.promises, {
      link: (...values: Parameters<typeof link>) => change(() => link(...values)),
      rename: (...values: Parameters<typeof rename>) => change(() => rename(...values)),
      rm: (...values: Parameters<typeof rm>) => fs.existsSync(values[0]) ? change(() => rm(...values)) : Promise.resolve(),
      writeFile: (...values: Parameters<typeof writeFile>) => change(() => writeFile(...values))
    });
    syncBuiltinESMExports();
    this.restores = [...patches.map(t => () => t.mock.restore()), () => Object.assign(fs.promises, { link, rename, rm, writeFile })];
  }

  public failAt(step: number, isForGood: boolean): void {
    this.steps = 0;
    this.hasFailed = false;
    this.first = step;
    this.last = isForGood ? Number.MAX_SAFE_INTEGER : step;
  }

  public repair(): void {
    this.first = 0;
    this.last = 0;
  }

  public [Symbol.dispose](): void {
    this.space[Symbol.dispose]();
    for (const restore of this.restores)
      restore();
    syncBuiltinESMExports();
  }
}
