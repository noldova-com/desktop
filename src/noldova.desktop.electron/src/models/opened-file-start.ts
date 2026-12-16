/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IOpenedFileStart } from "../interfaces/i-opened-file-start.js";

export class OpenedFileStart implements IOpenedFileStart {
  public readonly storesNoPermissions: boolean;
  public readonly bytes: Uint8Array;
  public readonly isUnchanged: boolean;

  public constructor(storesNoPermissions: boolean, bytes: Uint8Array, isUnchanged: boolean) {
    this.storesNoPermissions = storesNoPermissions;
    this.bytes = bytes;
    this.isUnchanged = isUnchanged;
  }
}
