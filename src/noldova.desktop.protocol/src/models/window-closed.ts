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

export class WindowClosed {
  private static readonly FIELDS: readonly string[] = [Resources.windowField, Resources.windowKeyField, Resources.isForgottenField];

  public readonly window: number;
  public readonly windowKey: string | null;
  public readonly isForgotten: boolean;

  public constructor(window: number, windowKey: string | null = null, isForgotten: boolean = false) {
    if (!Number.isInteger(window) || window <= 0)
      throw new ArgumentOutOfRangeException(Resources.windowField, window, Resources.windowInvalid);
    if (!Object.isNull(windowKey) && (windowKey.trim().length === 0 || windowKey.length > Resources.maximumWindowKeyLength))
      throw new ArgumentOutOfRangeException(Resources.windowKeyField, windowKey, Resources.windowKeyInvalid);

    this.window = window;
    this.windowKey = windowKey;
    this.isForgotten = isForgotten;
  }

  public static fromJson(value: unknown, path?: string): WindowClosed {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WindowClosed.FIELDS);
    return WireContract.create(reader, () => new WindowClosed(
      reader.readInteger(Resources.windowField),
      reader.hasField(Resources.windowKeyField) ? reader.readString(Resources.windowKeyField) : null,
      reader.hasField(Resources.isForgottenField) ? reader.readBoolean(Resources.isForgottenField) : false));
  }

  public toJson(): JsonObject {
    return {
      [Resources.windowField]: this.window,
      ...Object.isNull(this.windowKey) ? {} : { [Resources.windowKeyField]: this.windowKey },
      ...this.isForgotten ? { [Resources.isForgottenField]: true } : {}
    };
  }
}
