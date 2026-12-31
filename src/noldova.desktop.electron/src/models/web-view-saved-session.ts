/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import type { IWebViewHistoryEntry } from "../interfaces/i-web-view-history-entry.js";
import { Resources } from "../resources.js";
import { SavedPageLocation } from "./saved-page-location.js";
import { ScrollPosition } from "./scroll-position.js";
import { WebViewHistory } from "./web-view-history.js";
import { WebViewScrollAnchor } from "./web-view-scroll-anchor.js";
import type { WebViewSessionRemoval } from "./web-view-session-removal.js";
import { WebViewStateSearch } from "./web-view-state-search.js";

export class WebViewSavedSession {
  public readonly history: WebViewHistory;
  public readonly scroll: ScrollPosition | null;

  public constructor(history: WebViewHistory, scroll: ScrollPosition | null) {
    this.history = history;
    this.scroll = scroll;
  }

  public static parse(text: string): WebViewSavedSession {
    const reader = JsonReader.parse(text);
    const isJudged = reader.hasField(Resources.versionField) && reader.readInteger(Resources.versionField) === Resources.webViewSessionVersion;
    const entries = reader.readObjectArray(Resources.entriesField).map(t => WebViewSavedSession.readEntry(t)).map(t => isJudged ? t : WebViewSavedSession.withState(t, undefined));
    const scroll = reader.hasField(Resources.scrollField) ? reader.readObject(Resources.scrollField) : null;
    return new WebViewSavedSession(new WebViewHistory(entries, reader.readInteger(Resources.indexField)),
      Object.isNull(scroll) ? null : WebViewSavedSession.readScroll(scroll));
  }

  public static withState(entry: IWebViewHistoryEntry, state: string | undefined): IWebViewHistoryEntry {
    if (!Object.isUndefined(entry.savedPage))
      return { url: entry.url, title: entry.title, savedPage: entry.savedPage };
    return { url: entry.url, title: entry.title, ...entry.isLed === true ? { isLed: true } : {}, ...Object.isUndefined(state) ? {} : { pageState: state } };
  }

  public locationFor(binding: string | null): SavedPageLocation | null {
    if (Object.isNull(binding))
      return null;
    const entry = this.history.entries.find(t => !Object.isUndefined(t.savedPage));
    if (Object.isUndefined(entry?.savedPage))
      return null;
    try {
      const location = SavedPageLocation.restore(JsonReader.fromValue(entry.savedPage), binding);
      return location?.display === SavedPageLocation.pageOf(entry.url) ? location : null;
    }
    catch {
      return null;
    }
  }

  public withoutFiles(): WebViewSavedSession {
    const drops = (entry: IWebViewHistoryEntry): boolean => !Object.isUndefined(entry.savedPage) || entry.url.startsWith(Resources.fileProtocol);
    if (!this.history.entries.some(drops))
      return this;
    const entries = this.history.entries.map(t => drops(t) ? { url: t.url, title: t.title } : t);
    return new WebViewSavedSession(new WebViewHistory(entries, this.history.index), this.scroll);
  }

  public get holdsPage(): boolean {
    return !String.isNullOrWhitespace(this.history.entries[this.history.index]?.pageState);
  }

  public limit(): WebViewSavedSession {
    const { entries, index } = this.history;
    const start = Math.max(0, Math.min(index - Resources.webViewSessionEntryLimit / 2, entries.length - Resources.webViewSessionEntryLimit));
    return start === 0 && entries.length <= Resources.webViewSessionEntryLimit ? this
      : new WebViewSavedSession(new WebViewHistory(entries.slice(start, start + Resources.webViewSessionEntryLimit), index - start), this.scroll);
  }

  public without(removal: WebViewSessionRemoval): WebViewSavedSession | null {
    const covered = this.history.entries.map(t => t.url).filter(t => removal.covers(t));
    return this.after(new Set(covered), new Set(), new WebViewStateSearch(removal.marks));
  }

