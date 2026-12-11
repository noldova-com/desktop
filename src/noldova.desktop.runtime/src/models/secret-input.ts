/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { inspect } from "node:util";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { SecretInputVault } from "./secret-input-vault.js";

export class SecretInput {
  public constructor(value: string) {
    ArgumentException.throwIfNullOrWhitespace(value, Resources.valueParameterName);
    if (Resources.secretInputBreakPattern.test(value))
      throw new ArgumentException(Resources.secretInputBreak, Resources.valueParameterName);

    SecretInputVault.keep(this, value);
  }

  public toJSON(): string {
    return Resources.hiddenSecretInput;
  }

  public [inspect.custom](): string {
    return Resources.hiddenSecretInput;
  }
}
