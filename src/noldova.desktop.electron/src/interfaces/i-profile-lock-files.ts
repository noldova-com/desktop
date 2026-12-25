/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { FileHandle } from "node:fs/promises";

export interface IProfileLockFiles {
  open(file: string, flags: string): Promise<Pick<FileHandle, "close">>;
  readlink(link: string): Promise<string>;
}
