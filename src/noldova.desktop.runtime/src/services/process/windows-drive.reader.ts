/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWindowsDriveAddon } from "../../interfaces/i-windows-drive-addon.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";

export class WindowsDriveReader {
  private readonly platform: string;
  private readonly addon: NativeAddon<IWindowsDriveAddon>;

  public constructor(platform: string, file: string) {
    this.platform = platform;
    this.addon = new NativeAddon<IWindowsDriveAddon>(file, Resources.windowsDriveFunctions);
  }

  public static create(): WindowsDriveReader {
    return new WindowsDriveReader(process.platform, NativeAddon.locate(Resources.windowsAddonFile));
  }

  public readTarget(drive: string): string | null {
    return this.platform === Resources.windowsPlatform && Resources.windowsDrivePattern.test(drive)
      ? this.addon.expect(this.addon.load().readDriveTarget(drive), (t): t is string | null => Object.isString(t) || Object.isNull(t))
      : null;
  }
}
