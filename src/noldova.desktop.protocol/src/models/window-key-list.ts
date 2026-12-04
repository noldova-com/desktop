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

export class WindowKeyList {
  private static readonly FIELDS: readonly string[] = [Resources.keysField];

  public readonly keys: readonly string[];

  public constructor(keys: readonly string[]) {
    const invalid = keys.find(t => t.trim().length === 0 || t.length > Resources.maximumWindowKeyLength);
    if (!Object.isUndefined(invalid))
      throw new ArgumentOutOfRangeException(Resources.keysField, invalid, Resources.windowKeyInvalid);

    this.keys = [...new Set(keys)];
  }

  public static fromJson(value: unknown, path?: string): WindowKeyList {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WindowKeyList.FIELDS);
    return WireContract.create(reader, () => new WindowKeyList(reader.readStringArray(Resources.keysField)));
  }

  public toJson(): JsonObject {
    return { [Resources.keysField]: [...this.keys] };
  }
}
