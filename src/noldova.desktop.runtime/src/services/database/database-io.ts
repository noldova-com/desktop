/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { DatabaseIoException } from "../../exceptions/database-io.exception.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class DatabaseIo {
  public static run<T>(file: string, action: () => T): T {
    try {
      return action();
    }
    catch (error) {
      throw DatabaseIo.describe(error, file);
    }
  }

  public static async runAsync<T>(file: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    }
    catch (error) {
      throw DatabaseIo.describe(error, file);
    }
  }

  public static describe(error: unknown, file: string): unknown {
    if (!(error instanceof Error) || !SystemErrorCode.is(error, Resources.sqliteErrorCode) || error instanceof DatabaseIoException)
      return error;
    const errcode: unknown = Resources.errorCodeField in error ? error[Resources.errorCodeField] : undefined;
    if (!Object.isNumber(errcode) || errcode % Resources.sqlitePrimaryCodeModulus !== Resources.ioErrorCode)
      return error;
    return new DatabaseIoException(file, errcode, DatabaseIo.textOf(error), new ExceptionOptions(error));
  }

  public static textOf(error: Error): string {
    const errstr: unknown = Resources.errorTextField in error ? error[Resources.errorTextField] : undefined;
    return Object.isString(errstr) ? errstr : error.message;
  }
}
