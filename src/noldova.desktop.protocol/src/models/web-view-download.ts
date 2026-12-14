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

import { WebViewDownloadState } from "../enums/web-view-download-state.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewDownload {
  private static readonly FIELDS: readonly string[] = [Resources.idField, Resources.viewField, Resources.addressField, Resources.nameField, Resources.pathField,
    Resources.typeField, Resources.receivedField, Resources.totalField, Resources.canResumeField, Resources.stateField, Resources.reasonField];
  private static readonly STATES: readonly WebViewDownloadState[] = Object.values(WebViewDownloadState);

  public readonly id: string;
  public readonly view: string;
  public readonly address: string;
  public readonly name: string;
  public readonly path: string | null;
  public readonly type: string;
  public readonly received: number;
  public readonly total: number;
  public readonly canResume: boolean;
  public readonly state: WebViewDownloadState;
  public readonly reason: string | null;

  public constructor(id: string, view: string, address: string, name: string, path: string | null, type: string, received: number, total: number, canResume: boolean,
    state: WebViewDownloadState, reason: string | null = null) {
    if (String.isNullOrWhitespace(id))
      throw new ArgumentException(Resources.webViewDownloadIdInvalid, Resources.idField);
    if (String.isNullOrWhitespace(view))
      throw new ArgumentException(Resources.webViewIdInvalid, Resources.viewField);
    if (String.isNullOrWhitespace(name))
      throw new ArgumentException(Resources.webViewDownloadNameInvalid, Resources.nameField);
    if (!WebViewDownload.isCount(received) || !WebViewDownload.isCount(total))
      throw new ArgumentException(Resources.webViewDownloadBytesInvalid, Resources.receivedField);
    if ((state === WebViewDownloadState.Failed) === Object.isNull(reason))
      throw new ArgumentException(Resources.webViewDownloadReasonInvalid, Resources.reasonField);
    if (state === WebViewDownloadState.Completed && Object.isNull(path))
      throw new ArgumentException(Resources.webViewDownloadPathInvalid, Resources.pathField);

    this.id = id;
    this.view = view;
    this.address = address;
    this.name = name;
    this.path = path;
    this.type = type;
    this.received = received;
    this.total = total;
    this.canResume = canResume;
    this.state = state;
    this.reason = reason;
  }

  public get isActive(): boolean {
    return this.state === WebViewDownloadState.Progressing || this.state === WebViewDownloadState.Paused;
  }

  public static fromJson(value: unknown, path?: string): WebViewDownload {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewDownload.FIELDS);
    return WireContract.create(reader, () => new WebViewDownload(
      reader.readString(Resources.idField),
      reader.readString(Resources.viewField),
      reader.readString(Resources.addressField),
      reader.readString(Resources.nameField),
      reader.hasField(Resources.pathField) ? reader.readString(Resources.pathField) : null,
      reader.readString(Resources.typeField),
      reader.readInteger(Resources.receivedField),
      reader.readInteger(Resources.totalField),
      reader.readBoolean(Resources.canResumeField),
      reader.readOneOf(Resources.stateField, WebViewDownload.STATES),
      reader.hasField(Resources.reasonField) ? reader.readString(Resources.reasonField) : null));
  }

  public toJson(): JsonObject {
    return {
      [Resources.idField]: this.id,
      [Resources.viewField]: this.view,
      [Resources.addressField]: this.address,
      [Resources.nameField]: this.name,
      ...Object.isNull(this.path) ? {} : { [Resources.pathField]: this.path },
      [Resources.typeField]: this.type,
      [Resources.receivedField]: this.received,
      [Resources.totalField]: this.total,
      [Resources.canResumeField]: this.canResume,
      [Resources.stateField]: this.state,
      ...Object.isNull(this.reason) ? {} : { [Resources.reasonField]: this.reason }
    };
  }

  private static isCount(value: number): boolean {
    return Number.isSafeInteger(value) && value >= 0;
  }
}
