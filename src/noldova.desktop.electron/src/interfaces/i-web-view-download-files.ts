/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RmOptions, Stats, StatsFs } from "node:fs";
import type { FileHandle } from "node:fs/promises";

export interface IWebViewDownloadFiles {
  link(from: string, to: string): Promise<void>;
  copyFile(from: string, to: string): Promise<void>;
  stat(path: string): Promise<Stats>;
  statfs(folder: string): Promise<StatsFs>;
  open(path: string, flags: string): Promise<FileHandle>;
  renameSync(from: string, to: string): void;
  rm(file: string, options: RmOptions): Promise<void>;
  rmSync(file: string, options: RmOptions): void;
  rmdir(folder: string): Promise<void>;
  rmdirSync(folder: string): void;
  waitSync(milliseconds: number): void;
}
