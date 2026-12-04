/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomInt } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import "@noldova/context.core";

import { Resources } from "../../resources.ts";
import { FileErrors } from "./file-errors.ts";

export class FolderCreation {
  public static async createAsync(folder: string, mode: number = Resources.folderMode, create: typeof mkdir = mkdir): Promise<string | undefined> {
    try {
      return await create(folder, { recursive: true, mode });
    }
    catch (error) {
      if (!FileErrors.isDenied(error) || !await FolderCreation.isFolderAsync(folder))
        throw error;
      return undefined;
    }
  }

  public static async createTemporaryAsync(prefix: string, parent: string = tmpdir(), create: typeof mkdir = mkdir): Promise<string> {
    const folder = path.join(parent, `${prefix}${FolderCreation.drawName()}`);
    try {
      await create(folder, { mode: Resources.privateFolderMode });
    }
    catch (error) {
      if (!FileErrors.isDenied(error) || !await FolderCreation.isFolderAsync(folder))
        throw error;
    }
    return folder;
  }

  private static drawName(): string {
    return Array.from({ length: Resources.temporaryNameLength }, () => Resources.temporaryNameCharacters.charAt(randomInt(Resources.temporaryNameCharacters.length))).join(String.empty);
  }

  private static async isFolderAsync(folder: string): Promise<boolean> {
    try {
      return (await stat(folder)).isDirectory();
    }
    catch {
      return false;
    }
  }
}
