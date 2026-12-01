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
import { HeldTerminalName } from "./held-terminal-name.js";

export class HeldTerminalSize {
  private static readonly FIELDS: readonly string[] = [...HeldTerminalName.FIELDS, Resources.columnsField, Resources.rowsField];

  public readonly name: HeldTerminalName;
  public readonly columns: number;
  public readonly rows: number;

  public constructor(name: HeldTerminalName, columns: number, rows: number) {
    this.name = name;
    this.columns = columns;
    this.rows = rows;
  }

  public static fromJson(value: unknown): HeldTerminalSize {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalSize.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalSize(HeldTerminalName.read(reader),
      reader.readInteger(Resources.columnsField), reader.readInteger(Resources.rowsField)));
  }

  public toJson(): JsonObject {
    return { ...this.name.toJson(), [Resources.columnsField]: this.columns, [Resources.rowsField]: this.rows };
  }
}
