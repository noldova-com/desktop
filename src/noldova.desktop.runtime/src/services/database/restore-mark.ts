/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";

import { Resources } from "../../resources.js";

export class RestoreMark {
  public static printOf(status: BigIntStats): string {
    return status.isFile() ? [status.ino, status.size, status.mtimeNs].join(Resources.recordSeparator) : Resources.irregularFilePrint;
  }

  public static originOf(status: BigIntStats): string {
    return [status.ino, status.birthtimeNs].join(Resources.recordSeparator);
  }
}
