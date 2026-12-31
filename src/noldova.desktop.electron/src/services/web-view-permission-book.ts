/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";

export class WebViewPermissionBook {
  private static readonly PERMISSIONS: readonly WebViewPermission[] = Object.values(WebViewPermission);

  private readonly folder: string | null;
  private readonly module: string;
  private readonly log: (text: string) => void;
  private readonly takeBackAsync: (origin: string | null, permissions: readonly WebViewPermission[]) => Promise<void>;
  private readonly choices: Map<string, WebViewSitePermission> = new Map();
  private readonly decided: Set<string> = new Set();
  private loading: Promise<void> | null = null;
  private work: Promise<unknown> = Promise.resolve();
  private isUnread: boolean = false;

  public constructor(folder: string | null, module: string, log: (text: string) => void,
    takeBackAsync: (origin: string | null, permissions: readonly WebViewPermission[]) => Promise<void>) {
    this.folder = folder;
    this.module = module;
    this.log = log;
    this.takeBackAsync = takeBackAsync;
  }

  public get all(): readonly WebViewSitePermission[] {
    return [...this.choices.values()];
  }

  public loadAsync(): Promise<void> {
    this.loading ??= this.readAsync();
    return this.loading;
  }

  public find(origin: string, permission: WebViewPermission): WebViewPermissionSetting {
    return this.choices.get(WebViewPermissionBook.format(origin, permission))?.setting ?? WebViewPermissionSetting.Ask;
  }

  public setAsync(choices: readonly WebViewSitePermission[]): Promise<boolean> {
    for (const choice of choices) {
      this.decided.add(WebViewPermissionBook.format(choice.origin, choice.permission));
      this.keep(choice);
    }
    const taken = choices.filter(t => t.setting !== WebViewPermissionSetting.Allow);
    return this.saveOnceEndedAsync([...new Set(taken.map(t => t.origin))].map(t => this.takeBackAsync(t, taken.filter(u => u.origin === t).map(u => u.permission))));
  }

  public clearAsync(origin: string | null = null): Promise<boolean> {
    if (Object.isNull(origin)) {
      this.choices.clear();
      this.isUnread = false;
      return this.saveOnceEndedAsync([this.takeBackAsync(null, WebViewPermissionBook.PERMISSIONS)]);
    }
    for (const permission of WebViewPermissionBook.PERMISSIONS) {
      const key = WebViewPermissionBook.format(origin, permission);
      this.decided.add(key);
      this.choices.delete(key);
    }
    return this.saveOnceEndedAsync([this.takeBackAsync(origin, WebViewPermissionBook.PERMISSIONS)]);
  }

  private async saveOnceEndedAsync(ended: readonly Promise<void>[]): Promise<boolean> {
    const [isSaved] = await Promise.all([this.saveAsync(), ...ended]);
    return isSaved;
  }

  private keep(choice: WebViewSitePermission): void {
    const key = WebViewPermissionBook.format(choice.origin, choice.permission);
    if (choice.setting === WebViewPermissionSetting.Ask)
      this.choices.delete(key);
    else
      this.choices.set(key, choice);
  }

  private async readAsync(): Promise<void> {
    if (Object.isNull(this.folder))
      return;
    const text = await this.readTextAsync(join(this.folder, Resources.webViewPermissionsFile));
    if (Object.isNull(text))
      return;
    try {
      const kept = JsonReader.parse(text).readObjectArray(Resources.permissionsField);
      for (const choice of kept.map(t => WebViewSitePermission.fromJson(t.toJson(), t.path)))
        if (!this.decided.has(WebViewPermissionBook.format(choice.origin, choice.permission)))
          this.keep(choice);
    }
    catch (error) {
      this.log(Resources.formatWebViewPermissionsUnread(this.module, String(error)));
    }
  }

  private async readTextAsync(file: string): Promise<string | null> {
    try {
      const text = await readFile(file, Resources.textEncoding);
      this.isUnread = false;
      return text;
    }
    catch (error) {
      this.isUnread = !ErrorCode.isOneOf(error, [Resources.missingErrorCode]);
      if (this.isUnread) {
        this.loading = null;
        this.log(Resources.formatWebViewPermissionsUnread(this.module, String(error)));
      }
      return null;
    }
  }

  private async saveReadAsync(folder: string): Promise<boolean> {
    if (this.isUnread)
      await this.loadAsync();
    if (!this.isUnread)
      await this.writeAsync(folder);
    return !this.isUnread;
  }

  private saveAsync(): Promise<boolean> {
    const folder = this.folder;
    if (Object.isNull(folder))
      return Promise.resolve(true);
    const saved = this.work.then(() => this.saveReadAsync(folder)).catch((error: unknown) => {
      this.log(Resources.formatWebViewPermissionsUnsaved(this.module, String(error)));
      return false;
    });
    this.work = saved;
    return saved;
  }

  private async writeAsync(folder: string): Promise<void> {
    const file = join(folder, Resources.webViewPermissionsFile);
    if (this.choices.size === 0) {
      await rm(file, { force: true });
      return;
    }
    const temporary = `${file}${Resources.temporarySuffix}`;
    await FolderCreation.createAsync(folder);
    await writeFile(temporary, JSON.stringify({ [Resources.permissionsField]: this.all.map(t => t.toJson()) }), { mode: Resources.stagedFileMode });
    await rename(temporary, file);
  }

  private static format(origin: string, permission: WebViewPermission): string {
    return `${permission} ${origin}`;
  }
}
