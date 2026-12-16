/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IOpenedFileStart {
  readonly storesNoPermissions: boolean;
  readonly bytes: Uint8Array;
  readonly isUnchanged: boolean;
}
