/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject, type JsonValue } from "@noldova/context.json";
import { SettingKind, type SettingDefinition } from "@noldova/desktop.protocol";

import { SettingValueInvalidException } from "../../exceptions/setting-value-invalid.exception.js";

export class SettingEdit {
  public static apply(definition: SettingDefinition, base: JsonValue, value: JsonValue, current: JsonValue): JsonValue {
    if (definition.type.accepts(base)) {
      if (definition.type.kind === SettingKind.KeyBindings)
        return SettingEdit.bindings(JsonReader.fromValue(base).toJson(), JsonReader.fromValue(value).toJson(), JsonReader.fromValue(current).toJson());
      if (Array.isArray(base) && Array.isArray(value) && Array.isArray(current)) {
        if (definition.type.kind === SettingKind.List)
          return SettingEdit.list(definition.name.text, base, value, current);
        if (definition.type.kind === SettingKind.Modules || definition.type.kind === SettingKind.Languages)
          return SettingEdit.selection(base, value, current);
      }
    }
    throw new SettingValueInvalidException(definition.name.text);
  }

  private static bindings(base: JsonObject, value: JsonObject, current: JsonObject): JsonObject {
    const result = new Map(Object.entries(current));
    for (const name of Object.keys(base))
      if (!Object.hasOwn(value, name))
        result.delete(name);
    for (const [name, key] of Object.entries(value))
      if (base[name] !== key)
        result.set(name, key);
    return Object.fromEntries(result);
  }

  private static selection(base: readonly JsonValue[], value: readonly JsonValue[], current: readonly JsonValue[]): readonly JsonValue[] {
    const original = new Set(base);
    const stored = new Set(current);
    const result = new Set(value.filter(item => !original.has(item) || stored.has(item)));
    for (const item of current)
      if (!original.has(item))
        result.add(item);
    return [...result];
  }

  private static list(name: string, base: readonly JsonValue[], value: readonly JsonValue[], current: readonly JsonValue[]): readonly JsonValue[] {
    const index = base.findIndex((item, position) => item !== value[position]);
    if (index < 0 && value.length === base.length)
      return current;
    if (index < 0 && value.length === base.length + 1)
      return [...current, ...value.slice(base.length)];

    const removed = value.length === base.length - 1;
    const tail = value.slice(removed ? index : index + 1);
    if (index < 0 || (!removed && value.length !== base.length) || base.slice(index + 1).some((item, offset) => item !== tail[offset]))
      throw new SettingValueInvalidException(name);

    let found = -1;
    for (const [position, item] of current.entries())
      if (item === base[index] && (found < 0 || Math.abs(position - index) < Math.abs(found - index)))
        found = position;
    if (found < 0)
      throw new SettingValueInvalidException(name);
    const result = [...current];
    result.splice(found, 1, ...value.slice(index, removed ? index : index + 1));
    return result;
  }
}
