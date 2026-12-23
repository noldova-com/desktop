/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, realpath, stat } from "node:fs/promises";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class ProfileFile {
  public static async stampAsync(file: string): Promise<readonly string[] | null> {
    try {
      const stats = await stat(file, { bigint: true });
      return [stats.dev, stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].map(String);
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.unreadablePathCodes))
        throw error;
      return null;
    }
  }

  public static async findTargetAsync(file: string): Promise<string | null> {
    try {
      return (await lstat(file)).isSymbolicLink() ? await realpath(file) : null;
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.unreadablePathCodes))
        throw error;
      return null;
    }
  }
}
