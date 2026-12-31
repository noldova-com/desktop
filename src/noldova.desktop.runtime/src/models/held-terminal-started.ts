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

export class HeldTerminalStarted {
  private static readonly FIELDS: readonly string[] = [Resources.processIdField, Resources.inHostField];

  public readonly processId: number;
  public readonly hostId: string;

  public constructor(processId: number, hostId: string) {
    this.processId = processId;
    this.hostId = hostId;
  }

  public static fromJson(value: unknown): HeldTerminalStarted {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalStarted.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalStarted(reader.readInteger(Resources.processIdField), reader.readNonBlankString(Resources.inHostField)));
  }

  public toJson(): JsonObject {
    return { [Resources.processIdField]: this.processId, [Resources.inHostField]: this.hostId };
  }
}
