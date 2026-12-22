/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { DatabaseDamagedException } from "../../exceptions/database-damaged.exception.js";
import { MigrationException } from "../../exceptions/migration.exception.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class DatabaseDamage {
  private readonly name: string;
  private readonly file: string;
  private readonly report: (damage: DatabaseDamagedException) => void;

  public constructor(name: string, file: string, report: (damage: DatabaseDamagedException) => void) {
    this.name = name;
    this.file = file;
    this.report = report;
  }

  public describe(error: unknown): unknown {
    const failure = error instanceof MigrationException ? error.cause : error;
    if (failure instanceof DatabaseDamagedException || !(failure instanceof Error) || !SystemErrorCode.is(failure, Resources.sqliteErrorCode))
      return error;
    const errcode: unknown = Resources.errorCodeField in failure ? failure[Resources.errorCodeField] : undefined;
    if (!Object.isNumber(errcode) || !Resources.damagedErrorCodes.includes(errcode % Resources.sqlitePrimaryCodeModulus))
      return error;
    const damage = new DatabaseDamagedException(this.name, this.file, errcode, failure.message, new ExceptionOptions(error));
    this.report(damage);
    return damage;
  }

  public static findIn(error: unknown, file: string): DatabaseDamagedException | null {
    const seen = new Set<unknown>();
    for (let current = error; current instanceof Error && !seen.has(current); current = current.cause) {
      if (current instanceof DatabaseDamagedException && current.file === file)
        return current;
      seen.add(current);
    }
    return null;
  }
}
