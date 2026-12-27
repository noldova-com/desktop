/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Mode, PathLike } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

export class CopyHandleFixture implements Disposable {
  private readonly open: typeof fs.open = fs.open;

  public opened: number = 0;
  public synced: number = 0;
  public closed: number = 0;

  public constructor(suffix: string, syncAsync: () => Promise<void>, afterClose: () => Promise<void> = () => Promise.resolve()) {
    const open = this.open;
    fs.open = async (file: PathLike, flags?: string | number, mode?: Mode): Promise<fs.FileHandle> => {
      const handle = await open(file, flags, mode);
      if (flags !== "r+" || !String(file).endsWith(suffix) || ++this.opened > 1)
        return handle;
      const close = handle.close.bind(handle);
      mock.method(handle, "sync", () => {
        this.synced += 1;
        return syncAsync();
      });
      mock.method(handle, "close", async () => {
        await close();
        this.closed += 1;
        await afterClose();
      });
      return handle;
    };
    syncBuiltinESMExports();
  }

  public [Symbol.dispose](): void {
    fs.open = this.open;
    syncBuiltinESMExports();
  }
}
