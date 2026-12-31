/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";
import { WireContract } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";
import { HeldTerminalEnd } from "./held-terminal-end.js";

export class HeldTerminalRecord {
  private static readonly FIELDS: readonly string[] = [Resources.keyField, Resources.programField, Resources.processIdField, Resources.startedField,
    Resources.columnsField, Resources.rowsField, Resources.exitField, Resources.isEndingField];

  public readonly key: string;
  public readonly program: string;
  public readonly processId: number;
  public readonly started: Date;
  public readonly columns: number;
  public readonly rows: number;
  public readonly exit: HeldTerminalEnd | null;
  public readonly isEnding: boolean;

  public constructor(key: string, program: string, processId: number, started: Date, columns: number, rows: number, exit: HeldTerminalEnd | null,
    isEnding: boolean) {
    this.key = key;
    this.program = program;
    this.processId = processId;
    this.started = started;
    this.columns = columns;
    this.rows = rows;
    this.exit = exit;
    this.isEnding = isEnding;
  }

  public static fromJson(value: unknown): HeldTerminalRecord {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalRecord.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalRecord(
      reader.readNonBlankString(Resources.keyField),
      reader.readNonBlankString(Resources.programField),
      reader.readInteger(Resources.processIdField),
      new Date(reader.readNonBlankString(Resources.startedField)),
      reader.readInteger(Resources.columnsField),
      reader.readInteger(Resources.rowsField),
      Object.isNull(reader.readValue(Resources.exitField)) ? null : HeldTerminalEnd.fromJson(reader.readValue(Resources.exitField)),
      reader.readBoolean(Resources.isEndingField)));
  }

  public toJson(): JsonObject {
    return {
      [Resources.keyField]: this.key,
      [Resources.programField]: this.program,
      [Resources.processIdField]: this.processId,
      [Resources.startedField]: this.started.toISOString(),
      [Resources.columnsField]: this.columns,
      [Resources.rowsField]: this.rows,
      [Resources.exitField]: this.exit?.toJson() ?? null,
      [Resources.isEndingField]: this.isEnding
    };
  }
}
