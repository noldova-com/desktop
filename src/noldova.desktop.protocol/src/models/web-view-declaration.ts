/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader, type JsonObject } from "@noldova/context.json";

import { WebViewPermission } from "../enums/web-view-permission.js";
import { Resources } from "../resources.js";
import type { IKeyStroke } from "../interfaces/i-key-stroke.js";
import { WireContract } from "../services/wire-contract.js";
import { WebViewBrowser } from "./web-view-browser.js";
import { WebViewFilterDeclaration } from "./web-view-filter-declaration.js";
import { WebViewKey } from "./web-view-key.js";
import { WebViewMethod } from "./web-view-method.js";
import { WebViewPrivacyDeclaration } from "./web-view-privacy-declaration.js";
import { WebViewWatchedKey } from "./web-view-watched-key.js";

export class WebViewDeclaration {
  private static readonly FIELDS: readonly string[] = [Resources.methodsField, Resources.eventsField, Resources.keysField, Resources.newWindowsField, Resources.loadingKeysField,
    Resources.watchedKeysField, Resources.filterField, Resources.webViewPrivacyField, Resources.popUpsField, Resources.browserField, Resources.fileUploadsField, Resources.permissionsField,
    Resources.historyField, Resources.videoButtonField, Resources.securityKeysField, Resources.savedPageProfileField, Resources.magnifyField,
    Resources.appLinksField, Resources.signInsField];
  private static readonly PERMISSIONS: readonly WebViewPermission[] = Object.values(WebViewPermission);

  public readonly methods: readonly WebViewMethod[];
  public readonly events: readonly string[];
  public readonly keys: readonly WebViewKey[];
  public readonly newWindows: boolean;
  public readonly loadingKeys: readonly WebViewKey[];
  public readonly watchedKeys: readonly WebViewWatchedKey[];
  public readonly filter: WebViewFilterDeclaration | null;
  public readonly privacy: WebViewPrivacyDeclaration | null;
  public readonly popUps: boolean;
  public readonly browser: WebViewBrowser | null;
  public readonly fileUploads: boolean;
  public readonly permissions: readonly WebViewPermission[];
  public readonly history: boolean;
  public readonly videoButton: boolean;
  public readonly securityKeys: boolean;
  public readonly savedPageProfile: string | null;
  public readonly hasInvalidSavedPageProfile: boolean;
  public readonly magnify: boolean;
  public readonly appLinks: boolean;
  public readonly signIns: boolean;

  public constructor(methods: readonly WebViewMethod[] = [], events: readonly string[] = [], keys: readonly WebViewKey[] = [], newWindows: boolean = false,
    loadingKeys: readonly WebViewKey[] = [], watchedKeys: readonly WebViewWatchedKey[] = [],
    filter: WebViewFilterDeclaration | null = null, privacy: WebViewPrivacyDeclaration | null = null, popUps: boolean = false,
    browser: WebViewBrowser | null = null, fileUploads: boolean = false, permissions: readonly WebViewPermission[] = [],
    history: boolean = false, videoButton: boolean = false, securityKeys: boolean = false, savedPageProfile: string | null = null,
    magnify: boolean = true, appLinks: boolean = false, signIns: boolean = false) {
    if (new Set(methods.map(t => t.name)).size !== methods.length)
      throw new ArgumentException(Resources.webViewNamesRepeated, Resources.methodsField);
    if (events.some(t => !Resources.webViewMethodPattern.test(t)))
      throw new ArgumentException(Resources.webViewMethodNameInvalid, Resources.eventsField);
    if (new Set(events).size !== events.length)
      throw new ArgumentException(Resources.webViewNamesRepeated, Resources.eventsField);
    if (keys.some(t => t.isLoadingKey) || !WebViewDeclaration.areDistinct(keys))
      throw new ArgumentException(Resources.webViewKeysRepeated, Resources.keysField);
    if (!WebViewDeclaration.areDistinct([...keys, ...loadingKeys]))
      throw new ArgumentException(Resources.webViewKeysRepeated, Resources.loadingKeysField);
    if (!WebViewDeclaration.areDistinctWatched(watchedKeys, [...keys, ...loadingKeys]))
      throw new ArgumentException(Resources.webViewWatchedKeysRepeated, Resources.watchedKeysField);
    if (new Set(permissions).size !== permissions.length)
      throw new ArgumentException(Resources.webViewPermissionsRepeated, Resources.permissionsField);

    this.methods = [...methods];
    this.events = [...events];
    this.keys = [...keys];
    this.newWindows = newWindows;
    this.loadingKeys = [...loadingKeys];
    this.watchedKeys = [...watchedKeys];
    this.filter = filter;
    this.privacy = privacy;
    this.popUps = popUps;
    this.browser = browser;
    this.fileUploads = fileUploads;
    this.permissions = [...permissions];
    this.history = history;
    this.videoButton = videoButton;
    this.securityKeys = securityKeys;
    this.hasInvalidSavedPageProfile = !Object.isNull(savedPageProfile) && !Resources.profileKeyPattern.test(savedPageProfile);
    this.magnify = magnify;
    this.appLinks = appLinks;
    this.signIns = signIns;
    this.savedPageProfile = this.hasInvalidSavedPageProfile ? null : savedPageProfile;
  }

