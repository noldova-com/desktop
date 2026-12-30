/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { fileURLToPath } from "node:url";

import { NativeAddon } from "@noldova/desktop.runtime";

import type { INotificationStatusAddon } from "../interfaces/i-notification-status-addon.js";
import { Resources } from "../resources.js";

export class MacNotificationStatus {
  private readonly addon: NativeAddon<INotificationStatusAddon>;

  public constructor(file: string = MacNotificationStatus.locate(process.arch)) {
    this.addon = new NativeAddon<INotificationStatusAddon>(file, [Resources.readNotificationStatusFunction]);
  }

  public static locate(architecture: string): string {
    return fileURLToPath(new URL(Resources.formatNotificationStatusAddonUrl(Resources.macPlatform, architecture), import.meta.url));
  }

  public readAsync(): Promise<number> {
    return new Promise(resolve => {
      this.addon.load().readStatus(resolve);
    });
  }
}
