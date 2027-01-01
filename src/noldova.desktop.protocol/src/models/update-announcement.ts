/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class UpdateAnnouncement {
  public readonly update: number | null;

  public constructor(update: number | null) {
    if (!Object.isNull(update))
      ArgumentOutOfRangeException.throwIfNotPositiveInteger(update, Resources.updateField);

    this.update = update;
  }

  public static fromJson(value: unknown, path?: string): UpdateAnnouncement {
    if (value === null)
      return new UpdateAnnouncement(null);
    const reader = JsonReader.fromValue(value, path);
    return WireContract.create(reader, () => new UpdateAnnouncement(reader.readInteger(Resources.updateField)));
  }

  public toJson(): JsonObject | null {
    return Object.isNull(this.update) ? null : { [Resources.updateField]: this.update };
  }
}
