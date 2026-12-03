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

export class HeldTerminalText {
  private static readonly FIELDS: readonly string[] = [...HeldTerminalName.FIELDS, Resources.dataField];

  public readonly name: HeldTerminalName;
  public readonly data: string;

  public constructor(name: HeldTerminalName, data: string) {
    this.name = name;
    this.data = data;
  }

  public static fromJson(value: unknown): HeldTerminalText {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalText.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalText(HeldTerminalName.read(reader), reader.readString(Resources.dataField)));
  }

  public toJson(): JsonObject {
    return { ...this.name.toJson(), [Resources.dataField]: this.data };
  }
}
