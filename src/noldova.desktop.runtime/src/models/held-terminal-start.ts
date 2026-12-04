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

export class HeldTerminalStart {
  private static readonly FIELDS: readonly string[] = [...HeldTerminalName.FIELDS, Resources.libraryUrlField, Resources.fileField, Resources.argumentsField,
    Resources.commandLineField, Resources.columnsField, Resources.rowsField, Resources.workingFolderField, Resources.environmentField, Resources.inheritsCursorField];

  public readonly name: HeldTerminalName;
  public readonly libraryUrl: string;
  public readonly file: string;
  public readonly arguments: readonly string[];
  public readonly commandLine: string | null;
  public readonly columns: number;
  public readonly rows: number;
  public readonly workingFolder: string;
  public readonly environment: Readonly<Record<string, string>>;
  public readonly inheritsCursor: boolean;

  public constructor(name: HeldTerminalName, libraryUrl: string, file: string, commandArguments: readonly string[], commandLine: string | null, columns: number,
    rows: number, workingFolder: string, environment: Readonly<Record<string, string>>, inheritsCursor: boolean) {
    this.name = name;
    this.libraryUrl = libraryUrl;
    this.file = file;
    this.arguments = commandArguments;
    this.commandLine = commandLine;
    this.columns = columns;
    this.rows = rows;
    this.workingFolder = workingFolder;
    this.environment = environment;
    this.inheritsCursor = inheritsCursor;
  }

  public static fromJson(value: unknown): HeldTerminalStart {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalStart.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalStart(
      HeldTerminalName.read(reader),
      reader.readNonBlankString(Resources.libraryUrlField),
      reader.readNonBlankString(Resources.fileField),
      reader.readStringArray(Resources.argumentsField),
      reader.readNullableString(Resources.commandLineField),
      reader.readInteger(Resources.columnsField),
      reader.readInteger(Resources.rowsField),
      reader.readNonBlankString(Resources.workingFolderField),
      HeldTerminalStart.readEnvironment(reader.readObject(Resources.environmentField)),
      reader.readBoolean(Resources.inheritsCursorField)));
  }

  public toJson(): JsonObject {
    return {
      ...this.name.toJson(),
      [Resources.libraryUrlField]: this.libraryUrl,
      [Resources.fileField]: this.file,
      [Resources.argumentsField]: [...this.arguments],
      [Resources.commandLineField]: this.commandLine,
      [Resources.columnsField]: this.columns,
      [Resources.rowsField]: this.rows,
      [Resources.workingFolderField]: this.workingFolder,
      [Resources.environmentField]: { ...this.environment },
      [Resources.inheritsCursorField]: this.inheritsCursor
    };
  }

  private static readEnvironment(reader: JsonReader): Readonly<Record<string, string>> {
    return Object.fromEntries(Object.keys(reader.toJson()).map(t => [t, reader.readString(t)]));
  }
}
