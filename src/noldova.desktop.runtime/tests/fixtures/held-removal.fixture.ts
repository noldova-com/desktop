/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PathLike, RmOptions } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";

import "@noldova/context.core";

export class HeldRemovalFixture implements Disposable {
  private readonly rm: typeof fs.rm = fs.rm;
  private readonly started: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly gate: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public constructor() {
    const rm = this.rm;
    fs.rm = async (target: PathLike, options?: RmOptions): Promise<void> => {
      this.started.resolve();
      await this.gate.promise;
      await rm(target, options);
    };
    syncBuiltinESMExports();
  }

  public get reached(): Promise<void> {
    return this.started.promise;
  }

  public open(): void {
    this.gate.resolve();
  }

  public [Symbol.dispose](): void {
    this.gate.resolve();
    fs.rm = this.rm;
    syncBuiltinESMExports();
  }
}
