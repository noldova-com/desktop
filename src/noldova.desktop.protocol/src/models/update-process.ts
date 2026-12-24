/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class UpdateProcess {
  private static readonly FIELDS: readonly string[] = [Resources.processIdField, Resources.earliestField, Resources.latestField, Resources.roleField, Resources.nameField];

  public readonly processId: number;
  public readonly earliest: number;
  public readonly latest: number;
  public readonly role: string;
  public readonly name: string | null;

  public constructor(processId: number, earliest: number, latest: number, role: string, name: string | null = null) {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(processId, Resources.processIdField);
    if (!Number.isFinite(earliest) || !Number.isFinite(latest) || earliest > latest)
      throw new ArgumentOutOfRangeException(Resources.latestField, latest, Resources.processStartInvalid);
    ArgumentException.throwIfNullOrWhitespace(role, Resources.roleField);

    this.processId = processId;
    this.earliest = earliest;
    this.latest = latest;
    this.role = role;
    this.name = name;
  }

  public static fromJson(value: unknown, path?: string): UpdateProcess {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, UpdateProcess.FIELDS);
    return WireContract.create(reader, () => new UpdateProcess(
      reader.readInteger(Resources.processIdField),
      reader.readNumber(Resources.earliestField),
      reader.readNumber(Resources.latestField),
      reader.readString(Resources.roleField),
      reader.readOptionalString(Resources.nameField) ?? null));
  }

  public toJson(): JsonObject {
    return {
      [Resources.processIdField]: this.processId,
      [Resources.earliestField]: this.earliest,
      [Resources.latestField]: this.latest,
      [Resources.roleField]: this.role,
      ...Object.isNull(this.name) ? {} : { [Resources.nameField]: this.name }
    };
  }
}
