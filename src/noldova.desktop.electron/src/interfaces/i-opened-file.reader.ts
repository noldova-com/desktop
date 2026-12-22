/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IOpenedFileStart } from "./i-opened-file-start.js";

export interface IOpenedFileReader {
  readAsync(file: string): Promise<IOpenedFileStart>;
}
