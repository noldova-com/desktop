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

import type { IPseudoTerminalExit } from "../interfaces/i-pseudo-terminal-exit.js";
import { Resources } from "../resources.js";

export class HeldTerminalEnd implements IPseudoTerminalExit {
  private static readonly FIELDS: readonly string[] = [Resources.exitCodeField, Resources.signalField];

  public readonly exitCode: number | undefined;
  public readonly signal: number | undefined;

  public constructor(exitCode: number | undefined, signal: number | undefined) {
    this.exitCode = exitCode;
    this.signal = signal;
  }

  public static from(exit: IPseudoTerminalExit): HeldTerminalEnd {
    return new HeldTerminalEnd(exit.exitCode, exit.signal);
  }

  public static fromJson(value: unknown): HeldTerminalEnd {
    const reader = JsonReader.fromValue(value);
    WireContract.requireKnownFields(reader, HeldTerminalEnd.FIELDS);
    return WireContract.create(reader, () => new HeldTerminalEnd(HeldTerminalEnd.readOptional(reader, Resources.exitCodeField),
      HeldTerminalEnd.readOptional(reader, Resources.signalField)));
  }

  public toJson(): JsonObject {
    return { [Resources.exitCodeField]: this.exitCode ?? null, [Resources.signalField]: this.signal ?? null };
  }

  private static readOptional(reader: JsonReader, field: string): number | undefined {
    return Object.isNull(reader.readValue(field)) ? undefined : reader.readInteger(field);
  }
}
