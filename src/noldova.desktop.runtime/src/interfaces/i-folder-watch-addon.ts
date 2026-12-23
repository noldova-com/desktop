/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IFolderWatchAddon {
  watchFolder(folder: string, isRecursive: boolean, listener: (kind: number, names: unknown) => void): unknown;
  closeWatch(watch: object): unknown;
}
