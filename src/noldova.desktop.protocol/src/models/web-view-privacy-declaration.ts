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

export class WebViewPrivacyDeclaration {
  private static readonly FIELDS: readonly string[] = [Resources.webViewSettingsField, Resources.partitionConnectionsField, Resources.scriptField, Resources.siteUseField];

  public readonly settings: boolean;
  public readonly partitionConnections: boolean;
  public readonly script: boolean;
  public readonly siteUse: boolean;

  public constructor(settings: boolean, partitionConnections: boolean = false, script: boolean = false, siteUse: boolean = false) {
    if (!settings && !partitionConnections && !siteUse)
      throw new ArgumentException(Resources.webViewPrivacyEmpty, Resources.webViewSettingsField);
    if (script && !settings)
      throw new ArgumentException(Resources.webViewPrivacyScriptAlone, Resources.scriptField);

    this.settings = settings;
    this.partitionConnections = partitionConnections;
    this.script = script;
    this.siteUse = siteUse;
  }

  public static fromJson(value: unknown, path?: string): WebViewPrivacyDeclaration {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewPrivacyDeclaration.FIELDS);
    return WireContract.create(reader, () => new WebViewPrivacyDeclaration(
      reader.hasField(Resources.webViewSettingsField) ? reader.readBoolean(Resources.webViewSettingsField) : false,
      reader.hasField(Resources.partitionConnectionsField) ? reader.readBoolean(Resources.partitionConnectionsField) : false,
      reader.hasField(Resources.scriptField) ? reader.readBoolean(Resources.scriptField) : false,
      reader.hasField(Resources.siteUseField) ? reader.readBoolean(Resources.siteUseField) : false));
  }

  public toJson(): JsonObject {
    return {
      ...this.settings ? { [Resources.webViewSettingsField]: true } : {},
      ...this.partitionConnections ? { [Resources.partitionConnectionsField]: true } : {},
      ...this.script ? { [Resources.scriptField]: true } : {},
      ...this.siteUse ? { [Resources.siteUseField]: true } : {}
    };
  }
}
