/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RmOptions } from "node:fs";

export interface IWebViewDownloadFiles {
  link(from: string, to: string): Promise<void>;
  rm(folder: string, options: RmOptions): Promise<void>;
  rmSync(folder: string, options: RmOptions): void;
}
