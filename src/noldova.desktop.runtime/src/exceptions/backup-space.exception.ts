/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class BackupSpaceException extends RuntimeException {
  public readonly file: string;
  public readonly folder: string;
  public readonly neededBytes: number;
  public readonly freeBytes: number;

  public constructor(file: string, folder: string, neededBytes: number, freeBytes: number) {
    super(Resources.formatBackupSpaceShort(file, folder, neededBytes, freeBytes));

    this.file = file;
    this.folder = folder;
    this.neededBytes = neededBytes;
    this.freeBytes = freeBytes;
  }
}