  public static fromJson(value: unknown, path?: string): WebViewDeclaration {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewDeclaration.FIELDS);
    const profile = reader.hasField(Resources.savedPageProfileField) ? reader.readValue(Resources.savedPageProfileField) : undefined;
    return WireContract.create(reader, () => new WebViewDeclaration(
      reader.hasField(Resources.methodsField) ? reader.readObjectArray(Resources.methodsField).map(t => WebViewMethod.fromJson(t.toJson(), t.path)) : [],
      reader.hasField(Resources.eventsField) ? reader.readStringArray(Resources.eventsField) : [],
      reader.hasField(Resources.keysField) ? reader.readObjectArray(Resources.keysField).map(t => WebViewKey.fromJson(t.toJson(), t.path)) : [],
      reader.hasField(Resources.newWindowsField) ? reader.readBoolean(Resources.newWindowsField) : false,
      reader.hasField(Resources.loadingKeysField) ? reader.readObjectArray(Resources.loadingKeysField).map(t => WebViewKey.fromJson(t.toJson(), t.path, true)) : [],
      reader.hasField(Resources.watchedKeysField) ? reader.readObjectArray(Resources.watchedKeysField).map(t => WebViewWatchedKey.fromJson(t.toJson(), t.path)) : [],
      reader.hasField(Resources.filterField) ? WebViewFilterDeclaration.fromJson(reader.readValue(Resources.filterField), Resources.formatFieldPath(reader.path, Resources.filterField)) : null,
      reader.hasField(Resources.webViewPrivacyField) ? WebViewPrivacyDeclaration.fromJson(reader.readValue(Resources.webViewPrivacyField), Resources.formatFieldPath(reader.path, Resources.webViewPrivacyField)) : null,
      reader.hasField(Resources.popUpsField) ? reader.readBoolean(Resources.popUpsField) : false,
      reader.hasField(Resources.browserField) ? WebViewBrowser.fromJson(reader.readValue(Resources.browserField), Resources.formatFieldPath(reader.path, Resources.browserField)) : null,
      reader.hasField(Resources.fileUploadsField) ? reader.readBoolean(Resources.fileUploadsField) : false,
      reader.hasField(Resources.permissionsField) ? WebViewDeclaration.readPermissions(reader) : [],
      reader.hasField(Resources.historyField) ? reader.readBoolean(Resources.historyField) : false,
      reader.hasField(Resources.videoButtonField) ? reader.readBoolean(Resources.videoButtonField) : false,
      reader.hasField(Resources.securityKeysField) ? reader.readBoolean(Resources.securityKeysField) : false,
      Object.isUndefined(profile) ? null : Object.isString(profile) ? profile : String.empty,
      reader.hasField(Resources.magnifyField) ? reader.readBoolean(Resources.magnifyField) : true,
      reader.hasField(Resources.appLinksField) ? reader.readBoolean(Resources.appLinksField) : false,
      reader.hasField(Resources.signInsField) ? reader.readBoolean(Resources.signInsField) : false));
  }

  public allows(method: string, parameters: unknown): boolean {
    return this.methods.find(t => t.name === method)?.allows(parameters) ?? false;
  }

  public allowsEvent(method: string): boolean {
    return this.events.includes(method);
  }

  public findKey(stroke: IKeyStroke, platform: string, isLoading: boolean = false): string | null {
    return [...this.keys, ...isLoading ? this.loadingKeys : []].find(t => t.matches(stroke, platform))?.name ?? null;
  }

  public findWatchedKey(stroke: IKeyStroke, platform: string): WebViewWatchedKey | null {
    const watched = this.watchedKeys.find(t => t.matches(stroke, platform));
    return Object.isUndefined(watched) ? null : watched;
  }

  public toJson(): JsonObject {
    return {
      [Resources.methodsField]: this.methods.map(t => t.toJson()),
      [Resources.eventsField]: [...this.events],
      [Resources.keysField]: this.keys.map(t => t.toJson()),
      ...this.newWindows ? { [Resources.newWindowsField]: true } : {},
      ...this.loadingKeys.length > 0 ? { [Resources.loadingKeysField]: this.loadingKeys.map(t => t.toJson()) } : {},
      ...this.watchedKeys.length > 0 ? { [Resources.watchedKeysField]: this.watchedKeys.map(t => t.toJson()) } : {},
      ...Object.isNull(this.filter) ? {} : { [Resources.filterField]: this.filter.toJson() },
      ...Object.isNull(this.privacy) ? {} : { [Resources.webViewPrivacyField]: this.privacy.toJson() },
      ...this.popUps ? { [Resources.popUpsField]: true } : {},
      ...Object.isNull(this.browser) ? {} : { [Resources.browserField]: this.browser.toJson() },
      ...this.fileUploads ? { [Resources.fileUploadsField]: true } : {},
      ...this.permissions.length > 0 ? { [Resources.permissionsField]: [...this.permissions] } : {},
      ...this.history ? { [Resources.historyField]: true } : {},
      ...this.videoButton ? { [Resources.videoButtonField]: true } : {},
      ...this.securityKeys ? { [Resources.securityKeysField]: true } : {},
      ...Object.isNull(this.savedPageProfile) ? {} : { [Resources.savedPageProfileField]: this.savedPageProfile },
      ...this.magnify ? {} : { [Resources.magnifyField]: false },
      ...this.appLinks ? { [Resources.appLinksField]: true } : {},
      ...this.signIns ? { [Resources.signInsField]: true } : {}
    };
  }

  private static readPermissions(reader: JsonReader): readonly WebViewPermission[] {
    return reader.readStringArray(Resources.permissionsField).map((name, index) => {
      const permission = WebViewDeclaration.PERMISSIONS.find(t => t === name);
      if (Object.isUndefined(permission))
        throw new JsonException(Resources.webViewPermissionUnknown, `${Resources.formatFieldPath(reader.path, Resources.permissionsField)}[${index}]`);
      return permission;
    });
  }

  private static areDistinct(keys: readonly WebViewKey[]): boolean {
    return keys.length <= Resources.webViewKeysLimit && new Set(keys.map(t => t.name)).size === keys.length && WebViewDeclaration.hasDistinctKeys(keys);
  }

  private static areDistinctWatched(watched: readonly WebViewWatchedKey[], taken: readonly WebViewKey[]): boolean {
    const names = [...watched, ...taken].map(t => t.name);
    return watched.length <= Resources.webViewWatchedKeysLimit && new Set(names).size === names.length
      && watched.every((t, index) => [Resources.standardPlatform, Resources.macPlatform].every(u => !t.overlaps([...watched.slice(0, index).flatMap(v => v.keys),
        ...taken.flatMap(v => v.keysOn(u))], u)));
  }

  private static hasDistinctKeys(keys: readonly WebViewKey[]): boolean {
    return [Resources.standardPlatform, Resources.macPlatform].every(t => {
      const chords = keys.flatMap(u => u.keysOn(t));
      return chords.every((u, index) => chords.findIndex(v => v.isSameOn(u, t)) === index);
    });
  }
}
