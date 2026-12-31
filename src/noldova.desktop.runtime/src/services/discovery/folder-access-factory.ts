/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IFolderAccess } from "../../interfaces/i-folder-access.js";
import type { IPosixProcessAddon } from "../../interfaces/i-posix-process-addon.js";
import { Resources } from "../../resources.js";
import { SystemCommand } from "../commands/system-command.js";
import { NativeAddon } from "../native/native-addon.js";
import { MacFolderAccess } from "./mac-folder-access.js";
import { PosixFolderAccess } from "./posix-folder-access.js";

export class FolderAccessFactory {
  public static create(platform: string): IFolderAccess {
    return platform === Resources.macPlatform
      ? new MacFolderAccess(new SystemCommand(), new NativeAddon<IPosixProcessAddon>(NativeAddon.locate(Resources.posixAddonFile), [Resources.readVolumeFunction]))
      : new PosixFolderAccess();
  }
}
