/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import type { ExceptionOptions } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class DatabaseIoException extends RuntimeException {
  public readonly file: string;
  public readonly code: string;
  public readonly errcode: number;
  public readonly errstr: string;

  public constructor(file: string, errcode: number, errstr: string, options?: ExceptionOptions) {
    super(Resources.formatDatabaseIoFailed(file, errstr, errcode), options);

    this.file = file;
    this.code = Resources.sqliteErrorCode;
    this.errcode = errcode;
    this.errstr = errstr;
  }
}
