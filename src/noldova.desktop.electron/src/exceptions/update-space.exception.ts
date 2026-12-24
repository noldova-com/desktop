/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ExceptionOptions } from "@noldova/context.exceptions";
import type { BackupSpaceException } from "@noldova/desktop.runtime";

import { Resources } from "../resources.js";
import { UpdateStopException } from "./update-stop.exception.js";

export class UpdateSpaceException extends UpdateStopException {
  public readonly folder: string;
  public readonly neededBytes: number;
  public readonly freeBytes: number;

  public constructor(cause: BackupSpaceException) {
    super(Resources.formatUpdateSpaceShort(cause.folder, cause.neededBytes, cause.freeBytes), new ExceptionOptions(cause));

    this.folder = cause.folder;
    this.neededBytes = cause.neededBytes;
    this.freeBytes = cause.freeBytes;
  }
}
