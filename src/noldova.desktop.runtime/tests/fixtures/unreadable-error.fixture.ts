/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { inspect } from "node:util";

export class UnreadableErrorFixture extends Error {
  public [inspect.custom](): never {
    throw new Error("The error cannot be inspected.");
  }
}
