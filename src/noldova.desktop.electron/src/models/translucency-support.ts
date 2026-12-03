/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";

export class TranslucencySupport {
  public static isAvailable(platform: string, systemVersion: string, env: NodeJS.ProcessEnv): boolean {
    if (platform === Resources.macPlatform)
      return true;
    if (platform === Resources.windowsPlatform)
      return TranslucencySupport.hasAcrylic(systemVersion);
    return platform === Resources.linuxPlatform && env[Resources.sessionTypeVariable] === Resources.waylandSession;
  }

  private static hasAcrylic(systemVersion: string): boolean {
    const build = Number(systemVersion.split(Resources.versionSeparator)[Resources.windowsBuildIndex]);
    return Number.isInteger(build) && build >= Resources.acrylicFirstBuild;
  }
}
