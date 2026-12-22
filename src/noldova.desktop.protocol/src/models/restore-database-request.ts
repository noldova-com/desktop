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

import { StopPolicy } from "../enums/stop-policy.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class RestoreDatabaseRequest {
  private static readonly FIELDS: readonly string[] = [Resources.moduleField, Resources.backupMadeAtField, Resources.policyField];
  private static readonly POLICIES: readonly StopPolicy[] = Object.values(StopPolicy);

  public readonly module: string;
  public readonly backupMadeAt: string;
  public readonly policy: StopPolicy;

  public constructor(module: string, backupMadeAt: string, policy: StopPolicy) {
    ArgumentException.throwIfNullOrWhitespace(module, Resources.moduleField);
    if (Number.isNaN(Date.parse(backupMadeAt)))
      throw new ArgumentException(Resources.backupMadeAtInvalid, Resources.backupMadeAtField);
    this.module = module;
    this.backupMadeAt = backupMadeAt;
    this.policy = policy;
  }

  public static fromJson(value: unknown, path?: string): RestoreDatabaseRequest {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, RestoreDatabaseRequest.FIELDS);
    return WireContract.create(reader, () => new RestoreDatabaseRequest(
      reader.readString(Resources.moduleField),
      reader.readString(Resources.backupMadeAtField),
      reader.readOneOf(Resources.policyField, RestoreDatabaseRequest.POLICIES)));
  }

  public toJson(): JsonObject {
    return { [Resources.moduleField]: this.module, [Resources.backupMadeAtField]: this.backupMadeAt, [Resources.policyField]: this.policy };
  }
}
