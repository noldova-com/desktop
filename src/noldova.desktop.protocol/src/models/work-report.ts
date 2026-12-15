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
import { WaitingItem } from "./waiting-item.js";
import { WorkCount } from "./work-count.js";
import { WorkKind } from "./work-kind.js";

export class WorkReport {
  public readonly descriptions: readonly string[];
  public readonly sequence: number;
  public readonly counts: readonly WorkCount[] | null;
  public readonly waiting: readonly WaitingItem[];

  public constructor(descriptions: readonly string[], sequence: number = 0, counts: readonly WorkCount[] | null = null, waiting: readonly WaitingItem[] = []) {
    for (const description of descriptions)
      ArgumentException.throwIfNullOrWhitespace(description, Resources.descriptionsField);
    if (!Number.isSafeInteger(sequence) || sequence < 0)
      throw new ArgumentException(Resources.workSequenceInvalid, Resources.sequenceField);

    this.descriptions = [...descriptions];
    this.sequence = sequence;
    this.counts = Object.isNull(counts) ? null : [...counts];
    this.waiting = [...waiting];
  }

  public get running(): readonly WorkCount[] {
    if (!Object.isNull(this.counts))
      return this.counts;
    return this.descriptions.length === 0 ? [] : [new WorkCount(WorkKind.task, this.descriptions.length)];
  }

  public static fromJson(value: unknown, path?: string): WorkReport {
    const reader = JsonReader.fromValue(value, path);
    return WireContract.create(reader, () => new WorkReport(
      reader.readStringArray(Resources.descriptionsField),
      reader.readInteger(Resources.sequenceField),
      reader.hasField(Resources.countsField) ? reader.readObjectArray(Resources.countsField).map(t => WorkCount.fromJson(t.toJson(), t.path)) : null,
      reader.hasField(Resources.waitingField) ? reader.readObjectArray(Resources.waitingField).map(t => WaitingItem.fromJson(t.toJson(), t.path)) : []));
  }

  public isNewerThan(other: WorkReport | null): boolean {
    return Object.isNull(other) || this.sequence > other.sequence;
  }

  public toJson(): JsonObject {
    return {
      [Resources.descriptionsField]: [...this.descriptions],
      [Resources.sequenceField]: this.sequence,
      ...Object.isNull(this.counts) ? {} : { [Resources.countsField]: this.counts.map(t => t.toJson()) },
      ...this.waiting.length === 0 ? {} : { [Resources.waitingField]: this.waiting.map(t => t.toJson()) }
    };
  }
}