  public cut(): WebViewSavedSession {
    return Buffer.byteLength(this.format()) > Resources.webViewSessionByteLimit ? this.withActiveOnly() : this;
  }

  public withoutStates(): WebViewSavedSession {
    return new WebViewSavedSession(new WebViewHistory(this.history.entries.map(t => WebViewSavedSession.withState(t, undefined)), this.history.index), this.scroll);
  }

  public after(cleared: ReadonlySet<string>, revisited: ReadonlySet<string>, search: WebViewStateSearch = new WebViewStateSearch()): WebViewSavedSession | null {
    const { entries, index, currentUrl } = this.history;
    if (Object.isNull(currentUrl) || cleared.has(currentUrl))
      return null;
    const left = entries.filter(t => !cleared.has(t.url));
    const naming = search.find(left.flatMap(t => t.pageState ?? []));
    const rest = left.map(t => revisited.has(t.url) || naming.has(t.pageState ?? String.empty) ? WebViewSavedSession.withState(t, undefined) : t);
    const earlier = entries.slice(0, index).filter(t => !cleared.has(t.url));
    return new WebViewSavedSession(new WebViewHistory(rest, earlier.length), this.scroll);
  }

  public leadTo(url: string): WebViewHistory {
    const { entries, index, currentUrl } = this.history;
    const earlier = entries.slice(0, url === currentUrl ? index : index + 1);
    return new WebViewHistory([...earlier, { url, title: String.empty }], earlier.length);
  }

  public withActiveOnly(): WebViewSavedSession {
    const active = this.history.entries.slice(this.history.index, this.history.index + 1).map(t => WebViewSavedSession.withState(t, undefined));
    return new WebViewSavedSession(new WebViewHistory(active, 0), this.scroll);
  }

  public format(): string {
    const entries = this.history.entries.map((t): JsonObject => ({
      [Resources.addressField]: t.url,
      [Resources.titleField]: t.title,
      ...Object.isUndefined(t.savedPage) ? {} : { [Resources.savedPageField]: t.savedPage },
      ...Object.isUndefined(t.pageState) || !Object.isUndefined(t.savedPage) ? {} : { [Resources.pageStateField]: t.pageState },
      ...t.isLed === true ? { [Resources.isLedField]: true } : {}
    }));
    return JSON.stringify({
      [Resources.versionField]: Resources.webViewSessionVersion,
      [Resources.entriesField]: entries,
      [Resources.indexField]: this.history.index,
      ...Object.isNull(this.scroll) ? {} : { [Resources.scrollField]: WebViewSavedSession.formatScroll(this.scroll) }
    });
  }

  private static readScroll(reader: JsonReader): ScrollPosition {
    return new ScrollPosition(reader.readInteger(Resources.xField), reader.readInteger(Resources.yField),
      reader.hasField(Resources.anchorField) ? WebViewScrollAnchor.read(reader.readObject(Resources.anchorField)) : null);
  }

  private static formatScroll({ x, y, anchor }: ScrollPosition): JsonObject {
    return { [Resources.xField]: x, [Resources.yField]: y, ...Object.isNull(anchor) ? {} : { [Resources.anchorField]: anchor.toJson() } };
  }

  private static readEntry(reader: JsonReader): IWebViewHistoryEntry {
    const isLed = reader.hasField(Resources.isLedField) && reader.readBoolean(Resources.isLedField);
    const entry = { url: reader.readString(Resources.addressField), title: reader.readString(Resources.titleField), ...isLed ? { isLed } : {} };
    if (reader.hasField(Resources.savedPageField))
      return { url: entry.url, title: entry.title, savedPage: reader.readObject(Resources.savedPageField).toJson() };
    return reader.hasField(Resources.pageStateField) ? { ...entry, pageState: reader.readString(Resources.pageStateField) } : entry;
  }
}
