/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import type { StatsFs } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

export class FolderSpaceFixture implements Disposable {
  private readonly restore: () => void;

  public constructor(measureFree: () => number) {
    const measuring = mock.method(fs, "statfsSync", (): StatsFs => {
      const free = measureFree();
      return { type: 0, bsize: 1, frsize: 1, blocks: free, bfree: free, bavail: free, files: 10, ffree: 5 };
    });
    syncBuiltinESMExports();
    this.restore = () => measuring.mock.restore();
  }

  public [Symbol.dispose](): void {
    this.restore();
    syncBuiltinESMExports();
  }
}
