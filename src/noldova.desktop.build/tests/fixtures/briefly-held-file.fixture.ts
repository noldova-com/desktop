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

  public constructor(file: string, heldFor: number) {
    const { rm } = this;
    fs.rm = (target, options) => {
      if (String(target) !== file)
        return rm(target, options);
      const retriedFor = (options?.maxRetries ?? 0) * (options?.retryDelay ?? 100);
      this.removals.push(retriedFor);
      return retriedFor < heldFor
        ? Promise.reject(Object.assign(new Error(`EPERM: operation not permitted, unlink '${file}'`), { code: "EPERM" }))
        : rm(target, options);
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.rm = this.rm;
    syncBuiltinESMExports();
  }
}
