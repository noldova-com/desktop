/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class PseudoTerminalNotFoundException extends RuntimeException {
  public readonly key: string;

  public constructor(key: string) {
    super(Resources.formatPseudoTerminalNotFound(key));

    this.key = key;
  }
}
