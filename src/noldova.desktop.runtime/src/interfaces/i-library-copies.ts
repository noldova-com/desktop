/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LibraryCopy } from "../models/library-copy.js";

export interface ILibraryCopies {
  acquireAsync(moduleId: string, libraryUrl: string): Promise<LibraryCopy>;

  releaseAsync(folder: string): Promise<void>;
}
