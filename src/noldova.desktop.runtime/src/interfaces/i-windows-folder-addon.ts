/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWindowsFolderAddon {
  listProcessTimes(): unknown;
  openProcess(processId: number, access: number): unknown;
  readCreationTime(handle: bigint): unknown;
  readImagePath(handle: bigint): unknown;
  hasExited(handle: bigint): unknown;
  readCurrentFolder(handle: bigint): unknown;
  closeHandle(handle: bigint): unknown;
}
