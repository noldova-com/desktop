/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import type { PathLike, StatOptions, StatsFs } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

import "@noldova/context.core";

export class DriveSpaceFixture implements Disposable {
  private static readonly TEMPORARY_VARIABLES: readonly string[] = ["SQLITE_TMPDIR", "TMPDIR", "TMP"];
  private static readonly OTHER_DRIVE: number = -1;

  private readonly restores: readonly (() => void)[];

  public constructor(temporaryFolder: string, measureFree: (folder: string) => number, otherDriveFolder: string | null = null) {
    const stat = fs.promises.stat;
    const measuring = mock.method(fs.promises, "statfs", (target: PathLike): Promise<StatsFs> => Promise.try(() => {
      const free = measureFree(String(target));
      return { type: 0, bsize: 1, frsize: 1, blocks: free, bfree: free, bavail: free, files: 10, ffree: 5 };
    }));
    const locating = mock.method(fs.promises, "stat", async (target: PathLike, options?: StatOptions): Promise<unknown> => {
      const status = await stat(target, options);
      if (String(target) !== otherDriveFolder || Object.isUndefined(status))
        return status;
      return Object.assign(status, { dev: DriveSpaceFixture.OTHER_DRIVE });
    });
    syncBuiltinESMExports();
    const variables = DriveSpaceFixture.TEMPORARY_VARIABLES.map(t => DriveSpaceFixture.setVariable(t, temporaryFolder));
    this.restores = [() => measuring.mock.restore(), () => locating.mock.restore(), ...variables];
  }

  public [Symbol.dispose](): void {
    for (const restore of this.restores)
      restore();
    syncBuiltinESMExports();
  }

  private static setVariable(name: string, value: string): () => void {
    const before = process.env[name];
    process.env[name] = value;
    return () => {
      if (Object.isUndefined(before))
        delete process.env[name];
      else
        process.env[name] = before;
    };
  }
}
