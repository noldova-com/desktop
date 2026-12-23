/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { WebViewDownloads } from "../enums/web-view-downloads.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewDownloadRules {
  private static readonly FIELDS: readonly string[] = [Resources.choiceField, Resources.waitsWithoutPressField, Resources.needsPermitField];
  private static readonly CHOICES: readonly WebViewDownloads[] = Object.values(WebViewDownloads);

  public readonly choice: WebViewDownloads;
  public readonly waitsWithoutPress: boolean;
  public readonly needsPermit: boolean;

  public constructor(choice: WebViewDownloads = WebViewDownloads.Refuse, waitsWithoutPress: boolean = false, needsPermit: boolean = false) {
    this.choice = choice;
    this.waitsWithoutPress = waitsWithoutPress;
    this.needsPermit = needsPermit;
  }

  public static fromJson(value: unknown, path?: string): WebViewDownloadRules {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewDownloadRules.FIELDS);
    return new WebViewDownloadRules(reader.readOneOf(Resources.choiceField, WebViewDownloadRules.CHOICES), reader.readBoolean(Resources.waitsWithoutPressField),
      reader.readBoolean(Resources.needsPermitField));
  }

  public toJson(): JsonObject {
    return { [Resources.choiceField]: this.choice, [Resources.waitsWithoutPressField]: this.waitsWithoutPress, [Resources.needsPermitField]: this.needsPermit };
  }
}
