/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import type { PathLike, RmOptions } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

export class BusyRemovalFixture implements Disposable {
  private readonly restore: () => void;

  public constructor(file: string, times: number) {
    const { rm } = fs.promises;
    let left = times;
    const removing = mock.method(fs.promises, "rm", (target: PathLike, options?: RmOptions): Promise<void> =>
      target === file && left-- > 0
        ? Promise.reject(Object.assign(new Error(`EBUSY: resource busy or locked, rm '${file}'`), { code: "EBUSY" }))
        : rm(target, options));
    syncBuiltinESMExports();
    this.restore = () => removing.mock.restore();
  }

  public [Symbol.dispose](): void {
    this.restore();
    syncBuiltinESMExports();
  }
}
