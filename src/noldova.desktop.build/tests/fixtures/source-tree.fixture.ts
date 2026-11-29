/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { FolderCreation } from "../../src/services/files/folder-creation.js";
import { FolderFixture } from "./folder.fixture.js";

export class SourceTreeFixture implements AsyncDisposable {
  public readonly path: string;

  private constructor(folder: string) {
    this.path = folder;
  }

  public static async createAsync(files: Readonly<Record<string, string>> = {}): Promise<SourceTreeFixture> {
    const tree = new SourceTreeFixture(await FolderCreation.createTemporaryAsync("desktop-build-tree-"));
    await tree.writeAsync(files);
    return tree;
  }

  public async writeAsync(files: Readonly<Record<string, string>>): Promise<void> {
    for (const [name, text] of Object.entries(files)) {
      const file = path.join(this.path, ...name.split("/"));
      await FolderFixture.ensureAsync(path.dirname(file));
      await writeFile(file, text);
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.path, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
  }
}
