/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDiskFileStatus } from "./i-disk-file-status.js";
import type { IDiskSpace } from "./i-disk-space.js";

export interface IDiskFiles {
  lstat(file: string): Promise<IDiskFileStatus>;
  realpath(file: string): Promise<string>;
  statfs(folder: string): Promise<IDiskSpace>;
}
