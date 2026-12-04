/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class DatabaseBusyException extends RuntimeException {
  public readonly file: string;

  public constructor(file: string) {
    super(Resources.formatDatabaseBusy(file));

    this.file = file;
  }
}
