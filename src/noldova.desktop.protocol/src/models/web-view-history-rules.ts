/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewHistoryRules {
  private static readonly FIELDS: readonly string[] = [Resources.sessionKeyField, Resources.keepsFormTextField, Resources.historyOfField];

  public readonly sessionKey: string | null;
  public readonly keepsFormText: boolean;
  public readonly historyOf: string | null;

  public constructor(sessionKey: string | null = null, keepsFormText: boolean = false, historyOf: string | null = null) {
    this.sessionKey = sessionKey;
    this.keepsFormText = keepsFormText;
    this.historyOf = historyOf;
  }

  public static fromJson(value: unknown, path?: string): WebViewHistoryRules {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewHistoryRules.FIELDS);
    return new WebViewHistoryRules(reader.readNullableString(Resources.sessionKeyField), reader.readBoolean(Resources.keepsFormTextField),
      reader.readNullableString(Resources.historyOfField));
  }

  public toJson(): JsonObject {
    return { [Resources.sessionKeyField]: this.sessionKey, [Resources.keepsFormTextField]: this.keepsFormText, [Resources.historyOfField]: this.historyOf };
  }
}
