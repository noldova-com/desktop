/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IPseudoTerminalLibrary } from "../interfaces/i-pseudo-terminal-library.js";

export class LibraryCopy {
  public readonly folder: string;
  public readonly library: IPseudoTerminalLibrary;

  public constructor(folder: string, library: IPseudoTerminalLibrary) {
    this.folder = folder;
    this.library = library;
  }
}
