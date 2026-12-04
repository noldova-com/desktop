/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

import { Resources } from "../../resources.ts";
import { FolderCreation } from "../files/folder-creation.ts";

export class TemporaryFolder {
  public static locateRoot(platform: string): string {
    return platform === Resources.windowsPlatform ? tmpdir() : Resources.shortTemporaryRoot;
  }

  public async createAsync(platform: string, prefix: string): Promise<string> {
    return realpath(await FolderCreation.createTemporaryAsync(prefix, TemporaryFolder.locateRoot(platform)));
  }

  public async removeAsync(folder: string): Promise<void> {
    await rm(folder, { recursive: true, force: true });
  }
}
