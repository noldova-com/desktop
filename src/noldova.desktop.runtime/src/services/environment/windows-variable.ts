/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import { SystemRootMissingException } from "../../exceptions/system-root-missing.exception.js";
import { Resources } from "../../resources.js";

export class WindowsVariable {
  public static read(environment: Readonly<Record<string, string | undefined>>, name: string): string | undefined {
    const upper = name.toUpperCase();
    return Object.entries(environment).find(([t]) => t.toUpperCase() === upper)?.[1];
  }

  public static readToolsFolder(environment: Readonly<Record<string, string | undefined>>): string {
    const systemRoot = WindowsVariable.read(environment, Resources.systemRootVariable);
    if (Object.isUndefined(systemRoot) || String.isNullOrWhitespace(systemRoot))
      throw new SystemRootMissingException();
    return path.win32.join(systemRoot, Resources.systemFolderName);
  }
}
