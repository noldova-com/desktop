/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

export class JsonValueCheck {
  public static isJsonObject(value: unknown): value is JsonObject {
    return JsonValueCheck.isRecord(value) && JsonValueCheck.isWithin(value, new Set());
  }

  private static isWithin(value: unknown, ancestors: Set<object>): boolean {
    if (Object.isNull(value) || Object.isString(value) || Object.isBoolean(value))
      return true;
    if (Object.isNumber(value))
      return Number.isFinite(value);
    if (!Array.isArray(value) && !JsonValueCheck.isRecord(value))
      return false;
    if (ancestors.has(value) || ancestors.size === JsonReader.maximumDepth)
      return false;
    ancestors.add(value);
    const isJson = Array.isArray(value) ? JsonValueCheck.areItemsJson(value, ancestors) : JsonValueCheck.areMembersJson(value, ancestors);
    ancestors.delete(value);
    return isJson;
  }

  private static areItemsJson(items: readonly unknown[], ancestors: Set<object>): boolean {
    for (let index = 0; index < items.length; index++)
      if (!Object.hasOwn(items, index) || !JsonValueCheck.isWithin(items[index], ancestors))
        return false;
    return true;
  }

  private static areMembersJson(members: Readonly<Record<string, unknown>>, ancestors: Set<object>): boolean {
    for (const key of Object.keys(members))
      if (!JsonValueCheck.isWithin(members[key], ancestors))
        return false;
    return true;
  }

  private static isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    return Object.isPlainObject(value);
  }
}
