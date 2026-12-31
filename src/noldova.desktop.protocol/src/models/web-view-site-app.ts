/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { WebViewPermissionSetting } from "../enums/web-view-permission-setting.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewSiteApp {
  private static readonly FIELDS: readonly string[] = [Resources.originField, Resources.schemeField, Resources.appField, Resources.settingField];
  private static readonly SETTINGS: readonly WebViewPermissionSetting[] = Object.values(WebViewPermissionSetting);

  public readonly origin: string;
  public readonly scheme: string;
  public readonly app: string;
  public readonly setting: WebViewPermissionSetting;

  public constructor(origin: string, scheme: string, app: string, setting: WebViewPermissionSetting) {
    if (origin.length > Resources.webViewSiteOriginLimit || !URL.canParse(origin) || new URL(origin).origin !== origin)
      throw new ArgumentException(Resources.webViewSiteOriginInvalid, Resources.originField);
    if (scheme.length > Resources.webViewSiteAppNameLimit || !Resources.webViewSiteSchemePattern.test(scheme))
      throw new ArgumentException(Resources.webViewSiteSchemeInvalid, Resources.schemeField);
    if (app.length === 0 || app.length > Resources.webViewSiteAppNameLimit)
      throw new ArgumentException(Resources.webViewSiteAppInvalid, Resources.appField);

    this.origin = origin;
    this.scheme = scheme;
    this.app = app;
    this.setting = setting;
  }

  public static fromJson(value: unknown, path?: string): WebViewSiteApp {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewSiteApp.FIELDS);
    return WireContract.create(reader, () => new WebViewSiteApp(
      reader.readString(Resources.originField),
      reader.readString(Resources.schemeField),
      reader.readString(Resources.appField),
      reader.readOneOf(Resources.settingField, WebViewSiteApp.SETTINGS)));
  }

  public toJson(): JsonObject {
    return { [Resources.originField]: this.origin, [Resources.schemeField]: this.scheme, [Resources.appField]: this.app, [Resources.settingField]: this.setting };
  }
}
