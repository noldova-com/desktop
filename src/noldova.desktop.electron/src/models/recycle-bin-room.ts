/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDiskFileStatus } from "../interfaces/i-disk-file-status.js";
import { Resources } from "../resources.js";

export class RecycleBinRoom {
  private readonly volume: number;
  private readonly limit: number;

  public constructor(volume: number, limit: number) {
    this.volume = volume;
    this.limit = limit;
  }

  public takes(status: IDiskFileStatus): boolean {
    return status.dev === this.volume && (!status.isFile() || status.size <= this.limit - this.limit / Resources.recycleBinSpareDivisor);
  }
}
