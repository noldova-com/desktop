/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { inspect } from "node:util";

import { Resources } from "../../resources.js";

export class ErrorText {
  public static describe(error: unknown): string {
    try {
      return inspect(error);
    }
    catch {
      return Resources.unreadableError;
    }
  }
}
