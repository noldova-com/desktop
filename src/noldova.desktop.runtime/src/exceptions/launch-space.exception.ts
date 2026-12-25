/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ExceptionOptions } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { LaunchException } from "./launch.exception.js";

export class LaunchSpaceException extends LaunchException {
  public readonly folder: string;
  public readonly neededBytes: number;
  public readonly freeBytes: number;

  public constructor(folder: string, neededBytes: number, freeBytes: number, options?: ExceptionOptions) {
    super(Resources.formatLaunchSpaceShort(folder, neededBytes, freeBytes), options);

    this.folder = folder;
    this.neededBytes = neededBytes;
    this.freeBytes = freeBytes;
  }
}
