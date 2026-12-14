/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RmOptions } from "node:fs";
import type { FileHandle } from "node:fs/promises";

export interface IWebViewDownloadFiles {
  link(from: string, to: string): Promise<void>;
  open(path: string, flags: string): Promise<FileHandle>;
  renameSync(from: string, to: string): void;
  rm(folder: string, options: RmOptions): Promise<void>;
  rmSync(folder: string, options: RmOptions): void;
}
