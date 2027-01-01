/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ExceptionOptions } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class BackupsFolderException extends RuntimeException {
  public constructor(folder: string, cause: unknown) {
    super(Resources.formatBackupsFolderUnreadable(folder, String(cause)), new ExceptionOptions(cause));
  }
}
