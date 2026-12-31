/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { WindowStateWrite } from "./window-state-write.js";

export class WindowStateWrites {
  private static readonly FIELDS: readonly string[] = [Resources.writesField];

  public readonly writes: readonly WindowStateWrite[];

  public constructor(writes: readonly WindowStateWrite[]) {
    if (writes.length === 0)
      throw new ArgumentException(Resources.noWindowStateWrites, Resources.writesField);

    this.writes = writes;
  }

  public static fromJson(value: unknown, path?: string): WindowStateWrites {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WindowStateWrites.FIELDS);
    const writes = reader.readObjectArray(Resources.writesField).map(t => WindowStateWrite.fromJson(t.toJson(), t.path));
    return WireContract.create(reader, () => new WindowStateWrites(writes));
  }

  public toJson(): JsonObject {
    return { [Resources.writesField]: this.writes.map(t => t.toJson()) };
  }
}
