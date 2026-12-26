/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import type { NavigationEntry } from "electron";

import { Resources } from "../resources.js";
import { ScrollPosition } from "./scroll-position.js";
import { WebViewHistory } from "./web-view-history.js";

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
    const entries = reader.readObjectArray(Resources.entriesField).map(t => WebViewSavedSession.readEntry(t)).map(t => isJudged ? t : WebViewSavedSession.withoutState(t));
    const scroll = reader.hasField(Resources.scrollField) ? reader.readObject(Resources.scrollField) : null;
    return new WebViewSavedSession(new WebViewHistory(entries, reader.readInteger(Resources.indexField)),
      Object.isNull(scroll) ? null : new ScrollPosition(scroll.readInteger(Resources.xField), scroll.readInteger(Resources.yField)));
  }

  public limit(): WebViewSavedSession {
    const { entries, index } = this.history;
    const start = Math.max(0, Math.min(index - Resources.webViewSessionEntryLimit / 2, entries.length - Resources.webViewSessionEntryLimit));
    return start === 0 && entries.length <= Resources.webViewSessionEntryLimit ? this
      : new WebViewSavedSession(new WebViewHistory(entries.slice(start, start + Resources.webViewSessionEntryLimit), index - start), this.scroll);
  }

  public cut(): WebViewSavedSession {
    return Buffer.byteLength(this.format()) > Resources.webViewSessionByteLimit ? this.withActiveOnly() : this;
  }

  public withoutStates(): WebViewSavedSession {
    return new WebViewSavedSession(new WebViewHistory(this.history.entries.map(t => WebViewSavedSession.withoutState(t)), this.history.index), this.scroll);
  }

  public after(cleared: ReadonlySet<string>, revisited: ReadonlySet<string>): WebViewSavedSession | null {
    const { entries, index, currentUrl } = this.history;
    if (Object.isNull(currentUrl) || cleared.has(currentUrl))
      return null;
    const rest = entries.filter(t => !cleared.has(t.url)).map(t => revisited.has(t.url) ? WebViewSavedSession.withoutState(t) : t);
    const earlier = entries.slice(0, index).filter(t => !cleared.has(t.url));
    return new WebViewSavedSession(new WebViewHistory(rest, earlier.length), this.scroll);
  }

  public withActiveOnly(): WebViewSavedSession {
    const active = this.history.entries.slice(this.history.index, this.history.index + 1).map(t => WebViewSavedSession.withoutState(t));
    return new WebViewSavedSession(new WebViewHistory(active, 0), this.scroll);
  }

  public format(): string {
    const entries = this.history.entries.map((t): JsonObject => ({
      [Resources.addressField]: t.url,
      [Resources.titleField]: t.title,
      ...Object.isUndefined(t.pageState) ? {} : { [Resources.pageStateField]: t.pageState }
    }));
    return JSON.stringify({
      [Resources.versionField]: Resources.webViewSessionVersion,
      [Resources.entriesField]: entries,
      [Resources.indexField]: this.history.index,
      ...Object.isNull(this.scroll) ? {} : { [Resources.scrollField]: { [Resources.xField]: this.scroll.x, [Resources.yField]: this.scroll.y } }
    });
  }

  private static withoutState(entry: NavigationEntry): NavigationEntry {
    return { url: entry.url, title: entry.title };
  }

  private static readEntry(reader: JsonReader): NavigationEntry {
    const entry = { url: reader.readString(Resources.addressField), title: reader.readString(Resources.titleField) };
    return reader.hasField(Resources.pageStateField) ? { ...entry, pageState: reader.readString(Resources.pageStateField) } : entry;
  }
}
