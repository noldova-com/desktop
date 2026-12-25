/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

export class LiveFolderFixture {
  private static readonly GONE: string = "ENOENT";
  private static readonly REFUSED: string = "EPERM";

  private readonly listAsync: (folder: string) => Promise<readonly Dirent[]>;

  public constructor(listAsync: (folder: string) => Promise<readonly Dirent[]> = t => readdir(t, { withFileTypes: true })) {
    this.listAsync = listAsync;
  }

  public async filesAsync(folder: string): Promise<readonly string[]> {
    const entries = await this.entriesAsync(folder);
    const under = await Promise.all(entries.filter(t => t.isDirectory()).map(t => this.filesAsync(path.join(folder, t.name))));
    return [...entries.filter(t => t.isFile()).map(t => path.join(folder, t.name)), ...under.flat()];
  }

  private async entriesAsync(folder: string): Promise<readonly Dirent[]> {
    try {
      return await this.listAsync(folder);
    }
    catch (error) {
      if (await this.isGoneAsync(folder, error))
        return [];
      throw error;
    }
  }

  private async isGoneAsync(entry: string, error: unknown): Promise<boolean> {
    const code = error instanceof Error && "code" in error ? error.code : null;
    const folder = path.dirname(entry);
    if (code !== LiveFolderFixture.REFUSED || folder === entry)
      return code === LiveFolderFixture.GONE;
    try {
      return (await this.listAsync(folder)).every(t => t.name !== path.basename(entry));
    }
    catch (refusal) {
      return this.isGoneAsync(folder, refusal);
    }
  }
}
