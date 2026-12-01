/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";

export class LastingPseudoTerminalOptions {
  public readonly key: string;
  public readonly libraryUrl: string;

  public constructor(key: string, libraryUrl: string) {
    if (key.length < 1 || key.length > Resources.lastingKeyMaximumLength)
      throw new ArgumentException(Resources.lastingKeyInvalid, Resources.keyParameterName);
    ArgumentException.throwIfNullOrWhitespace(libraryUrl, Resources.libraryUrlParameterName);

    this.key = key;
    this.libraryUrl = libraryUrl;
  }
}
