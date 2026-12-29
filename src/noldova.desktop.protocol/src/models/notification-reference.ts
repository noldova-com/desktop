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

export class NotificationReference {
  private static readonly FIELDS: readonly string[] = [Resources.idField, Resources.sequenceField];

  public readonly id: string;
  public readonly sequence: number | null;

  public constructor(id: string, sequence: number | null = null) {
    if (String.isNullOrWhitespace(id))
      throw new ArgumentException(Resources.notificationIdInvalid, Resources.idField);
    if (!Object.isNull(sequence) && (!Number.isSafeInteger(sequence) || sequence < 1))
      throw new ArgumentException(Resources.notificationSequenceInvalid, Resources.sequenceField);

    this.id = id;
    this.sequence = sequence;
  }

  public static fromJson(value: unknown, path?: string): NotificationReference {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, NotificationReference.FIELDS);
    return WireContract.create(reader, () => new NotificationReference(reader.readString(Resources.idField),
      reader.hasField(Resources.sequenceField) ? reader.readInteger(Resources.sequenceField) : null));
  }

  public toJson(): JsonObject {
    return { [Resources.idField]: this.id, ...Object.isNull(this.sequence) ? {} : { [Resources.sequenceField]: this.sequence } };
  }
}
