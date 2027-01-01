/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";
import { WebViewBookFile } from "./web-view-book-file.js";

export class WebViewPermissionBook {
  private static readonly PERMISSIONS: readonly WebViewPermission[] = Object.values(WebViewPermission);

  private readonly file: WebViewBookFile;
  private readonly takeBackAsync: (origin: string | null, permissions: readonly WebViewPermission[]) => Promise<void>;
  private readonly choices: Map<string, WebViewSitePermission> = new Map();
  private readonly decided: Set<string> = new Set();

  public constructor(folder: string | null, module: string, log: (text: string) => void,
    takeBackAsync: (origin: string | null, permissions: readonly WebViewPermission[]) => Promise<void>) {
    this.file = new WebViewBookFile(Object.isNull(folder) ? null : join(folder, Resources.webViewPermissionsFile), t => this.take(t), () => this.format(),
      t => log(Resources.formatWebViewPermissionsUnread(module, String(t))), t => log(Resources.formatWebViewPermissionsUnsaved(module, String(t))));
    this.takeBackAsync = takeBackAsync;
  }

  public get all(): readonly WebViewSitePermission[] {
    return [...this.choices.values()];
  }

  public loadAsync(): Promise<void> {
    return this.file.loadAsync();
  }

  public find(origin: string, permission: WebViewPermission): WebViewPermissionSetting {
    return this.choices.get(WebViewPermissionBook.formatKey(origin, permission))?.setting ?? WebViewPermissionSetting.Ask;
  }

  public knows(origin: string, permission: WebViewPermission): boolean {
    return this.file.isKnown || this.decided.has(WebViewPermissionBook.formatKey(origin, permission));
  }

  public setAsync(choices: readonly WebViewSitePermission[]): Promise<boolean> {
    for (const choice of choices) {
      this.decided.add(WebViewPermissionBook.formatKey(choice.origin, choice.permission));
      this.keep(choice);
    }
    const taken = choices.filter(t => t.setting !== WebViewPermissionSetting.Allow);
    return this.saveOnceEndedAsync([...new Set(taken.map(t => t.origin))].map(t => this.takeBackAsync(t, taken.filter(u => u.origin === t).map(u => u.permission))));
  }

  public clearAsync(origin: string | null = null): Promise<boolean> {
    if (Object.isNull(origin)) {
      this.choices.clear();
      this.file.replace();
      return this.saveOnceEndedAsync([this.takeBackAsync(null, WebViewPermissionBook.PERMISSIONS)]);
    }
    for (const permission of WebViewPermissionBook.PERMISSIONS) {
      const key = WebViewPermissionBook.formatKey(origin, permission);
      this.decided.add(key);
      this.choices.delete(key);
    }
    return this.saveOnceEndedAsync([this.takeBackAsync(origin, WebViewPermissionBook.PERMISSIONS)]);
  }

  private async saveOnceEndedAsync(ended: readonly Promise<void>[]): Promise<boolean> {
    const [isSaved] = await Promise.all([this.file.saveAsync(), ...ended]);
    return isSaved;
  }

  private keep(choice: WebViewSitePermission): void {
    const key = WebViewPermissionBook.formatKey(choice.origin, choice.permission);
    if (choice.setting === WebViewPermissionSetting.Ask)
      this.choices.delete(key);
    else
      this.choices.set(key, choice);
  }

  private take(text: string): void {
    const kept = JsonReader.parse(text).readObjectArray(Resources.permissionsField);
    for (const choice of kept.map(t => WebViewSitePermission.fromJson(t.toJson(), t.path)))
      if (!this.decided.has(WebViewPermissionBook.formatKey(choice.origin, choice.permission)))
        this.keep(choice);
  }

  private format(): string | null {
    return this.choices.size === 0 ? null : JSON.stringify({ [Resources.permissionsField]: this.all.map(t => t.toJson()) });
  }

  private static formatKey(origin: string, permission: WebViewPermission): string {
    return `${permission} ${origin}`;
  }
}
