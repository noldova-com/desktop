/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import type { PathLike, StatOptions } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

import "@noldova/context.core";

export class FileSizeFixture implements Disposable {
  private readonly restore: () => void;

  public constructor(file: string, size: number) {
    const stat = fs.promises.stat;
    const names = [file, fs.realpathSync(file)];
    const measuring = mock.method(fs.promises, "stat", async (target: PathLike, options?: StatOptions): Promise<unknown> => {
      const status = await stat(target, options);
      return !names.includes(String(target)) || Object.isUndefined(status) ? status : Object.assign(status, { size });
    });
    syncBuiltinESMExports();
    this.restore = () => measuring.mock.restore();
  }

  public [Symbol.dispose](): void {
    this.restore();
    syncBuiltinESMExports();
  }
}
