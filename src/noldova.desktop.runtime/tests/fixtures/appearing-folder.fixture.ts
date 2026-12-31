/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PathLike } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";

import "@noldova/context.core";

export class AppearingFolderFixture implements Disposable {
  private readonly name: string;
  private readonly mkdir: typeof fs.mkdir = fs.mkdir;
  private readonly link: typeof fs.link = fs.link;

  public hasAppeared: boolean = false;

  public constructor(name: string, isLinked: boolean = false) {
    this.name = name;
    const { mkdir, link } = this;
    if (isLinked) {
      fs.link = async (from: PathLike, to: PathLike): Promise<void> => {
        await this.appearAsync(to);
        await link(from, to);
      };
      syncBuiltinESMExports();
      return;
    }
    Reflect.set(fs, "mkdir", async (target: PathLike, options?: object): Promise<unknown> => {
      await this.appearAsync(target);
      return await mkdir(target, options);
    });
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.mkdir = this.mkdir;
    fs.link = this.link;
    syncBuiltinESMExports();
  }

  private async appearAsync(target: PathLike): Promise<void> {
    if (this.hasAppeared || path.basename(String(target)) !== this.name)
      return;
    this.hasAppeared = true;
    await this.mkdir(target);
  }
}
