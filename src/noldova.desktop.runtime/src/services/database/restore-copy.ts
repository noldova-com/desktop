/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { lstat } from "node:fs/promises";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";

export class RestoreCopy {
  public static async readAsync(file: string): Promise<string | null> {
    const status = await FilePresence.unlessMissingAsync(lstat(file, { bigint: true }));
    return Object.isNull(status) || !status.isFile() ? null : RestoreCopy.describe(status);
  }

  private static describe(status: BigIntStats): string {
    return [status.ino, status.size, status.mtimeNs].join(Resources.recordSeparator);
  }
}
