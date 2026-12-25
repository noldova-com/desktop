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
import { WebViewPermission } from "../enums/web-view-permission.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewSitePermission {
  private static readonly FIELDS: readonly string[] = [Resources.originField, Resources.permissionField, Resources.settingField];
  private static readonly PERMISSIONS: readonly WebViewPermission[] = Object.values(WebViewPermission);
  private static readonly SETTINGS: readonly WebViewPermissionSetting[] = Object.values(WebViewPermissionSetting);

  public readonly origin: string;
  public readonly permission: WebViewPermission;
  public readonly setting: WebViewPermissionSetting;

  public constructor(origin: string, permission: WebViewPermission, setting: WebViewPermissionSetting) {
    if (origin.length > Resources.webViewSiteOriginLimit || !URL.canParse(origin) || new URL(origin).origin !== origin)
      throw new ArgumentException(Resources.webViewSiteOriginInvalid, Resources.originField);

    this.origin = origin;
    this.permission = permission;
    this.setting = setting;
  }

  public static fromJson(value: unknown, path?: string): WebViewSitePermission {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewSitePermission.FIELDS);
    return WireContract.create(reader, () => new WebViewSitePermission(
      reader.readString(Resources.originField),
      reader.readOneOf(Resources.permissionField, WebViewSitePermission.PERMISSIONS),
      reader.readOneOf(Resources.settingField, WebViewSitePermission.SETTINGS)));
  }

  public toJson(): JsonObject {
    return { [Resources.originField]: this.origin, [Resources.permissionField]: this.permission, [Resources.settingField]: this.setting };
  }
}
