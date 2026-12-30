/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { WebViewHistory } from "../models/web-view-history.js";
import { WebViewSavedSession } from "../models/web-view-saved-session.js";
import { WebViewStateSearch } from "../models/web-view-state-search.js";
import { Resources } from "../resources.js";
import type { WebViewSessionRecord } from "./web-view-session-record.js";

export class WebViewSessionKeeper {
  private readonly record: WebViewSessionRecord | null;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly readsAhead: boolean;
  private readonly abort: AbortController = new AbortController();
  private readonly search: WebViewStateSearch = new WebViewStateSearch();
  private cleared: ReadonlySet<string> = new Set();
  private revisited: ReadonlySet<string> = new Set();
  private bars: readonly ((address: string) => boolean)[] = [];
  private last: string = String.empty;
  private shown: WebViewSavedSession | null;
  private isWaiting: boolean = false;
  private isChangedAgain: boolean = false;
  private saveCount: number = 0;

  private initial: WebViewSavedSession | null;
  public readonly fileBinding: string | null;
  public readonly keepsFormText: boolean;

  public constructor(record: WebViewSessionRecord | null, saved: WebViewSavedSession | null, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>,
    keepsFormText: boolean = !Object.isNull(record), readsAhead: boolean = keepsFormText, fileBinding: string | null = null) {
    this.fileBinding = fileBinding;
    this.record = record;
    this.initial = saved;
    this.shown = saved;
    this.waitAsync = waitAsync;
    this.keepsFormText = keepsFormText;
    this.readsAhead = readsAhead;
  }

  public get saved(): WebViewSavedSession | null {
    return this.initial;
  }

  public get name(): string | null {
    return Object.isNull(this.record) ? null : this.record.name;
  }

  public get file(): string | null {
    return Object.isNull(this.record) ? null : this.record.file;
  }

  public noteChange(readAsync: () => Promise<WebViewSavedSession | null>): void {
    if (!this.readsAhead || this.abort.signal.aborted)
      return;
    if (this.isWaiting) {
      this.isChangedAgain = true;
      return;
    }
    this.isWaiting = true;
    void this.waitAsync(Resources.webViewSessionSaveInterval, this.abort.signal).then(() => true, () => false).then(async isDue => {
      const isChangedAgain = this.isChangedAgain;
      this.isWaiting = false;
      this.isChangedAgain = false;
      if (!isDue)
        return;
      const saves = this.saveCount;
      const read = await readAsync();
      if (saves === this.saveCount)
        this.save(read);
      if (isChangedAgain)
        this.noteChange(readAsync);
    });
  }

  public saveLast(history: WebViewHistory | null): void {
    this.save(Object.isNull(history) ? null : new WebViewSavedSession(history, null));
  }

  public async sleepAsync(read: WebViewSavedSession): Promise<void> {
    if (this.abort.signal.aborted)
      return;
    const saving = this.saveNowAsync(read);
    this.stop();
    await saving;
  }

  public async saveNowAsync(read: WebViewSavedSession, needsPage: boolean = false): Promise<boolean> {
    if (Object.isNull(this.record) || this.abort.signal.aborted)
      return !needsPage;
    this.saveCount += 1;
    this.last = String.empty;
    const kept = this.withKnownScroll(read).after(this.cleared, this.revisited, this.search);
    if (Object.isNull(kept))
      this.record.drop();
    else
      await this.record.writeAsleepAsync(kept);
    return !needsPage || kept?.holdsPage === true;
  }

  public keepsPage(read: WebViewSavedSession): boolean {
    return read.after(this.cleared, this.revisited, this.search)?.limit().cut().holdsPage === true;
  }

  public copy(session: WebViewSavedSession): WebViewSavedSession | null {
    const known = this.withKnownScroll(session);
    const rest = (this.keepsFormText ? known : known.withoutStates()).after(this.cleared, this.revisited, this.search);
    return Object.isNull(rest) ? null : rest.limit().cut();
  }

  public copyLast(history: WebViewHistory | null): WebViewSavedSession | null {
    if (!Object.isNull(history))
      return this.copy(new WebViewSavedSession(history, null));
    return this.readsAhead && !Object.isNull(this.shown) ? this.copy(this.shown) : null;
  }

  public clear(addresses: readonly string[], marks: readonly Buffer[] = [], bars: (address: string) => boolean = () => true): void {
    this.initial = this.initial?.withoutFiles() ?? null;
    this.bars = [...this.bars, bars];
    this.search.add(marks);
    this.bar(addresses);
    this.shown = this.shown?.after(new Set(this.shown.history.entries.map(t => t.url).filter(t => bars(t))), new Set(), new WebViewStateSearch(marks)) ?? null;
    this.last = String.empty;
  }

  public noteVisit(address: string, isNewDocument: boolean = true): void {
    if (isNewDocument)
      this.bars = [];
    else if (this.bars.some(t => t(address))) {
      this.bar([address]);
      return;
    }
    if (!this.cleared.has(address))
      return;
    this.cleared = new Set([...this.cleared].filter(t => t !== address));
    this.revisited = new Set([...this.revisited, address]);
  }

  public stop(): void {
    this.abort.abort();
  }

  public drop(): void {
    this.stop();
    if (!Object.isNull(this.record))
      this.record.drop();
  }

  private bar(addresses: readonly string[]): void {
    this.cleared = new Set([...this.cleared, ...addresses]);
    this.revisited = new Set([...this.revisited].filter(t => !this.cleared.has(t)));
  }

  private save(read: WebViewSavedSession | null): void {
    if (Object.isNull(read) || this.abort.signal.aborted)
      return;
    const session = this.withKnownScroll(read);
    this.shown = session;
    if (Object.isNull(this.record))
      return;
    const kept = session.after(this.cleared, this.revisited, this.search);
    const text = Object.isNull(kept) ? String.empty : kept.format();
    if (Object.isNull(kept) || text === this.last)
      return;
    this.last = text;
    this.record.write(kept);
  }

  private withKnownScroll(session: WebViewSavedSession): WebViewSavedSession {
    const shown = this.shown;
    return Object.isNull(session.scroll) && !Object.isNull(shown) && shown.history.currentUrl === session.history.currentUrl
      ? new WebViewSavedSession(session.history, shown.scroll) : session;
  }
}
