/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { resolve } from "node:path";

import { Resources } from "../resources.js";
import { LaunchLink } from "./launch-link.js";

export class LaunchPath {
  public static find(argv: readonly string[], isPackaged: boolean, workingDirectory: string): string | null {
    if (!Object.isNull(LaunchLink.read(argv)))
      return null;
    const found = argv.slice(1).filter(t => !t.startsWith(Resources.switchPrefix)).at(isPackaged ? 0 : 1);
    return Object.isUndefined(found) || String.isNullOrWhitespace(found) ? null : resolve(workingDirectory, found);
  }
}
