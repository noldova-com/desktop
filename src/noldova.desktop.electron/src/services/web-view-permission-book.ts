/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";
import { WebViewChoiceFile } from "./web-view-choice-file.js";

export class WebViewPermissionBook {
  private static readonly PERMISSIONS: readonly WebViewPermission[] = Object.values(WebViewPermission);

  private readonly file: WebViewChoiceFile<WebViewSitePermission>;
  private readonly takeBackAsync: (origin: string | null, permissions: readonly WebViewPermission[]) => Promise<void>;

  public constructor(folder: string | null, module: string, log: (text: string) => void,
    takeBackAsync: (origin: string | null, permissions: readonly WebViewPermission[]) => Promise<void>) {
    this.file = new WebViewChoiceFile(folder, Resources.webViewPermissionsFile, Resources.permissionsField, (value, path) => WebViewSitePermission.fromJson(value, path), t => t.toJson(),
      t => WebViewPermissionBook.format(t.origin, t.permission), t => log(Resources.formatWebViewPermissionsUnread(module, t)), t => log(Resources.formatWebViewPermissionsUnsaved(module, t)));
    this.takeBackAsync = takeBackAsync;
  }

  public get all(): readonly WebViewSitePermission[] {
    return this.file.all;
  }

  public loadAsync(): Promise<void> {
    return this.file.loadAsync();
  }

  public find(origin: string, permission: WebViewPermission): WebViewPermissionSetting {
    return this.file.find(WebViewPermissionBook.format(origin, permission))?.setting ?? WebViewPermissionSetting.Ask;
  }

  public setAsync(choices: readonly WebViewSitePermission[]): Promise<boolean> {
    const asked = choices.filter(t => t.setting === WebViewPermissionSetting.Ask).map(t => WebViewPermissionBook.format(t.origin, t.permission));
    const saved = this.file.changeAsync(choices.filter(t => t.setting !== WebViewPermissionSetting.Ask), asked);
    const taken = choices.filter(t => t.setting !== WebViewPermissionSetting.Allow);
    return WebViewPermissionBook.whenEndedAsync(saved,
      [...new Set(taken.map(t => t.origin))].map(t => this.takeBackAsync(t, taken.filter(u => u.origin === t).map(u => u.permission))));
  }

  public clearAsync(origin: string | null = null): Promise<boolean> {
    const saved = Object.isNull(origin) ? this.file.clearAsync()
      : this.file.changeAsync([], WebViewPermissionBook.PERMISSIONS.map(t => WebViewPermissionBook.format(origin, t)));
    return WebViewPermissionBook.whenEndedAsync(saved, [this.takeBackAsync(origin, WebViewPermissionBook.PERMISSIONS)]);
  }

  private static async whenEndedAsync(saved: Promise<boolean>, ended: readonly Promise<void>[]): Promise<boolean> {
    const [isSaved] = await Promise.all([saved, ...ended]);
    return isSaved;
  }

  private static format(origin: string, permission: WebViewPermission): string {
    return `${permission} ${origin}`;
  }
}
