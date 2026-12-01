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

export class HeldTerminalSignal {
  private static readonly FIELDS: readonly string[] = [...HeldTerminalName.FIELDS, Resources.signalField];

  public readonly name: HeldTerminalName;
  public readonly signal: string | null;

  public constructor(name: HeldTerminalName, signal: string | null) {
    this.name = name;
    this.signal = signal;
  }

  public static fromJson(value: unknown): HeldTerminalSignal {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalSignal.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalSignal(HeldTerminalName.read(reader), reader.readNullableString(Resources.signalField)));
  }

  public toJson(): JsonObject {
    return { ...this.name.toJson(), [Resources.signalField]: this.signal };
  }
}
