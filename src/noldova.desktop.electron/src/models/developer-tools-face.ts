/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException, ExceptionOptions } from "@noldova/context.exceptions";
import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";

import type { IDeveloperToolsFace } from "../interfaces/i-developer-tools-face.js";
import { Resources } from "../resources.js";

export class DeveloperToolsFace implements IDeveloperToolsFace {
  public readonly family: string;
  public readonly weight: string;
  public readonly style: string;
  public readonly address: string;

  public constructor(family: string, weight: string, style: string, address: string) {
    for (const [value, name] of [[family, Resources.familyField], [weight, Resources.weightField], [style, Resources.styleField]] as const)
      if (!Resources.fontTextPattern.test(value))
        throw new ArgumentException(Resources.invalidFont, name);
    ArgumentException.throwIfNullOrWhitespace(address, Resources.addressField);

    this.family = family;
    this.weight = weight;
    this.style = style;
    this.address = address;
  }

  public static fromJson(value: unknown, path?: string): DeveloperToolsFace {
    const json = JsonReader.fromValue(value, path);
    const family = json.readString(Resources.familyField);
    const weight = json.readString(Resources.weightField);
    const style = json.readString(Resources.styleField);
    const address = json.readString(Resources.addressField);
    try {
      return new DeveloperToolsFace(family, weight, style, address);
    }
    catch (error) {
      throw new JsonException(Resources.invalidFont, json.path, new ExceptionOptions(error));
    }
  }

  public static isServedWith(address: string, page: string): boolean {
    const own = URL.parse(address);
    const shown = URL.parse(page);
    return !Object.isNull(own) && !Object.isNull(shown) && own.protocol === shown.protocol && own.host === shown.host;
  }

  public toJson(): JsonObject {
    return {
      [Resources.familyField]: this.family,
      [Resources.weightField]: this.weight,
      [Resources.styleField]: this.style,
      [Resources.addressField]: this.address
    };
  }
}
