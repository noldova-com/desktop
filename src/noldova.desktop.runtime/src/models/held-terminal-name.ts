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

export class HeldTerminalName {
  public static readonly FIELDS: readonly string[] = [Resources.moduleField, Resources.keyField];

  public readonly moduleId: string;
  public readonly key: string;

  public constructor(moduleId: string, key: string) {
    this.moduleId = moduleId;
    this.key = key;
  }

  public static fromJson(value: unknown): HeldTerminalName {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalName.FIELDS);
    return WireContract.create(reader, () => HeldTerminalName.read(reader));
  }

  public static read(reader: JsonReader): HeldTerminalName {
    return new HeldTerminalName(reader.readNonBlankString(Resources.moduleField), reader.readNonBlankString(Resources.keyField));
  }

  public toJson(): JsonObject {
    return { [Resources.moduleField]: this.moduleId, [Resources.keyField]: this.key };
  }
}
