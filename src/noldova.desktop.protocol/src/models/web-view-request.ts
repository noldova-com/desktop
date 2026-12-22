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

import { WebViewResourceType } from "../enums/web-view-resource-type.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewRequest {
  private static readonly FIELDS: readonly string[] = [
    Resources.viewIdField, Resources.urlField, Resources.resourceTypeField, Resources.pageOriginField, Resources.frameOriginField,
    Resources.isPopUpField
  ];
  private static readonly TYPES: readonly WebViewResourceType[] = Object.values(WebViewResourceType);

  public readonly viewId: string;
  public readonly url: string;
  public readonly resourceType: WebViewResourceType;
  public readonly pageOrigin: string;
  public readonly frameOrigin: string | null;
  public readonly isPopUp: boolean;

  public constructor(viewId: string, url: string, resourceType: WebViewResourceType, pageOrigin: string, frameOrigin: string | null = null, isPopUp: boolean = false) {
    ArgumentException.throwIfNullOrWhitespace(viewId, Resources.viewIdField);
    ArgumentException.throwIfNullOrWhitespace(url, Resources.urlField);
    ArgumentException.throwIfNullOrWhitespace(pageOrigin, Resources.pageOriginField);
    if (!Object.isNull(frameOrigin))
      ArgumentException.throwIfNullOrWhitespace(frameOrigin, Resources.frameOriginField);

    this.viewId = viewId;
    this.url = url;
    this.resourceType = resourceType;
    this.pageOrigin = pageOrigin;
    this.frameOrigin = frameOrigin;
    this.isPopUp = isPopUp;
  }

  public static fromJson(value: unknown, path?: string): WebViewRequest {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewRequest.FIELDS);
    return WireContract.create(reader, () => new WebViewRequest(
      reader.readString(Resources.viewIdField),
      reader.readString(Resources.urlField),
      reader.readOneOf(Resources.resourceTypeField, WebViewRequest.TYPES),
      reader.readString(Resources.pageOriginField),
      reader.hasField(Resources.frameOriginField) ? reader.readString(Resources.frameOriginField) : null,
      reader.hasField(Resources.isPopUpField) && reader.readBoolean(Resources.isPopUpField)));
  }

  public toJson(): JsonObject {
    return {
      [Resources.viewIdField]: this.viewId,
      [Resources.urlField]: this.url,
      [Resources.resourceTypeField]: this.resourceType,
      [Resources.pageOriginField]: this.pageOrigin,
      ...Object.isNull(this.frameOrigin) ? {} : { [Resources.frameOriginField]: this.frameOrigin },
      ...this.isPopUp ? { [Resources.isPopUpField]: true } : {}
    };
  }
}
