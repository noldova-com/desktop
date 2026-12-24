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
import { DatabaseIo } from "./database-io.js";

export class DatabaseDamage {
  private readonly name: string;
  private readonly file: string;
  private readonly report: (damage: DatabaseDamagedException) => void;
  private isMetValue: boolean = false;

  public constructor(name: string, file: string, report: (damage: DatabaseDamagedException) => void) {
    this.name = name;
    this.file = file;
    this.report = report;
  }

  public get isMet(): boolean {
    return this.isMetValue;
  }

  public describe(error: unknown): unknown {
    const failure = error instanceof MigrationException ? error.cause : error;
    if (failure instanceof DatabaseDamagedException || !(failure instanceof Error))
      return error;
    const errcode = DatabaseDamage.codeOf(failure);
    if (Object.isNull(errcode))
      return error;
    const damage = new DatabaseDamagedException(this.name, this.file, errcode, DatabaseIo.textOf(failure), new ExceptionOptions(error));
    this.isMetValue = true;
    this.report(damage);
    return damage;
  }

  public static codeOf(error: unknown): number | null {
    if (!(error instanceof Error) || !SystemErrorCode.is(error, Resources.sqliteErrorCode))
      return null;
    const errcode: unknown = Resources.errorCodeField in error ? error[Resources.errorCodeField] : undefined;
    return Object.isNumber(errcode) && Resources.damagedErrorCodes.includes(errcode % Resources.sqlitePrimaryCodeModulus) ? errcode : null;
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
