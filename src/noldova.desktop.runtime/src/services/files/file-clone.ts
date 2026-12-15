/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmodSync, statSync } from "node:fs";

import "@noldova/context.core";

import { AddonIncompleteException } from "../../exceptions/addon-incomplete.exception.js";
import type { IPosixProcessAddon } from "../../interfaces/i-posix-process-addon.js";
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

  public clone(file: string, target: string): boolean {
    if (Object.isNull(this.addon))
      return false;
    const addon = this.addon.load();
    if (Object.isUndefined(addon.cloneFile))
      throw new AddonIncompleteException(this.addon.name);
    const mode = statSync(file).mode & Resources.accessModeBits;
    chmodSync(file, Resources.privateFileMode);
    try {
      return this.addon.expect(addon.cloneFile(file, target), Object.isBoolean);
    }
    finally {
      chmodSync(file, mode);
    }
  }
}
