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
import { Resources } from "../resources.js";
import type { WebViewSessionRecord } from "./web-view-session-record.js";

export class WebViewSessionKeeper {
  private readonly record: WebViewSessionRecord | null;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly abort: AbortController = new AbortController();
  private cleared: ReadonlySet<string> = new Set();
  private revisited: ReadonlySet<string> = new Set();
  private last: string = String.empty;
  private shown: WebViewSavedSession | null;
  private isWaiting: boolean = false;

  public readonly saved: WebViewSavedSession | null;
  public readonly keepsFormText: boolean;
  public readonly isCopy: boolean;

  public constructor(record: WebViewSessionRecord | null, saved: WebViewSavedSession | null, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>,
    keepsFormText: boolean = !Object.isNull(record), isCopy: boolean = false) {
    this.record = record;
    this.saved = saved;
    this.shown = saved;
    this.waitAsync = waitAsync;
    this.keepsFormText = keepsFormText;
    this.isCopy = isCopy;
  }

  public get name(): string | null {
    return Object.isNull(this.record) ? null : this.record.name;
  }

  public noteChange(readAsync: () => Promise<WebViewSavedSession | null>): void {
    if (!this.keepsFormText || this.isWaiting || this.abort.signal.aborted)
      return;
    this.isWaiting = true;
    void this.waitAsync(Resources.webViewSessionSaveInterval, this.abort.signal).then(() => true, () => false).then(async isDue => {
      this.isWaiting = false;
      if (isDue)
        this.save(await readAsync());
    });
  }

  public saveLast(history: WebViewHistory | null): void {
    this.save(Object.isNull(history) ? null : new WebViewSavedSession(history, null));
  }

  public copy(session: WebViewSavedSession): WebViewSavedSession | null {
    const known = this.withKnownScroll(session);
    const rest = (this.keepsFormText ? known : known.withoutStates()).after(this.cleared, this.revisited);
    return Object.isNull(rest) ? null : rest.limit().cut();
  }

  public clear(addresses: readonly string[]): void {
    this.cleared = new Set([...this.cleared, ...addresses]);
    this.revisited = new Set([...this.revisited].filter(t => !this.cleared.has(t)));
    this.last = String.empty;
  }

  public noteVisit(address: string): void {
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

  private save(read: WebViewSavedSession | null): void {
    if (Object.isNull(read) || this.abort.signal.aborted)
      return;
    const session = this.withKnownScroll(read);
    this.shown = session;
    if (Object.isNull(this.record))
      return;
    const kept = session.after(this.cleared, this.revisited);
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
