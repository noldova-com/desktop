/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";

import type { IWebViewStorageReader } from "../interfaces/i-web-view-storage.reader.js";
import { Resources } from "../resources.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewStoredSites {
  private readonly reader: IWebViewStorageReader;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;

  public constructor(reader: IWebViewStorageReader, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.reader = reader;
    this.waitAsync = waitAsync;
  }

  public async findAsync(origins: readonly string[]): Promise<readonly string[] | null> {
    try {
      const hosts = [...new Set(await this.reader.readCookieHostsAsync())].map(t => Resources.formatHostPage(t.replace(Resources.leadingDotPattern, String.empty)));
      const stored: string[] = [];
      for (const origin of origins) {
        const isStored = hosts.some(t => WebViewSite.isSame(t, origin)) || await this.limitAsync(this.hasStorageAsync(origin));
        if (Object.isNull(isStored))
          return null;
        if (isStored)
          stored.push(origin);
      }
      return stored;
    }
    catch {
      return null;
    }
    finally {
      this.reader.close();
    }
  }

  private async limitAsync(check: Promise<boolean>): Promise<boolean | null> {
    const ending = new AbortController();
    const expiry = this.waitAsync(Resources.storedSiteMilliseconds, ending.signal).then(() => null, () => null);
    try {
      return await Promise.race([check, expiry]);
    }
    finally {
      ending.abort();
    }
  }

  private async hasStorageAsync(origin: string): Promise<boolean> {
    await this.reader.openAsync(origin);
    const storageKey = Resources.formatSitePage(origin);
    const usage = JsonReader.fromValue(await this.reader.sendAsync(Resources.getUsageMethod, { origin }));
    if (usage.readNumber(Resources.usageField) > 0)
      return true;
    const items = JsonReader.fromValue(await this.reader.sendAsync(Resources.getStorageItemsMethod, { storageId: { storageKey, isLocalStorage: true } }));
    if (WebViewStoredSites.holdsAny(items.readValue(Resources.entriesField)))
      return true;
    const databases = JsonReader.fromValue(await this.reader.sendAsync(Resources.requestDatabaseNamesMethod, { storageKey }));
    return WebViewStoredSites.holdsAny(databases.readValue(Resources.databaseNamesField));
  }

  private static holdsAny(items: JsonValue): boolean {
    return Array.isArray(items) && items.length > 0;
  }
}
