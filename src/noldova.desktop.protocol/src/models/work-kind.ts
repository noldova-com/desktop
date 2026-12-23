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

export class WorkKind {
  public static readonly task: WorkKind = new WorkKind(Resources.taskKindOne, Resources.taskKindMany);

  public readonly one: string;
  public readonly many: string;

  public constructor(one: string, many: string) {
    ArgumentException.throwIfNullOrWhitespace(one, Resources.oneField);
    ArgumentException.throwIfNullOrWhitespace(many, Resources.manyField);

    this.one = one;
    this.many = many;
  }

  public static fromJson(value: unknown, path?: string): WorkKind {
    const reader = JsonReader.fromValue(value, path);
    return WireContract.create(reader, () => new WorkKind(reader.readString(Resources.oneField), reader.readString(Resources.manyField)));
  }

  public isSameAs(other: WorkKind): boolean {
    return this.one === other.one && this.many === other.many;
  }

  public toJson(): JsonObject {
    return { [Resources.oneField]: this.one, [Resources.manyField]: this.many };
  }
}
