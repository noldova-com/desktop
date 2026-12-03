/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

import "@noldova/context.core";

export class BrieflyHeldFileFixture implements Disposable {
  private readonly rm: typeof fs.rm = fs.rm;

  public readonly removals: number[] = [];

  public constructor(file: string, heldFor: number, code: string = "EPERM") {
    const { rm } = this;
    fs.rm = (target, options) => {
      if (String(target) !== file)
        return rm(target, options);
      const retries = options?.maxRetries ?? 0;
      const retriedFor = (options?.retryDelay ?? 100) * retries * (retries + 1) / 2;
      this.removals.push(retriedFor);
      return retriedFor < heldFor
        ? Promise.reject(Object.assign(new Error(`${code}: operation not permitted, unlink '${file}'`), { code }))
        : rm(target, options);
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.rm = this.rm;
    syncBuiltinESMExports();
  }
}
