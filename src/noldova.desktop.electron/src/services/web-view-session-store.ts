/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Dirent } from "node:fs";
import { readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import "@noldova/context.core";
import type { WebViewPane } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { WebViewSessionsLockedException } from "../exceptions/web-view-sessions-locked.exception.js";
import { WebViewSavedSession } from "../models/web-view-saved-session.js";
import { WebViewSessionFile } from "../models/web-view-session-file.js";
import { WebViewSessionKey } from "../models/web-view-session-key.js";
import type { WebViewSessionRemoval } from "../models/web-view-session-removal.js";
import { Resources } from "../resources.js";
import { FilePresence } from "./file-presence.js";
import type { ProtectedStorage } from "./protected-storage.js";

export class WebViewSessionStore {
  private readonly locateProfiles: () => string;
  private readonly storage: ProtectedStorage;
  private readonly log: (text: string) => void;
  private readonly unread: Set<string> = new Set();
  private readonly asleep: Map<string, WebViewSavedSession> = new Map();
  private readonly unsaved: Set<string> = new Set();
  private readonly open: Map<string, ReadonlySet<string> | null> = new Map();
  private readonly arriving: Set<string> = new Set();
  private readonly savedSinceDrop: Map<string, Set<string>> = new Map();
  private hasWindows: boolean = false;
  private work: Promise<void> = Promise.resolve();
  private isRefusalLogged: boolean = false;
  private pending: number = 0;

  public constructor(locateProfiles: () => string, storage: ProtectedStorage, log: (text: string) => void) {
    this.locateProfiles = locateProfiles;
    this.storage = storage;
    this.log = log;
  }

  public async readAsync(profileFolder: string, key: WebViewSessionKey): Promise<WebViewSavedSession | null> {
    await this.work;
    const file = WebViewSessionStore.locate(profileFolder, key);
    const asleep = this.asleep.get(file);
    if (!Object.isUndefined(asleep)) {
      this.asleep.delete(file);
      return asleep;
    }
    if (this.isLeftover(file)) {
      const pane = WebViewSessionKey.paneOf(basename(file));
      await this.run(key.module, () => this.dropLeftoversAsync(t => t === pane));
      return null;
    }
    const canProtect = await this.canProtectAsync();
    if (await FilePresence.isMissingAsync(file))
      return null;
    this.unread.add(file);
    const sealed = canProtect ? await this.readSealedAsync(file, key.module) : null;
    if (Object.isNull(sealed))
      return null;
    this.unread.delete(file);
    try {
      const session = WebViewSavedSession.parse(await this.storage.decryptAsync(sealed));
      return Object.isNull(session.history.currentUrl) ? null : session;
    }
    catch (error) {
      this.log(Resources.formatWebViewSessionUnread(key.module, String(error)));
      this.drop(profileFolder, key);
      return null;
    }
  }

  public async writeAsync(profileFolder: string, key: WebViewSessionKey, session: WebViewSavedSession): Promise<void> {
    const file = WebViewSessionStore.locate(profileFolder, key);
    await this.run(key.module, async () => {
      this.unsaved.add(file);
      const isSaved = await this.saveAsync(profileFolder, key, session);
      if (isSaved)
        this.asleep.delete(file);
      if (isSaved || await this.keepsNothingAsync(file))
        this.unsaved.delete(file);
    });
  }

  public async writeAsleepAsync(profileFolder: string, key: WebViewSessionKey, session: WebViewSavedSession): Promise<void> {
    const file = WebViewSessionStore.locate(profileFolder, key);
    await this.run(key.module, async () => {
      this.asleep.set(file, session.limit());
      this.unsaved.delete(file);
      if (await this.saveAsync(profileFolder, key, session))
        this.asleep.delete(file);
    });
  }

  public drop(profileFolder: string, key: WebViewSessionKey): void {
    const file = WebViewSessionStore.locate(profileFolder, key);
    void this.run(key.module, () => {
      this.forgetAsleep(t => t === file);
      return rm(file, { force: true });
    });
  }

  public dropProfileAsync(profileFolder: string, module: string): Promise<boolean> {
    const folder = join(profileFolder, Resources.webViewSessionsFolder);
    return this.run(module, () => {
      this.forgetAsleep(t => dirname(t) === folder);
      return rm(folder, Resources.webViewSessionsFolderRemoval);
    });
  }

  public removeAsync(profileFolder: string, module: string, removal: WebViewSessionRemoval): Promise<boolean> {
    return this.run(module, async () => {
      const folder = join(profileFolder, Resources.webViewSessionsFolder);
      this.removeFromAsleep(folder, removal);
      const names = await WebViewSessionStore.namesIn(folder);
      const halves = names.filter(t => t.endsWith(Resources.temporarySuffix));
      const isLocked = halves.length < names.length && !await this.canProtectAsync();
      const failures: unknown[] = isLocked ? [new WebViewSessionsLockedException()] : [];
      for (const name of isLocked ? halves : names)
        await this.removeFromAsync(join(folder, name), !halves.includes(name), removal).catch((error: unknown) => failures.push(error));
      if (failures.length > 0)
        throw failures[0];
    });
  }

  public keepWindows(windows: readonly string[]): void {
    const kept = new Set(windows.map(t => WebViewSessionKey.formatWindow(t)));
    for (const window of [...this.open.keys()].filter(t => !kept.has(t)))
      this.open.delete(window);
    for (const window of kept)
      this.open.set(window, this.open.get(window) ?? null);
    this.hasWindows = true;
    void this.dropWhere(t => !kept.has(WebViewSessionKey.windowOf(t)));
  }

  public dropWindow(window: string): void {
    const prefix = WebViewSessionKey.formatWindow(window);
    this.open.delete(prefix);
    for (const pane of [...this.arriving].filter(t => t.startsWith(prefix)))
      this.arriving.delete(pane);
    void this.dropWhere(t => t.startsWith(prefix));
  }

  public keepPanes(window: string, panes: readonly WebViewPane[]): void {
    const prefix = WebViewSessionKey.formatWindow(window);
    const kept = new Set(panes.map(t => WebViewSessionKey.formatPane(window, t)));
    this.open.set(prefix, kept);
    for (const pane of kept)
      this.arriving.delete(pane);
    const arriving = new Set(this.arriving);
    void this.dropWhere(t => t.startsWith(prefix) && !kept.has(WebViewSessionKey.paneOf(t)) && !arriving.has(WebViewSessionKey.paneOf(t)));
  }

  public async copyPanesAsync(from: string, to: string, panes: readonly WebViewPane[], filesWithPage: readonly string[] = []): Promise<boolean> {
    const places = new Map(panes.map(t => [WebViewSessionKey.formatPane(from, t), WebViewSessionKey.formatPane(to, t)]));
    const taken = new Set(places.values());
    const open = this.open.get(WebViewSessionKey.formatWindow(to));
    if ([...taken].some(t => this.arriving.has(t) || open?.has(t) === true))
      return false;
    for (const pane of taken)
      this.arriving.add(pane);
    let isFree = false;
    let isWhole = false;
    const isDone = await this.run(Resources.webViewSessionsFolder, async () => {
      await this.dropLeftoversAsync(t => places.has(t) || taken.has(t));
      isFree = !await this.hasSessionsAsync(t => taken.has(WebViewSessionKey.paneOf(t))) && [...taken].every(t => this.arriving.has(t));
      isWhole = isFree && await this.copyAsync(places, filesWithPage);
    });
    if (isDone && isWhole)
      return true;
    if (isFree)
      await this.dropCopiesAsync(to, panes);
    for (const pane of taken)
      this.arriving.delete(pane);
    return false;
  }

  public dropCopiesAsync(window: string, panes: readonly WebViewPane[]): Promise<boolean> {
    return this.dropPanesAsync(window, panes.filter(t => this.arriving.has(WebViewSessionKey.formatPane(window, t))));
  }

  public dropPanesAsync(window: string, panes: readonly WebViewPane[]): Promise<boolean> {
    const taken = new Set(panes.map(t => WebViewSessionKey.formatPane(window, t)));
    for (const pane of taken)
      this.arriving.delete(pane);
    return this.run(Resources.webViewSessionsFolder, () => {
      this.forgetAsleep(t => taken.has(WebViewSessionKey.paneOf(basename(t))));
      for (const pane of taken)
        this.savedSinceDrop.set(pane, new Set());
      return this.dropLeftoversAsync(t => taken.has(t));
    });
  }

  public settle(then: () => void): void {
    if (this.pending === 0)
      then();
    else
      void this.work.then(then);
  }

  public static locate(profileFolder: string, key: WebViewSessionKey): string {
    return join(profileFolder, Resources.webViewSessionsFolder, key.fileName);
  }

  private async saveAsync(profileFolder: string, key: WebViewSessionKey, session: WebViewSavedSession): Promise<boolean> {
    const file = WebViewSessionStore.locate(profileFolder, key);
    const limited = session.limit();
    const kept = limited.cut();
    if (!await this.keepAsync(file, kept))
      return false;
    if (kept !== limited)
      this.log(Resources.formatWebViewSessionCut(key.module, Resources.webViewSessionByteLimit));
    if (!this.isOpen(key.fileName))
      await this.trimAsync(key.module).catch((error: unknown) => this.log(Resources.formatWebViewSessionFailed(key.module, String(error))));
    return true;
  }

  private async keepAsync(file: string, session: WebViewSavedSession): Promise<boolean> {
    if (!await this.canProtectAsync() || await this.isUnreadAsync(file))
      return false;
    await FolderCreation.createAsync(dirname(file));
    await this.replaceAsync(file, session.format());
    this.savedSinceDrop.get(WebViewSessionKey.paneOf(basename(file)))?.add(file);
    return true;
  }

  private forgetAsleep(test: (file: string) => boolean): void {
    for (const file of [...this.asleep.keys(), ...this.unsaved].filter(t => test(t))) {
      this.asleep.delete(file);
      this.unsaved.delete(file);
    }
  }

  private removeFromAsleep(folder: string, removal: WebViewSessionRemoval): void {
    for (const [file, session] of [...this.asleep].filter(([t]) => dirname(t) === folder)) {
      const rest = session.without(removal);
      if (Object.isNull(rest))
        this.asleep.delete(file);
      else
        this.asleep.set(file, rest);
    }
  }

  private async removeFromAsync(file: string, canRead: boolean, removal: WebViewSessionRemoval): Promise<void> {
    const text = canRead ? await readFile(file).then(t => this.storage.decryptAsync(t)).catch(() => null) : null;
    const rest = Object.isNull(text) ? null : WebViewSessionStore.restOf(text, removal);
    if (Object.isNull(rest))
      await rm(file, { force: true });
    else if (rest !== text)
      await this.replaceAsync(file, rest);
  }

  private async replaceAsync(file: string, text: string): Promise<void> {
    const temporary = `${file}${Resources.temporarySuffix}`;
    await writeFile(temporary, await this.storage.encryptAsync(text), { mode: Resources.stagedFileMode });
    await rename(temporary, file);
  }

  private async hasSessionsAsync(test: (name: string) => boolean): Promise<boolean> {
    return [...this.asleep.keys()].some(t => test(basename(t))) || (await this.listAsync(test)).length > 0;
  }

  private async copyAsync(places: ReadonlyMap<string, string>, filesWithPage: readonly string[]): Promise<boolean> {
    const isLeft = (name: string): boolean => places.has(WebViewSessionKey.paneOf(name)) && !name.endsWith(Resources.temporarySuffix);
    const placeOf = (file: string): string => {
      const pane = WebViewSessionKey.paneOf(basename(file));
      return join(dirname(file), `${String(places.get(pane))}${basename(file).slice(pane.length)}`);
    };
    if ([...this.unsaved].some(t => isLeft(basename(t)))) {
      this.log(Resources.webViewCopyNotSaved);
      return false;
    }
    for (const [file, session] of [...this.asleep].filter(([t]) => isLeft(basename(t))))
      if (await this.keepAsync(file, session.cut()))
        this.asleep.delete(file);
      else if (await this.keepsNothingAsync(file))
        this.asleep.set(placeOf(file), session);
      else {
        this.log(Resources.webViewCopyNotSaved);
        return false;
      }
    for (const file of await this.listAsync(isLeft))
      await writeFile(placeOf(file), await readFile(file), { mode: Resources.stagedFileMode, flush: true });
    const held = await Promise.all(filesWithPage.map(t => this.holdsPageAsync(placeOf(t))));
    if (held.includes(false))
      this.log(Resources.webViewCopyWithoutPage);
    return !held.includes(false);
  }

  private async holdsPageAsync(file: string): Promise<boolean> {
    try {
      const session = this.asleep.get(file) ?? WebViewSavedSession.parse(await this.storage.decryptAsync(await readFile(file)));
      return session.holdsPage;
    }
    catch {
      return false;
    }
  }

  private dropWhere(test: (name: string) => boolean): Promise<boolean> {
    return this.run(Resources.webViewSessionsFolder, async () => {
      this.forgetAsleep(t => test(basename(t)));
      for (const file of await this.listAsync(test))
        await rm(file, { force: true });
    });
  }

  private isLeftover(file: string): boolean {
    return this.savedSinceDrop.get(WebViewSessionKey.paneOf(basename(file)))?.has(file) === false;
  }

  private async dropLeftoversAsync(test: (pane: string) => boolean): Promise<void> {
    const panes = new Set([...this.savedSinceDrop.keys()].filter(t => test(t)));
    if (panes.size === 0)
      return;
    for (const file of await this.listAsync(t => panes.has(WebViewSessionKey.paneOf(t))))
      if (this.isLeftover(file))
        await rm(file, { force: true });
    for (const pane of panes)
      this.savedSinceDrop.delete(pane);
  }

  private isOpen(name: string): boolean {
    if (this.arriving.has(WebViewSessionKey.paneOf(name)))
      return true;
    const panes = this.open.get(WebViewSessionKey.windowOf(name));
    if (Object.isUndefined(panes))
      return !this.hasWindows;
    return Object.isNull(panes) || panes.has(WebViewSessionKey.paneOf(name));
  }

  private async trimAsync(module: string): Promise<void> {
    const part = `${Resources.webViewSessionSeparator}${WebViewSessionKey.formatModule(module)}`;
    const files = await this.listAsync(t => t.includes(part) && !this.isOpen(t));
    if (files.length <= Resources.webViewSessionLimit)
      return;
    const dated = await Promise.all(files.map(async t => new WebViewSessionFile(t, (await stat(t)).mtimeMs)));
    for (const { path } of dated.sort((a, b) => b.time - a.time).slice(Resources.webViewSessionLimit))
      await rm(path, { force: true });
  }

  private async listAsync(test: (name: string) => boolean): Promise<readonly string[]> {
    const files: string[] = [];
    const profiles = this.locateProfiles();
    for (const profile of (await WebViewSessionStore.entriesIn(profiles)).filter(t => !t.isFile()).map(t => t.name)) {
      const folder = join(profiles, profile, Resources.webViewSessionsFolder);
      files.push(...(await WebViewSessionStore.namesIn(folder)).filter(t => test(t)).map(t => join(folder, t)));
    }
    return files;
  }

  private async readSealedAsync(file: string, module: string): Promise<Buffer | null> {
    try {
      return await readFile(file);
    }
    catch (error) {
      this.log(Resources.formatWebViewSessionLeft(module, String(error)));
      return null;
    }
  }

  private async isUnreadAsync(file: string): Promise<boolean> {
    if (!this.unread.has(file))
      return false;
    if (!await FilePresence.isMissingAsync(file))
      return true;
    this.unread.delete(file);
    return false;
  }

  private async keepsNothingAsync(file: string): Promise<boolean> {
    return await this.storage.isUnprotectedInTimeAsync() && await FilePresence.isMissingAsync(file);
  }

  private async canProtectAsync(): Promise<boolean> {
    if (await this.storage.isProtectedInTimeAsync())
      return true;
    if (!this.isRefusalLogged)
      this.log(Resources.webViewSessionsUnprotected);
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

  private static restOf(text: string, removal: WebViewSessionRemoval): string | null {
    try {
      return WebViewSavedSession.parse(text).without(removal)?.format() ?? null;
    }
    catch {
      return null;
    }
  }

  private static async namesIn(folder: string): Promise<readonly string[]> {
    return (await WebViewSessionStore.entriesIn(folder)).map(t => t.name);
  }

  private static async entriesIn(folder: string): Promise<readonly Dirent[]> {
    try {
      return await readdir(folder, { withFileTypes: true });
    }
    catch (error) {
      if (FilePresence.isMissing(error))
        return [];
      throw error;
    }
  }
}
