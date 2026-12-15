/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { constants } from "node:fs";
import { copyFile } from "node:fs/promises";

import "@noldova/context.core";

import { AddonIncompleteException } from "../../exceptions/addon-incomplete.exception.js";
import type { IPosixProcessAddon } from "../../interfaces/i-posix-process-addon.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";

export class FileClone {
  private readonly addon: NativeAddon<IPosixProcessAddon> | null;

  public constructor(addon: NativeAddon<IPosixProcessAddon> | null) {
    this.addon = addon;
  }

  public static create(platform: string = process.platform): FileClone {
    return new FileClone(platform === Resources.macPlatform
      ? new NativeAddon<IPosixProcessAddon>(NativeAddon.locate(Resources.posixAddonFile), [Resources.cloneFileFunction])
      : null);
  }

  public async cloneAsync(file: string, target: string): Promise<boolean> {
    if (!Object.isNull(this.addon))
      return FileClone.cloneNatively(this.addon, file, target);
    try {
      await copyFile(file, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE_FORCE);
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.cloneUnsupportedCodes))
        throw error;
      return false;
    }
    return true;
  }

  private static cloneNatively(native: NativeAddon<IPosixProcessAddon>, file: string, target: string): boolean {
    const addon = native.load();
    if (Object.isUndefined(addon.cloneFile))
      throw new AddonIncompleteException(native.name);
    return native.expect(addon.cloneFile(file, target), Object.isBoolean);
  }
}
