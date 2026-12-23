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

export class WebViewFilterDeclaration {
  private static readonly FIELDS: readonly string[] = [Resources.requestsField, Resources.injectField, Resources.filteredPagesField];

  public readonly requests: boolean;
  public readonly inject: boolean;
  public readonly pages: boolean;

  public constructor(requests: boolean, inject: boolean = false, pages: boolean = false) {
    if (!requests && !inject && !pages)
      throw new ArgumentException(Resources.webViewFilterEmpty, Resources.requestsField);

    this.requests = requests;
    this.inject = inject;
    this.pages = pages;
  }

  public static fromJson(value: unknown, path?: string): WebViewFilterDeclaration {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewFilterDeclaration.FIELDS);
    return WireContract.create(reader, () => new WebViewFilterDeclaration(
      reader.hasField(Resources.requestsField) ? reader.readBoolean(Resources.requestsField) : false,
      reader.hasField(Resources.injectField) ? reader.readBoolean(Resources.injectField) : false,
      reader.hasField(Resources.filteredPagesField) ? reader.readBoolean(Resources.filteredPagesField) : false));
  }

  public toJson(): JsonObject {
    return {
      ...this.requests ? { [Resources.requestsField]: true } : {},
      ...this.inject ? { [Resources.injectField]: true } : {},
      ...this.pages ? { [Resources.filteredPagesField]: true } : {}
    };
  }
}
