/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, readFileSync } from "node:fs";

import "@noldova/context.core";

import { ProcessIdInvalidException } from "../exceptions/process-id-invalid.exception.ts";

export class ProcessControl {
  public static stop(processId: number): void {
    if (!Number.isSafeInteger(processId) || processId <= 1)
      throw new ProcessIdInvalidException(processId);
    process.kill(processId, "SIGKILL");
  }

  public static stopWritten(file: string): void {
    const text = existsSync(file) ? readFileSync(file, "utf8").trim() : String.empty;
    if (text.length > 0)
      ProcessControl.stop(Number(text));
  }
}
