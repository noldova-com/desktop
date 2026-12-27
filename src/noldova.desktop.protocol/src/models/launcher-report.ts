/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { LauncherEntry } from "./launcher-entry.js";

export class LauncherReport {
  public readonly entries: readonly LauncherEntry[];
  public readonly sequence: number;

  public constructor(entries: readonly LauncherEntry[], sequence: number = 0) {
    if (!Number.isSafeInteger(sequence) || sequence < 0)
      throw new ArgumentException(Resources.launcherSequenceInvalid, Resources.sequenceField);

    this.entries = [...entries];
    this.sequence = sequence;
  }

  public static fromJson(value: unknown, path?: string): LauncherReport {
    const reader = JsonReader.fromValue(value, path);
    return WireContract.create(reader, () => new LauncherReport(
      reader.readObjectArray(Resources.entriesField).map(t => LauncherEntry.fromJson(t.toJson(), t.path)),
      reader.readInteger(Resources.sequenceField)));
  }

  public isNewerThan(other: LauncherReport | null): boolean {
    return Object.isNull(other) || this.sequence > other.sequence;
  }

  public toJson(): JsonObject {
    return { [Resources.entriesField]: this.entries.map(t => t.toJson()), [Resources.sequenceField]: this.sequence };
  }
}
