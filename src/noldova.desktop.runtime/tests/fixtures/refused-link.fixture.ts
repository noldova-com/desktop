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

import "@noldova/context.core";

export class RefusedLinkFixture implements Disposable {
  private readonly link: typeof fs.link = fs.link;
  private readonly copyFile: typeof fs.copyFile = fs.copyFile;

  public constructor(copyCode: string | null) {
    fs.link = (from: PathLike, to: PathLike): Promise<void> => RefusedLinkFixture.refuseAsync("EPERM", `link '${String(from)}' -> '${String(to)}'`);
    if (!Object.isNull(copyCode))
      fs.copyFile = (from: PathLike, to: PathLike): Promise<void> => RefusedLinkFixture.refuseAsync(copyCode, `copyfile '${String(from)}' -> '${String(to)}'`);
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.link = this.link;
    fs.copyFile = this.copyFile;
    syncBuiltinESMExports();
  }

  private static refuseAsync(code: string, call: string): Promise<never> {
    return Promise.reject(Object.assign(new Error(`${code}: refused, ${call}`), { code }));
  }
}
