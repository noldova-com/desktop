/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class LayoutHandover {
  private readonly before: string;

  public readonly giver: string;
  public readonly taker: string;
  public readonly rest: JsonObject;

  private constructor(giver: string, taker: string, before: string, rest: JsonObject) {
    this.giver = giver;
    this.taker = taker;
    this.before = before;
    this.rest = rest;
  }

  public static create(giver: string, taker: string, before: JsonObject | null, rest: JsonObject): LayoutHandover {
    return new LayoutHandover(giver, taker, LayoutHandover.digest(before), rest);
  }

  public static readFrom(taker: string, layout: JsonObject | null): readonly LayoutHandover[] {
    if (Object.isNull(layout) || !Object.hasOwn(layout, Resources.handoversField))
      return [];
    try {
      return JsonReader.fromValue(layout).readObjectArray(Resources.handoversField)
        .map(t => new LayoutHandover(t.readString(Resources.windowField), taker, t.readString(Resources.beforeField), t.readObject(Resources.restField).toJson()));
    }
    catch {
      return [];
    }
  }

  public static without(layout: JsonObject | null): JsonObject | null {
    return Object.isNull(layout) ? null : Object.fromEntries(Object.entries(layout).filter(([name]) => name !== Resources.handoversField));
  }

  public isOpenAt(stored: JsonObject | null): boolean {
    return this.before === LayoutHandover.digest(stored);
  }

  public toJson(): JsonObject {
    return { [Resources.windowField]: this.giver, [Resources.beforeField]: this.before, [Resources.restField]: this.rest };
  }

  private static digest(layout: JsonObject | null): string {
    return createHash(Resources.webViewSessionDigest).update(JSON.stringify(layout)).digest(Resources.hexEncoding);
  }
}
