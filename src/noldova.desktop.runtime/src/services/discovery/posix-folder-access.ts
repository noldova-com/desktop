/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IFolderAccess } from "../../interfaces/i-folder-access.js";

export class PosixFolderAccess implements IFolderAccess {
  public explainAsync(): Promise<string | null> {
    return Promise.resolve(null);
  }
}
