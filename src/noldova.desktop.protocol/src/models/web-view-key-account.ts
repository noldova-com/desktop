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

export class WebViewKeyAccount {
  private static readonly FIELDS: readonly string[] = [Resources.idField, Resources.nameField];

  public readonly id: string;
  public readonly name: string;

  public constructor(id: string, name: string) {
    if (String.isNullOrWhitespace(id))
      throw new ArgumentException(Resources.webViewKeyAccountInvalid, Resources.idField);
    if (name.length > Resources.webViewKeyAccountNameLimit)
      throw new ArgumentException(Resources.webViewKeyAccountInvalid, Resources.nameField);

    this.id = id;
    this.name = name;
  }

  public static fromJson(value: unknown, path?: string): WebViewKeyAccount {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewKeyAccount.FIELDS);
    return WireContract.create(reader, () => new WebViewKeyAccount(reader.readString(Resources.idField), reader.readString(Resources.nameField)));
  }

  public toJson(): JsonObject {
    return { [Resources.idField]: this.id, [Resources.nameField]: this.name };
  }
}
