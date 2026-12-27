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

export class ReadNotFinishedException extends RuntimeException {
  public readonly file: string;
  public readonly reason: string;

  public constructor(file: string, reason: string, options?: ExceptionOptions) {
    super(Resources.formatReadNotFinished(file, reason), options);

    this.file = file;
    this.reason = reason;
  }
}
