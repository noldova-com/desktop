/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewCutAddress {
  private static readonly FIELDS: readonly string[] = [Resources.urlField];

  public readonly url: string;

  public constructor(url: string) {
    ArgumentException.throwIfNullOrWhitespace(url, Resources.urlField);

    this.url = url;
  }

  public static fromJson(value: unknown, path?: string): WebViewCutAddress {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewCutAddress.FIELDS);
    return WireContract.create(reader, () => new WebViewCutAddress(reader.readString(Resources.urlField)));
  }

  public isCutOf(url: string): boolean {
    const whole = Resources.webAddressPattern.exec(url)?.groups;
    const cut = Resources.webAddressPattern.exec(this.url)?.groups;
    if (Object.isUndefined(whole) || Object.isUndefined(cut) || whole[Resources.addressGroup] !== cut[Resources.addressGroup]
      || whole[Resources.fragmentGroup] !== cut[Resources.fragmentGroup])
      return false;
    const parameters = WebViewCutAddress.readParameters(whole[Resources.queryGroup]);
    const kept = WebViewCutAddress.readParameters(cut[Resources.queryGroup]);
    const removed: string[] = [];
    let found = 0;
    for (const parameter of parameters)
      if (found < kept.length && parameter === kept[found])
        found += 1;
      else
        removed.push(parameter);
    return found === kept.length && removed.some(t => t !== String.empty);
  }

  public toJson(): JsonObject {
    return { [Resources.urlField]: this.url };
  }

  private static readParameters(query: string | undefined): readonly string[] {
    return Object.isUndefined(query) ? [] : query.split(Resources.parameterSeparator);
  }
}
