/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IFolderHandle {
  chmod(mode: number): Promise<void>;
  stat(options: { readonly bigint: true }): Promise<{ readonly dev: bigint; readonly ino: bigint; readonly mode: bigint; readonly uid: bigint }>;
  sync(): Promise<void>;
  close(): Promise<void>;
}
