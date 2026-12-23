/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";

export class ModuleFoldersFixture {
  public readonly data: string;
  public readonly work: string;

  private constructor(root: string) {
    this.data = path.join(root, "modules", "notes");
    this.work = path.join(root, "work", "notes");
  }

  public static async createAsync(root: string): Promise<ModuleFoldersFixture> {
    const folders = new ModuleFoldersFixture(root);
    await mkdir(folders.data, { recursive: true });
    await mkdir(folders.work, { recursive: true });
    return folders;
  }
}
