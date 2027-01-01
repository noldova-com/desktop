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
import { HeldTerminalHost } from "./held-terminal-host.js";
import { HeldTerminalRecord } from "./held-terminal-record.js";

export class HeldTerminalList {
  private static readonly FIELDS: readonly string[] = [Resources.inHostField, Resources.terminalsField];

  public readonly host: HeldTerminalHost;
  public readonly records: readonly HeldTerminalRecord[];

  public constructor(host: HeldTerminalHost, records: readonly HeldTerminalRecord[]) {
    this.host = host;
    this.records = records;
  }

  public static fromJson(value: unknown): HeldTerminalList {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalList.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalList(HeldTerminalHost.fromJson(reader.readValue(Resources.inHostField)),
      reader.readObjectArray(Resources.terminalsField).map(t => HeldTerminalRecord.fromJson(t.toJson()))));
  }

  public toJson(): JsonObject {
    return { [Resources.inHostField]: this.host.toJson(), [Resources.terminalsField]: this.records.map(t => t.toJson()) };
  }
}
