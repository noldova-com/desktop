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
import { HeldTerminalName } from "./held-terminal-name.js";

export class HeldTerminalExit {
  private static readonly FIELDS: readonly string[] = [...HeldTerminalName.FIELDS, Resources.exitField];

  public readonly name: HeldTerminalName;
  public readonly exit: HeldTerminalEnd;

  public constructor(name: HeldTerminalName, exit: HeldTerminalEnd) {
    this.name = name;
    this.exit = exit;
  }

  public static fromJson(value: unknown): HeldTerminalExit {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalExit.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalExit(HeldTerminalName.read(reader), HeldTerminalEnd.fromJson(reader.readValue(Resources.exitField))));
  }

  public toJson(): JsonObject {
    return { ...this.name.toJson(), [Resources.exitField]: this.exit.toJson() };
  }
}
