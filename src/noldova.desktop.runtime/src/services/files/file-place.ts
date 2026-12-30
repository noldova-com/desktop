/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";

import { Resources } from "../../resources.js";

export class FilePlace {
  public static async readAsync(file: string): Promise<string> {
    const { dev, ino } = await stat(file, { bigint: true });
    return [dev, ino].join(Resources.senderSeparator);
  }
}
