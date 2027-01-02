/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject, type JsonValue } from "@noldova/context.json";

import { WebViewAction } from "../enums/web-view-action.js";
import { WebViewDataKind } from "../enums/web-view-data-kind.js";
import { WebViewDownloadPermit } from "../enums/web-view-download-permit.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { WebViewPrivacy } from "./web-view-privacy.js";

export class WebViewCommand {
  private static readonly FIELDS: readonly string[] = [Resources.callField, Resources.moduleField, Resources.actionField, Resources.viewField, Resources.valueField];
  private static readonly SEND_FIELDS: readonly string[] = [Resources.methodField, Resources.paramsField, Resources.timeoutField];
  private static readonly ACTIONS: readonly WebViewAction[] = Object.values(WebViewAction);
  private static readonly DATA_KINDS: readonly WebViewDataKind[] = Object.values(WebViewDataKind);
  private static readonly KEPT_FIELDS: readonly string[] = [Resources.hostsField, Resources.addressesField];
  private static readonly PERMITS: readonly WebViewDownloadPermit[] = Object.values(WebViewDownloadPermit);
  private static readonly WITHOUT_VIEW: readonly WebViewAction[] = [WebViewAction.List, WebViewAction.ClearProfile, WebViewAction.SetPrivacy, WebViewAction.ClearSiteData, WebViewAction.FindStoredSites,
    WebViewAction.RemoveKeptEntries];

  public readonly call: number;
  public readonly module: string;
  public readonly action: WebViewAction;
  public readonly view: string | null;
  public readonly value: JsonValue;

  public constructor(call: number, module: string, action: WebViewAction, view: string | null = null, value: JsonValue = null) {
    if (!Number.isSafeInteger(call) || call <= 0)
      throw new ArgumentException(Resources.webViewCallInvalid, Resources.callField);
    if (!Resources.ownerPattern.test(module) || module === Resources.shellOwner)
      throw new ArgumentException(Resources.webViewModuleInvalid, Resources.moduleField);
    if (WebViewCommand.WITHOUT_VIEW.includes(action) !== Object.isNull(view) || (!Object.isNull(view) && String.isNullOrWhitespace(view)))
      throw new ArgumentException(Resources.webViewIdInvalid, Resources.viewField);
    if (!WebViewCommand.hasValue(action, value))
      throw new ArgumentException(Resources.formatWebViewValueInvalid(action), Resources.valueField);

    this.call = call;
    this.module = module;
    this.action = action;
    this.view = view;
    this.value = value;
  }

