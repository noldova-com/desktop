/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { FolderCreation } from "@noldova/desktop.runtime";

export class TemporaryFolderFixture {
  public static async createAsync(prefix: string, create: typeof mkdir = mkdir): Promise<string> {
    const folder = path.join(tmpdir(), `${prefix}${randomBytes(6).toString("hex")}`);
    await FolderCreation.createAsync(folder, undefined, create);
    return folder;
  }
}
