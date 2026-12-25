/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { BackupSpaceException } from "../../exceptions/backup-space.exception.js";
import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import { UnknownSchemaException } from "../../exceptions/unknown-schema.exception.js";
import { Resources } from "../../resources.js";
import { DatabaseDamage } from "./database-damage.js";

export class RestoreFailureText {
  public static of(failure: unknown): string {
    if (failure instanceof BackupSpaceException)
      return Resources.formatRestoreSpace(failure.folder, failure.neededBytes, failure.freeBytes);
    if (failure instanceof BackupVerificationException || !Object.isNull(DatabaseDamage.codeOf(failure)))
      return Resources.restoreBackupDamaged;
    return failure instanceof UnknownSchemaException ? Resources.restoreBackupUnknown : Resources.restoreFailed;
  }
}
