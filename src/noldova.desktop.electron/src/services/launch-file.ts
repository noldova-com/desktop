/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { posix, win32 } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import "@noldova/context.core";

import { CaughtFailure } from "../models/caught-failure.js";
import { Resources } from "../resources.js";

export class LaunchFile {
  public static addressOf(argument: string, platform: string = process.platform): string | null {
    if (argument.length > Resources.webViewAddressLimit || Resources.controlCharacterPattern.test(argument))
      return null;
    const windows = platform === Resources.windowsPlatform;
    const path = LaunchFile.pathOf(argument, windows);
    if (Object.isNull(path) || !LaunchFile.isPage(path, windows))
      return null;
    const address = pathToFileURL(path, { windows }).href;
    return address.length > Resources.webViewAddressLimit ? null : address;
  }

  private static pathOf(argument: string, windows: boolean): string | null {
    if (URL.parse(argument)?.protocol !== Resources.fileProtocol)
      return argument;
    try {
      return fileURLToPath(argument, { windows });
    }
    catch (error) {
      CaughtFailure.expect(error, TypeError);
      return null;
    }
  }

  private static isPage(path: string, windows: boolean): boolean {
    const paths = windows ? win32 : posix;
    if (!paths.isAbsolute(path) || !Resources.webPageExtensions.includes(paths.extname(path).toLowerCase()))
      return false;
    return !windows || LaunchFile.isOnDrive(path);
  }

  private static isOnDrive(path: string): boolean {
    const file = win32.normalize(path);
    return Resources.windowsDrivePathPattern.test(file) && file.slice(win32.parse(file).root.length).split(win32.sep).every(part => Resources.plainFileNamePattern.test(part));
  }
}
