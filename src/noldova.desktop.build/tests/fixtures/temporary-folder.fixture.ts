/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm } from "node:fs/promises";

import { FolderCreation } from "../../src/services/files/folder-creation.js";

export class TemporaryFolderFixture implements AsyncDisposable {
  public readonly path: string;

  private constructor(folder: string) {
    this.path = folder;
  }

  public static async createAsync(prefix: string): Promise<TemporaryFolderFixture> {
    return new TemporaryFolderFixture(await FolderCreation.createTemporaryAsync(prefix));
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.path, { recursive: true, force: true });
  }
}
