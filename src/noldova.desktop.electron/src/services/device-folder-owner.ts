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

import { SystemCommand, WindowsAccount } from "@noldova/desktop.runtime";

import { Resources } from "../resources.js";

export class DeviceFolderOwner {
  public static async readAsync(folder: string, platform: string = process.platform, account: Pick<WindowsAccount, "readIdentifierAsync"> = new WindowsAccount(new SystemCommand(), process.env)): Promise<string> {
    const { ino, birthtimeNs } = await stat(folder, { bigint: true });
    const { uid, username } = userInfo();
    const identity = platform === Resources.windowsPlatform ? await account.readIdentifierAsync() : [uid, username];
    return createHash(Resources.deviceFolderOwnerHash).update(JSON.stringify([identity, String(ino), String(birthtimeNs)])).digest(Resources.hexEncoding);
  }
}