  public static fromJson(value: unknown, path?: string): WebViewCommand {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewCommand.FIELDS);
    return WireContract.create(reader, () => new WebViewCommand(
      reader.readInteger(Resources.callField),
      reader.readString(Resources.moduleField),
      reader.readOneOf(Resources.actionField, WebViewCommand.ACTIONS),
      reader.hasField(Resources.viewField) ? reader.readString(Resources.viewField) : null,
      reader.hasField(Resources.valueField) ? reader.readValue(Resources.valueField) : null));
  }

  public toJson(): JsonObject {
    return {
      [Resources.callField]: this.call,
      [Resources.moduleField]: this.module,
      [Resources.actionField]: this.action,
      ...Object.isNull(this.view) ? {} : { [Resources.viewField]: this.view },
      ...Object.isNull(this.value) ? {} : { [Resources.valueField]: this.value }
    };
  }

  private static hasValue(action: WebViewAction, value: JsonValue): boolean {
    switch (action) {
      case WebViewAction.Navigate:
        return Object.isString(value) && value.length > 0 && value.length <= Resources.webViewAddressLimit;
      case WebViewAction.SetAllowedOrigins:
      case WebViewAction.SetPublicNavigation:
        return WebViewCommand.isList(value) || Object.isPlainObject(value) && Object.keys(value).length === 2
          && WebViewCommand.isList(Reflect.get(value, Resources.originsField)) && WebViewCommand.isList(Reflect.get(value, Resources.networkSitesField));
      case WebViewAction.ClearProfile:
        return Object.isString(value) ? Resources.profileKeyPattern.test(value) : WebViewCommand.isOfProfile(value, Resources.kindsField, t => WebViewCommand.isKinds(t));
      case WebViewAction.Send:
        return WebViewCommand.isSend(value);
      case WebViewAction.SetControlled:
      case WebViewAction.SetFiltered:
        return Object.isBoolean(value);
      case WebViewAction.SetDownloads:
        return WebViewCommand.PERMITS.some(t => t === value);
      case WebViewAction.SetPrivacy:
        return WebViewCommand.isOfProfile(value, Resources.webViewPrivacyField, t => WebViewCommand.isPrivacy(t));
      case WebViewAction.ClearSiteData:
        return WebViewCommand.isOfProfile(value, Resources.originField, t => Object.isString(t) && WebViewCommand.isOrigin(t));
      case WebViewAction.FindStoredSites:
        return WebViewCommand.isOfProfile(value, Resources.originsField, t => WebViewCommand.isOrigins(t));
      case WebViewAction.RemoveKeptEntries:
        return Object.isString(value) ? Resources.profileKeyPattern.test(value) : WebViewCommand.isOfProfile(value, Resources.entriesField, t => WebViewCommand.isKeptEntries(t));
      default:
        return Object.isNull(value);
    }
  }

  private static isList(value: unknown): boolean {
    return Array.isArray(value) && value.every(t => Object.isString(t) && !String.isNullOrWhitespace(t));
  }

  private static isOfProfile(value: JsonValue, field: string, fits: (value: unknown) => boolean): boolean {
    if (!Object.isPlainObject(value) || Object.keys(value).some(t => t !== Resources.profileKeyField && t !== field))
      return false;
    const key: unknown = Reflect.get(value, Resources.profileKeyField);
    return Object.isString(key) && Resources.profileKeyPattern.test(key) && fits(Reflect.get(value, field));
  }

  private static isKinds(value: unknown): boolean {
    return Array.isArray(value) && value.length > 0 && new Set(value).size === value.length && value.every(t => WebViewCommand.DATA_KINDS.some(u => u === t));
  }

  private static isKeptEntries(value: unknown): boolean {
    if (!Object.isPlainObject(value) || Object.keys(value).some(t => !WebViewCommand.KEPT_FIELDS.includes(t)))
      return false;
    const hosts = WebViewCommand.readList(value, Resources.hostsField);
    const addresses = WebViewCommand.readList(value, Resources.addressesField);
    if (!Array.isArray(hosts) || !Array.isArray(addresses))
      return false;
    const count = hosts.length + addresses.length;
    return count > 0 && count <= Resources.webViewKeptEntriesLimit && hosts.every(t => Object.isString(t) && WebViewCommand.isHost(t))
      && addresses.every(t => Object.isString(t) && t.length <= Resources.webViewAddressLimit
        && (Resources.webViewKeptAddressPattern.test(t) || Resources.savedPageDisplayPattern.test(t)));
  }

  private static readList(value: object, field: string): unknown {
    return Reflect.has(value, field) ? Reflect.get(value, field) : [];
  }

  private static isHost(value: string): boolean {
    return Resources.webViewKeptHostPrefixes.some(t => URL.canParse(`${t}${value}`) && new URL(`${t}${value}`).host === value);
  }

  private static isOrigins(value: unknown): boolean {
    return Array.isArray(value) && value.length > 0 && value.length <= Resources.webViewStoredSitesLimit && value.every(t => Object.isString(t) && WebViewCommand.isOrigin(t));
  }

  private static isOrigin(value: string): boolean {
    const match = Resources.webViewOriginPattern.exec(value);
    return !Object.isNull(match) && Number(match[1] ?? 0) <= Resources.webViewPortLimit && !Resources.webViewDefaultPortPattern.test(value);
  }

  private static isPrivacy(value: unknown): boolean {
    try {
      WebViewPrivacy.fromJson(value);
      return true;
    }
    catch {
      return false;
    }
  }

  private static isSend(value: JsonValue): boolean {
    if (!Object.isPlainObject(value))
      return false;
    const send = JsonReader.fromValue(value).toJson();
    if (Object.keys(send).some(t => !WebViewCommand.SEND_FIELDS.includes(t)))
      return false;
    const params = send[Resources.paramsField];
    const timeout = send[Resources.timeoutField];
    return Object.isString(send[Resources.methodField]) && Object.isPlainObject(params)
      && Number.isSafeInteger(timeout) && Number(timeout) > 0 && Number(timeout) <= Resources.webViewTimeoutLimit;
  }
}
