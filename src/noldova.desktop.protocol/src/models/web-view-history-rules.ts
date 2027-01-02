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
  private static readonly FIELDS: readonly string[] = [Resources.sessionKeyField, Resources.keepsFormTextField, Resources.historyOfField, Resources.startsFreshField,
    Resources.keepsClosedHistoryField, Resources.startAddressField, Resources.startsMutedField];

  public readonly sessionKey: string | null;
  public readonly keepsFormText: boolean;
  public readonly historyOf: string | null;
  public readonly startsFresh: boolean;
  public readonly keepsClosedHistory: boolean;
  public readonly startAddress: string | null;
  public readonly startsMuted: boolean;

  public constructor(sessionKey: string | null = null, keepsFormText: boolean = false, historyOf: string | null = null, startsFresh: boolean = false,
    keepsClosedHistory: boolean = false, startAddress: string | null = null, startsMuted: boolean = false) {
    this.sessionKey = sessionKey;
    this.keepsFormText = keepsFormText;
    this.historyOf = historyOf;
    this.startsFresh = startsFresh;
    this.keepsClosedHistory = keepsClosedHistory;
    this.startAddress = startAddress;
    this.startsMuted = startsMuted;
  }

  public static fromJson(value: unknown, path?: string): WebViewHistoryRules {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewHistoryRules.FIELDS);
    return new WebViewHistoryRules(reader.readNullableString(Resources.sessionKeyField), reader.readBoolean(Resources.keepsFormTextField),
      reader.readNullableString(Resources.historyOfField), reader.readBoolean(Resources.startsFreshField), reader.readBoolean(Resources.keepsClosedHistoryField),
      reader.readNullableString(Resources.startAddressField), reader.readBoolean(Resources.startsMutedField));
  }

  public withoutStartAddress(): WebViewHistoryRules {
    return new WebViewHistoryRules(this.sessionKey, this.keepsFormText, this.historyOf, this.startsFresh, this.keepsClosedHistory, null, this.startsMuted);
  }

  public toJson(): JsonObject {
    return { [Resources.sessionKeyField]: this.sessionKey, [Resources.keepsFormTextField]: this.keepsFormText, [Resources.historyOfField]: this.historyOf,
      [Resources.startsFreshField]: this.startsFresh, [Resources.keepsClosedHistoryField]: this.keepsClosedHistory,
      [Resources.startAddressField]: this.startAddress, [Resources.startsMutedField]: this.startsMuted };
  }
}
