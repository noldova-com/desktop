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

export class HeldTerminalHost {
  private static readonly FIELDS: readonly string[] = [Resources.hostIdField, Resources.runtimeRunsField];

  public readonly id: string;
  public readonly runtimeRuns: number;

  public constructor(id: string, runtimeRuns: number) {
    this.id = id;
    this.runtimeRuns = runtimeRuns;
  }

  public static fromJson(value: unknown): HeldTerminalHost {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalHost.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalHost(reader.readNonBlankString(Resources.hostIdField), reader.readInteger(Resources.runtimeRunsField)));
  }

  public toJson(): JsonObject {
    return { [Resources.hostIdField]: this.id, [Resources.runtimeRunsField]: this.runtimeRuns };
  }
}
