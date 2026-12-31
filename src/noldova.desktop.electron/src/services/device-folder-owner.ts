/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { userInfo } from "node:os";

import { Resources } from "../resources.js";

export class DeviceFolderOwner {
  public static async readAsync(folder: string): Promise<string> {
    const { ino, birthtimeNs } = await stat(folder, { bigint: true });
    const { uid, username } = userInfo();
    return createHash(Resources.deviceFolderOwnerHash).update(JSON.stringify([uid, username, String(ino), String(birthtimeNs)])).digest(Resources.hexEncoding);
  }
}
