/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ExceptionOptions } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";
import { RuntimeException } from "./runtime.exception.js";

export class MigrationSpaceException extends RuntimeException {
  public readonly migrationId: string;
  public readonly file: string;
  public readonly folder: string;
  public readonly neededBytes: number;
  public readonly freeBytes: number;

  public constructor(migrationId: string, file: string, folder: string, neededBytes: number, freeBytes: number, options?: ExceptionOptions) {
    super(Resources.formatMigrationSpaceShort(folder, neededBytes, freeBytes), options);

    this.migrationId = migrationId;
    this.file = file;
    this.folder = folder;
    this.neededBytes = neededBytes;
    this.freeBytes = freeBytes;
  }
}
