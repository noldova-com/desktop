/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { access } from "node:fs/promises";

import { Resources } from "../resources.js";

export class FilePresence {
  public static existsAsync(path: string): Promise<boolean> {
    return access(path).then(() => true, () => false);
  }

  public static isMissingAsync(path: string): Promise<boolean> {
    return access(path).then(() => false, FilePresence.isMissing);
  }

  public static isMissing(error: unknown): boolean {
    return error instanceof Error && Reflect.get(error, Resources.errorCodeField) === Resources.missingErrorCode;
  }
}
