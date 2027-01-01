/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class UpdateSaved {
  private static readonly FIELDS: readonly string[] = [Resources.processIdField, Resources.problemsField, Resources.updateField];

  public readonly processId: number;
  public readonly problems: readonly string[];
  public readonly update: number | null;

  public constructor(processId: number, problems: readonly string[], update: number | null = null) {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(processId, Resources.processIdField);
    if (problems.length > Resources.maximumUpdateProblems)
      throw new ArgumentOutOfRangeException(Resources.problemsField, problems.length);
    for (const problem of problems) {
      ArgumentException.throwIfNullOrWhitespace(problem, Resources.problemsField);
      if (problem.length > Resources.maximumUpdateProblemLength)
        throw new ArgumentOutOfRangeException(Resources.problemsField, problem.length);
    }
    if (!Object.isNull(update))
      ArgumentOutOfRangeException.throwIfNotPositiveInteger(update, Resources.updateField);

    this.processId = processId;
    this.problems = [...problems];
    this.update = update;
  }

  public static fromJson(value: unknown, path?: string): UpdateSaved {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, UpdateSaved.FIELDS);
    return WireContract.create(reader, () => new UpdateSaved(
      reader.readInteger(Resources.processIdField),
      reader.readStringArray(Resources.problemsField),
      reader.hasField(Resources.updateField) ? reader.readInteger(Resources.updateField) : null));
  }

  public toJson(): JsonObject {
    const fields = { [Resources.processIdField]: this.processId, [Resources.problemsField]: [...this.problems] };
    return Object.isNull(this.update) ? fields : { ...fields, [Resources.updateField]: this.update };
  }
}
