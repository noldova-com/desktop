/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { JsonValueCheck } from "../../../src/app/models/json-value-check";

describe("JsonValueCheck", () => {
  it("takes an object of strings, finite numbers, booleans, nulls, arrays and objects, and one value at two places", () => {
    const shared = { name: "shared" };
    const object = { text: "a", count: -1.5, isOn: false, none: null, items: [1, "two", [true]], inner: { deeper: {} }, left: shared, right: shared };

    expect([JsonValueCheck.isJsonObject(object), JsonValueCheck.isJsonObject({}), JsonValueCheck.isJsonObject(Object.create(null))]).toEqual([true, true, true]);
  });

  it("refuses a value that isn't an object, or an array, as the whole value", () => {
    expect(["text", 1, null, undefined, [], new Date(0)].map(t => JsonValueCheck.isJsonObject(t))).toEqual([false, false, false, false, false, false]);
  });

  it("refuses an object holding what a copy would refuse or change: no number, an infinity, undefined, a function, a date, a map or a hole", () => {
    const holed: unknown[] = [1];
    holed[2] = 3;
    const values: unknown[] = [Number.NaN, Number.POSITIVE_INFINITY, undefined, (): number => 1, new Date(0), new Map(), holed, 1n, Symbol.iterator];

    expect(values.map(t => JsonValueCheck.isJsonObject({ value: t }))).toEqual(values.map(() => false));
  });

  it("refuses a value that holds itself", () => {
    const cycle: unknown[] = [];
    cycle.push(cycle);
    const object: Record<string, unknown> = {};
    object["self"] = { again: object };

    expect([JsonValueCheck.isJsonObject({ cycle }), JsonValueCheck.isJsonObject(object)]).toEqual([false, false]);
  });

  it("takes nesting as deep as the reader's limit and refuses one level more", () => {
    let deepest: unknown = 1;
    for (let level = 1; level < JsonReader.maximumDepth; level++)
      deepest = [deepest];
    const tooDeep = { value: [deepest] };

    expect([JsonValueCheck.isJsonObject({ value: deepest }), JsonValueCheck.isJsonObject(tooDeep)]).toEqual([true, false]);
    expect(JsonReader.toJsonValue({ value: deepest })).toEqual({ value: deepest });
    expect(() => JsonReader.toJsonValue(tooDeep)).toThrow();
  });
});
