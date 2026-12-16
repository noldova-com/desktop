/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IWebViewStorageReader } from "@noldova/desktop.electron";

export class FakeWebViewStorageReader implements IWebViewStorageReader {
  public readonly cookieHosts: string[] = [];
  public readonly usages: Map<string, number> = new Map();
  public readonly items: Map<string, number> = new Map();
  public readonly databases: Map<string, readonly string[]> = new Map();
  public readonly asked: string[] = [];
  public readonly opened: string[] = [];
  public failure: Error | null = null;
  public hold: Promise<void> = Promise.resolve();
  public cookieHold: Promise<void> = Promise.resolve();
  public closes: number = 0;
  public contentsId: number | null = null;

  public async readCookieHostsAsync(): Promise<readonly string[]> {
    await this.cookieHold;
    return this.cookieHosts;
  }

  public async openAsync(origin: string): Promise<void> {
    this.opened.push(origin);
    await this.hold;
    if (!Object.isNull(this.failure))
      throw this.failure;
  }

  public sendAsync(method: string, params: object): Promise<unknown> {
    this.asked.push(`${method} ${JSON.stringify(params)}`);
    const origin = this.opened.at(-1) ?? String.empty;
    switch (method) {
      case "Storage.getUsageAndQuota":
        return Promise.resolve({ usage: this.usages.get(origin) ?? 0, quota: 1000 });
      case "DOMStorage.getDOMStorageItems":
        return Promise.resolve({ entries: Array.from({ length: this.items.get(origin) ?? 0 }, (_, t) => [`key${t}`, "value"]) });
      default:
        return Promise.resolve({ databaseNames: this.databases.get(origin) ?? [] });
    }
  }

  public close(): void {
    this.closes += 1;
  }
}
