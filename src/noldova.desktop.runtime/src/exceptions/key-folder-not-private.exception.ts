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
  public readonly dataDirectory: string;
  public readonly reason: string;

  public constructor(dataDirectory: string, reason: string, options?: ExceptionOptions) {
    super(Resources.formatKeyFolderNotPrivate(ProductInfo.current.name, dataDirectory), options);

    this.dataDirectory = dataDirectory;
    this.reason = reason;
  }
}
