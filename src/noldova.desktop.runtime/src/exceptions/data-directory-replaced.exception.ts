/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class DataDirectoryReplacedException extends RuntimeException {
  public constructor(root: string) {
    super(Resources.formatDataDirectoryReplaced(root));
  }

  public static explainOther(error: unknown): string {
    if (error instanceof DataDirectoryReplacedException)
      throw error;
    return String(error);
  }
}
