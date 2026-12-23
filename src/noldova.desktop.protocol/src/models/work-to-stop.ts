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

export class WorkToStop {
  private static readonly FIELDS: readonly string[] = [Resources.idsField, Resources.descriptionsField];

  public readonly ids: readonly string[];
  public readonly descriptions: readonly string[];

  public constructor(ids: readonly string[], descriptions: readonly string[]) {
    ArgumentException.throwIfEmpty(ids, Resources.idsField);
    for (const id of ids)
      ArgumentException.throwIfNullOrWhitespace(id, Resources.idsField);
    for (const description of descriptions)
      ArgumentException.throwIfNullOrWhitespace(description, Resources.descriptionsField);
    if (descriptions.length !== ids.length)
      throw new ArgumentException(Resources.workDescriptionsInvalid, Resources.descriptionsField);

    this.ids = [...ids];
    this.descriptions = [...descriptions];
  }

  public static fromJson(value: unknown, path?: string): WorkToStop {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WorkToStop.FIELDS);
    return WireContract.create(reader, () => new WorkToStop(reader.readStringArray(Resources.idsField), reader.readStringArray(Resources.descriptionsField)));
  }

  public toJson(): JsonObject {
    return { [Resources.idsField]: [...this.ids], [Resources.descriptionsField]: [...this.descriptions] };
  }
}
