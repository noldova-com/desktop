/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IPseudoTerminalLibrary } from "./i-pseudo-terminal-library.js";

export interface ILibraryCopies {
  loadAsync(moduleId: string, libraryUrl: string): Promise<IPseudoTerminalLibrary>;
}
