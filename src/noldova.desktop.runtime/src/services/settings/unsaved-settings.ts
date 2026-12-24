/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { KeyText, NotificationPost, NotificationSeverity, type QualifiedName, type SettingDefinition, type SettingKey, ShellNotifications } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";
import type { NotificationCenter } from "../notifications/notification-center.js";

export class UnsavedSettings {
  private readonly notifications: NotificationCenter;
  private readonly platform: string;
  private readonly names: Map<string, string> = new Map();
  private readonly failed: Map<string, SettingKey> = new Map();
  private notice: string = String.empty;

  public constructor(notifications: NotificationCenter, platform: string) {
    this.notifications = notifications;
    this.platform = platform;
  }

  public get unread(): readonly SettingKey[] {
    return this.notifications.find(this.notice)?.isRead === false ? [...this.failed.values()] : [];
  }

  public add(definition: SettingDefinition, key: SettingKey): void {
    this.failed.set(UnsavedSettings.identify(key), key);
    this.tell([key], () => definition);
  }

  public tell(keys: readonly SettingKey[], define: (name: QualifiedName) => SettingDefinition): void {
    if (keys.length === 0)
      return;
    for (const key of keys) {
      const definition = define(key.name);
      this.names.set(UnsavedSettings.identify(key), Resources.formatUnsavedSetting(KeyText.format(definition.title, this.platform), definition.page));
    }
    this.notice = this.notifications.post(this.describe());
  }

  public remove(key: SettingKey): void {
    this.failed.delete(UnsavedSettings.identify(key));
    if (!this.names.delete(UnsavedSettings.identify(key)))
      return;
    if (this.names.size === 0)
      this.notifications.dismiss(this.notice);
    else
      this.notifications.update(this.notice, this.describe());
  }

  private static identify(key: SettingKey): string {
    return JSON.stringify(key.toJson());
  }

  private describe(): NotificationPost {
    const names = [...new Set(this.names.values())];
    return new NotificationPost(ShellNotifications.settingNotSaved, Resources.settingsUnsavedKey, names.length > 1 ? Resources.settingsUnsavedTitle : Resources.settingUnsavedTitle,
      Resources.formatSettingsUnsavedText(names), NotificationSeverity.Error, null, [], null);
  }
}
