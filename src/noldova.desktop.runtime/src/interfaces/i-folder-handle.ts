/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IFolderHandle {
  chmod(mode: number): Promise<void>;
  stat(): Promise<{ readonly mode: number; readonly uid: number }>;
  sync(): Promise<void>;
  close(): Promise<void>;
}
