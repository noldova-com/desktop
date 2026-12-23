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

import { TrashFailureKind } from "../enums/trash-failure-kind.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class TrashAnswered {
  private static readonly FIELDS: readonly string[] = [Resources.callField, Resources.failureField];
  private static readonly KINDS: readonly TrashFailureKind[] = Object.values(TrashFailureKind);

  public readonly call: number;
  public readonly failure: TrashFailureKind | null;

  public constructor(call: number, failure: TrashFailureKind | null = null) {
    if (!Number.isSafeInteger(call) || call <= 0)
      throw new ArgumentException(Resources.trashCallInvalid, Resources.callField);

    this.call = call;
    this.failure = failure;
  }

  public static fromJson(value: unknown, path?: string): TrashAnswered {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, TrashAnswered.FIELDS);
    return WireContract.create(reader, () => new TrashAnswered(
      reader.readInteger(Resources.callField),
      reader.hasField(Resources.failureField) ? reader.readOneOf(Resources.failureField, TrashAnswered.KINDS) : null));
  }

  public toJson(): JsonObject {
    return {
      [Resources.callField]: this.call,
      ...Object.isNull(this.failure) ? {} : { [Resources.failureField]: this.failure }
    };
  }
}
