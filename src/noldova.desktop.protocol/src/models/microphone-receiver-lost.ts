/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class MicrophoneReceiverLost {
  private static readonly FIELDS: readonly string[] = [Resources.attemptField];

  public readonly attempt: number;

  public constructor(attempt: number) {
    if (!Number.isInteger(attempt) || attempt <= 0)
      throw new ArgumentOutOfRangeException(Resources.attemptField, attempt, Resources.attemptInvalid);
    this.attempt = attempt;
  }

  public static fromJson(value: unknown, path?: string): MicrophoneReceiverLost {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, MicrophoneReceiverLost.FIELDS);
    return WireContract.create(reader, () => new MicrophoneReceiverLost(reader.readInteger(Resources.attemptField)));
  }

  public toJson(): JsonObject {
    return { [Resources.attemptField]: this.attempt };
  }
}
