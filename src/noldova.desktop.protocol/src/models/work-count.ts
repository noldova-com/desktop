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
import { WorkKind } from "./work-kind.js";

export class WorkCount {
  public readonly kind: WorkKind;
  public readonly count: number;

  public constructor(kind: WorkKind, count: number) {
    if (!Number.isSafeInteger(count) || count < 1)
      throw new ArgumentException(Resources.workCountInvalid, Resources.countField);

    this.kind = kind;
    this.count = count;
  }

  public static fromJson(value: unknown, path?: string): WorkCount {
    const reader = JsonReader.fromValue(value, path);
    const kind = reader.readObject(Resources.kindField);
    return WireContract.create(reader, () => new WorkCount(WorkKind.fromJson(kind.toJson(), kind.path), reader.readInteger(Resources.countField)));
  }

  public toJson(): JsonObject {
    return { [Resources.kindField]: this.kind.toJson(), [Resources.countField]: this.count };
  }
}
