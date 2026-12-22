/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, realpath } from "node:fs/promises";
import path from "node:path";

import { ExceptionOptions } from "@noldova/context.exceptions";
import { Failure, FailureCode, TrashCommand } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IModuleTrash } from "../../interfaces/i-module-trash.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { FolderBounds } from "../files/folder-bounds.js";

export class ModuleTrash implements IModuleTrash {
  private readonly center: IModuleTrash;
  private readonly folders: readonly string[];
  private readonly platform: string;

  public constructor(center: IModuleTrash, folders: readonly string[], platform: string = process.platform) {
    this.center = center;
    this.folders = folders;
    this.platform = platform;
  }

  public async moveAsync(folder: string, name: string): Promise<void> {
    if (!TrashCommand.isItemName(name, this.platform))
      throw ModuleTrash.fail(FailureCode.InvalidParams, Resources.trashNameRefused);
    if (!path.isAbsolute(folder) || folder.includes(Resources.nullCharacter))
      throw ModuleTrash.fail(FailureCode.InvalidParams, Resources.trashFolderOutside);
    const named = path.resolve(folder);
    const stats = await ModuleTrash.readAsync(() => lstat(named));
    if (!stats.isDirectory())
      throw ModuleTrash.fail(FailureCode.InvalidParams, Resources.trashFolderNotFolder);
    const real = await ModuleTrash.readAsync(() => realpath(named));
    if (!await FolderBounds.holdAsync(this.folders, real))
      throw ModuleTrash.fail(FailureCode.InvalidParams, Resources.trashFolderOutside);
    await this.center.moveAsync(real, name);
  }

  private static async readAsync<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.missingPathCodes))
        throw error;
      throw ModuleTrash.fail(FailureCode.NotFound, Resources.trashItemMissing, new ExceptionOptions(error));
    }
  }

  private static fail(code: FailureCode, message: string, options?: ExceptionOptions): MethodFailureException {
    return new MethodFailureException(new Failure(code, message), options);
  }
}
