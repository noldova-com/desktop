/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { basename, dirname, join } from "node:path";

import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";

export class MainProcessSettings {
  public readonly platform: string;
  public readonly windowIndexPath: string;
  public readonly preloadPath: string;
  public readonly isManyWindows: boolean;
  public readonly canBeTranslucent: boolean;
  public readonly isElevated: boolean;

  public constructor(platform: string, windowIndexPath: string, preloadPath: string, isManyWindows: boolean = false, canBeTranslucent: boolean = false,
    isElevated: boolean = false) {
    ArgumentException.throwIfNullOrWhitespace(platform, Resources.platformParameter);
    ArgumentException.throwIfNullOrWhitespace(windowIndexPath, Resources.windowIndexParameter);
    ArgumentException.throwIfNullOrWhitespace(preloadPath, Resources.preloadParameter);

    this.platform = platform;
    this.windowIndexPath = windowIndexPath;
    this.preloadPath = preloadPath;
    this.isManyWindows = isManyWindows;
    this.canBeTranslucent = canBeTranslucent;
    this.isElevated = isElevated;
  }

  public static fromModule(moduleDirectory: string, platform: string, isManyWindows: boolean = false, canBeTranslucent: boolean = false,
    isElevated: boolean = false): MainProcessSettings {
    return new MainProcessSettings(
      platform,
      join(moduleDirectory, ...Resources.repositoryRootSegments, ...Resources.windowIndexSegments),
      join(moduleDirectory, Resources.preloadFileName),
      isManyWindows,
      canBeTranslucent,
      isElevated);
  }

  public get windowUrl(): string {
    return Resources.formatWindowPageAddress(basename(this.windowIndexPath));
  }

  public get windowFolder(): string {
    return dirname(this.windowIndexPath);
  }

  public get isMac(): boolean {
    return this.platform === Resources.macPlatform;
  }
}
