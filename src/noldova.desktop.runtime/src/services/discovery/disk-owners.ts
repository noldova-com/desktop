/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { statfs } from "node:fs/promises";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class DiskOwners {
  private readonly platform: string;
  private readonly readKindAsync: (folder: string) => Promise<number>;

  public constructor(platform: string = process.platform, readKindAsync: (folder: string) => Promise<number> = t => statfs(t).then(u => u.type)) {
    this.platform = platform;
    this.readKindAsync = readKindAsync;
  }

  public async canChangeAsync(folder: string): Promise<boolean> {
    if (this.platform !== Resources.linuxPlatform)
      return true;
    try {
      return !Resources.mountedOwnerDiskKinds.includes(await this.readKindAsync(folder));
    }
    catch {
      return true;
    }
  }
}
