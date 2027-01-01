/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class TerminalHostNameTakenException extends RuntimeException {
  public readonly path: string;
  public readonly isFolder: boolean;

  public constructor(path: string, isFolder: boolean) {
    super(Resources.formatTerminalHostNameTaken(path, isFolder));

    this.path = path;
    this.isFolder = isFolder;
  }
}
