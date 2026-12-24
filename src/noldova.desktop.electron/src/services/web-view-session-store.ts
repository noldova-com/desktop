/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import "@noldova/context.core";
import type { WebViewPane } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { WebViewSavedSession } from "../models/web-view-saved-session.js";
import { WebViewSessionFile } from "../models/web-view-session-file.js";
import { WebViewSessionKey } from "../models/web-view-session-key.js";
import { Resources } from "../resources.js";
import { FilePresence } from "./file-presence.js";
import type { ProtectedStorage } from "./protected-storage.js";

export class WebViewSessionStore {
  private readonly locateProfiles: () => string;
  private readonly storage: ProtectedStorage;
  private readonly log: (text: string) => void;
  private readonly answerLimit: number;
  private readonly ending: PromiseWithResolvers<null> = Promise.withResolvers<null>();
  private work: Promise<void> = Promise.resolve();
  private isRefusalLogged: boolean = false;
  private pending: number = 0;

  public constructor(locateProfiles: () => string, storage: ProtectedStorage, log: (text: string) => void, answerLimit: number = Resources.keyringAnswerLimit) {
    this.locateProfiles = locateProfiles;
    this.storage = storage;
    this.log = log;
    this.answerLimit = answerLimit;
  }

  public async readAsync(profileFolder: string, key: WebViewSessionKey): Promise<WebViewSavedSession | null> {
    await this.work;
    const file = WebViewSessionStore.locate(profileFolder, key);
    if (!await this.canProtectAsync() || !await FilePresence.existsAsync(file))
      return null;
    try {
      const session = WebViewSavedSession.parse(await this.storage.decryptAsync(await readFile(file)));
      return Object.isNull(session.history.currentUrl) ? null : session;
    }
    catch (error) {
      this.log(Resources.formatWebViewSessionUnread(key.module, String(error)));
      this.drop(profileFolder, key);
      return null;
    }
  }

  public async writeAsync(profileFolder: string, key: WebViewSessionKey, session: WebViewSavedSession): Promise<void> {
    await this.run(key.module, async () => {
      if (!await this.canProtectAsync())
        return;
      const limited = session.limit();
      const text = limited.format();
      const isOver = Buffer.byteLength(text) > Resources.webViewSessionByteLimit;
      if (isOver)
        this.log(Resources.formatWebViewSessionCut(key.module, Resources.webViewSessionByteLimit));
      const file = WebViewSessionStore.locate(profileFolder, key);
      const temporary = `${file}${Resources.temporarySuffix}`;
      await FolderCreation.createAsync(dirname(file));
      await writeFile(temporary, await this.storage.encryptAsync(isOver ? limited.withActiveOnly().format() : text), { mode: Resources.stagedFileMode });
      await rename(temporary, file);
      await this.trimAsync(key.module);
    });
  }

  public drop(profileFolder: string, key: WebViewSessionKey): void {
    void this.run(key.module, () => rm(WebViewSessionStore.locate(profileFolder, key), { force: true }));
  }

  public dropProfileAsync(profileFolder: string, module: string): Promise<boolean> {
    return this.run(module, () => rm(join(profileFolder, Resources.webViewSessionsFolder), Resources.webViewSessionsFolderRemoval));
  }

  public keepWindows(windows: readonly string[]): void {
    const kept = windows.map(t => WebViewSessionKey.formatWindow(t));
    this.dropWhere(t => !kept.some(u => t.startsWith(u)));
  }

  public dropWindow(window: string): void {
    const prefix = WebViewSessionKey.formatWindow(window);
    this.dropWhere(t => t.startsWith(prefix));
  }

  public keepPanes(window: string, panes: readonly WebViewPane[]): void {
    const prefix = WebViewSessionKey.formatWindow(window);
    const kept = panes.map(t => WebViewSessionKey.formatPane(window, t));
    this.dropWhere(t => t.startsWith(prefix) && !kept.some(u => t.startsWith(u)));
  }

  public settle(then: () => void): void {
    if (this.pending === 0) {
      then();
      return;
    }
    const limit = setTimeout(() => this.ending.resolve(null), this.answerLimit);
    void this.work.then(() => {
      clearTimeout(limit);
      then();
    });
  }

  private dropWhere(test: (name: string) => boolean): void {
    void this.run(Resources.webViewSessionsFolder, async () => {
      for (const file of await this.listAsync(test))
        await rm(file, { force: true });
    });
  }

  private async trimAsync(module: string): Promise<void> {
    const part = `${Resources.webViewSessionSeparator}${WebViewSessionKey.formatModule(module)}`;
    const files = await this.listAsync(t => t.includes(part));
    if (files.length <= Resources.webViewSessionLimit)
      return;
    const dated = await Promise.all(files.map(async t => new WebViewSessionFile(t, (await stat(t)).mtimeMs)));
    for (const { path } of dated.sort((a, b) => b.time - a.time).slice(Resources.webViewSessionLimit))
      await rm(path, { force: true });
  }

  private async listAsync(test: (name: string) => boolean): Promise<readonly string[]> {
    const files: string[] = [];
    const profiles = this.locateProfiles();
    for (const profile of await WebViewSessionStore.namesIn(profiles)) {
      const folder = join(profiles, profile, Resources.webViewSessionsFolder);
      files.push(...(await WebViewSessionStore.namesIn(folder)).filter(t => test(t)).map(t => join(folder, t)));
    }
    return files;
  }

  private async canProtectAsync(): Promise<boolean> {
    const isProtected = await Promise.race([this.storage.isProtectedAsync(), this.ending.promise]);
    if (isProtected === true)
      return true;
    if (!this.isRefusalLogged)
      this.log(Object.isNull(isProtected) ? Resources.webViewSessionsUnanswered : Resources.webViewSessionsUnprotected);
    this.isRefusalLogged = true;
    return false;
  }

  private run(owner: string, act: () => Promise<void>): Promise<boolean> {
    this.pending += 1;
    const done = this.work.then(act).then(() => true, (error: unknown) => {
      this.log(Resources.formatWebViewSessionFailed(owner, String(error)));
      return false;
    }).finally(() => {
      this.pending -= 1;
    });
    this.work = done.then(() => undefined);
    return done;
  }

  private static async namesIn(folder: string): Promise<readonly string[]> {
    return await FilePresence.existsAsync(folder) ? readdir(folder) : [];
  }

  private static locate(profileFolder: string, key: WebViewSessionKey): string {
    return join(profileFolder, Resources.webViewSessionsFolder, key.fileName);
  }
}
