/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { realpath } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class FolderBounds {
  public static async holdAsync(folders: readonly string[], file: string): Promise<boolean> {
    const found = await Promise.all(folders.map(t => realpath(t).catch((error: unknown) => {
      if (!SystemErrorCode.isAny(error, Resources.missingPathCodes))
        throw error;
      return null;
    })));
    return found.some(t => !Object.isNull(t) && FolderBounds.isInside(t, file));
  }

  private static isInside(folder: string, file: string): boolean {
    const relative = path.relative(folder, file);
    return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== Resources.parentFolder;
  }
}
