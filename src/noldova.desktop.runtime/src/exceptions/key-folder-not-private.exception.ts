/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ExceptionOptions } from "@noldova/context.exceptions";

import { ProductInfo } from "../models/product-info.js";
import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class KeyFolderNotPrivateException extends RuntimeException {
  public readonly folder: string;
  public readonly reason: string;
  public readonly isOfAnotherAccount: boolean;

  public constructor(folder: string, reason: string, isOfAnotherAccount: boolean, options?: ExceptionOptions) {
    super(Resources.formatKeyFolderNotPrivate(ProductInfo.current.name, folder, isOfAnotherAccount), options);

    this.folder = folder;
    this.reason = reason;
    this.isOfAnotherAccount = isOfAnotherAccount;
  }
}
