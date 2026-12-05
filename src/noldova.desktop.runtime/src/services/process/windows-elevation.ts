/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWindowsElevationAddon } from "../../interfaces/i-windows-elevation-addon.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";

export class WindowsElevation {
  private readonly addon: NativeAddon<IWindowsElevationAddon>;

  public constructor(file: string) {
    this.addon = new NativeAddon<IWindowsElevationAddon>(file, [Resources.isElevatedFunction]);
  }

  public static create(platform: string = process.platform): WindowsElevation | null {
    return platform === Resources.windowsPlatform ? new WindowsElevation(NativeAddon.locate(Resources.windowsAddonFile)) : null;
  }

  public isElevated(): boolean {
    return this.addon.expect(this.addon.load().isElevated(), Object.isBoolean);
  }
}
