/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { subscribe } from "node:diagnostics_channel";

import "@noldova/context.core";

import { FileErrors } from "../files/file-errors.ts";
import { Resources } from "../../resources.ts";

export class ElectronDownloadErrors {
  public static report(message: unknown): void {
    if (Object.isPlainObject(message) && Resources.downloadErrorField in message) {
      const code = FileErrors.codeOf(message[Resources.downloadErrorField]);
      if (!String.isNullOrEmpty(code))
        process.stderr.write(`${code}\n`);
    }
  }
}

subscribe(Resources.downloadErrorChannel, ElectronDownloadErrors.report);
