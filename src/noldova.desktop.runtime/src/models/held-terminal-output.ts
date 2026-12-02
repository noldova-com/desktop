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

export class HeldTerminalOutput {
  private static readonly FIELDS: readonly string[] = [...HeldTerminalName.FIELDS, Resources.dataField, Resources.sequenceField];

  public readonly name: HeldTerminalName;
  public readonly data: string;
  public readonly sequence: number;

  public constructor(name: HeldTerminalName, data: string, sequence: number) {
    this.name = name;
    this.data = data;
    this.sequence = sequence;
  }

  public static fromJson(value: unknown): HeldTerminalOutput {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalOutput.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalOutput(HeldTerminalName.read(reader), reader.readString(Resources.dataField),
      reader.readInteger(Resources.sequenceField)));
  }

  public toJson(): JsonObject {
    return { ...this.name.toJson(), [Resources.dataField]: this.data, [Resources.sequenceField]: this.sequence };
  }
}
