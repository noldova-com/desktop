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

export class WebViewDocument {
  private static readonly FIELDS: readonly string[] = [Resources.viewIdField, Resources.urlField, Resources.isPopUpField];

  public readonly viewId: string;
  public readonly url: string;
  public readonly isPopUp: boolean;

  public constructor(viewId: string, url: string, isPopUp: boolean = false) {
    ArgumentException.throwIfNullOrWhitespace(viewId, Resources.viewIdField);
    ArgumentException.throwIfNullOrWhitespace(url, Resources.urlField);

    this.viewId = viewId;
    this.url = url;
    this.isPopUp = isPopUp;
  }

  public static fromJson(value: unknown, path?: string): WebViewDocument {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewDocument.FIELDS);
    return WireContract.create(reader, () => new WebViewDocument(
      reader.readString(Resources.viewIdField),
      reader.readString(Resources.urlField),
      reader.hasField(Resources.isPopUpField) && reader.readBoolean(Resources.isPopUpField)));
  }

  public toJson(): JsonObject {
    return { [Resources.viewIdField]: this.viewId, [Resources.urlField]: this.url, ...this.isPopUp ? { [Resources.isPopUpField]: true } : {} };
  }
}
