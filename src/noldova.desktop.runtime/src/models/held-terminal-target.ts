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

export class HeldTerminalTarget {
  private static readonly FIELDS: readonly string[] = [...HeldTerminalName.FIELDS, Resources.inHostField];

  public readonly name: HeldTerminalName;
  public readonly hostId: string | null;

  public constructor(name: HeldTerminalName, hostId: string | null) {
    this.name = name;
    this.hostId = hostId;
  }

  public static fromJson(value: unknown): HeldTerminalTarget {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalTarget.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalTarget(HeldTerminalName.read(reader),
      reader.hasField(Resources.inHostField) ? reader.readNonBlankString(Resources.inHostField) : null));
  }

  public toJson(): JsonObject {
    return Object.isNull(this.hostId) ? this.name.toJson() : { ...this.name.toJson(), [Resources.inHostField]: this.hostId };
  }
}
