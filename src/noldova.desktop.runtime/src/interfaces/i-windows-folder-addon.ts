/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWindowsOpenedProcessAddon } from "./i-windows-opened-process-addon.js";

export interface IWindowsFolderAddon extends IWindowsOpenedProcessAddon {
  readCurrentFolder(handle: bigint): unknown;
}
