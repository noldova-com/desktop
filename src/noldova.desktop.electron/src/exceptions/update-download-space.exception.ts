/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { UpdateException } from "./update.exception.js";

export class UpdateDownloadSpaceException extends UpdateException {
  public readonly folder: string;
  public readonly neededBytes: number;
  public readonly freeBytes: number;

  public constructor(folder: string, neededBytes: number, freeBytes: number) {
    super(Resources.formatUpdateDownloadSpaceShort(folder, neededBytes, freeBytes));

    this.folder = folder;
    this.neededBytes = neededBytes;
    this.freeBytes = freeBytes;
  }
}
