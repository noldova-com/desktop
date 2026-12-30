/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewSavedSession } from "../models/web-view-saved-session.js";
import type { WebViewSessionKey } from "../models/web-view-session-key.js";
import { WebViewSessionStore } from "./web-view-session-store.js";

export class WebViewSessionRecord {
  private readonly store: WebViewSessionStore;
  private readonly profileFolder: string;
  private readonly key: WebViewSessionKey;

  public constructor(store: WebViewSessionStore, profileFolder: string, key: WebViewSessionKey) {
    this.store = store;
    this.profileFolder = profileFolder;
    this.key = key;
  }

  public get name(): string {
    return this.key.name;
  }

  public get file(): string {
    return WebViewSessionStore.locate(this.profileFolder, this.key);
  }

  public readAsync(): Promise<WebViewSavedSession | null> {
    return this.store.readAsync(this.profileFolder, this.key);
  }

  public write(session: WebViewSavedSession): void {
    void this.store.writeAsync(this.profileFolder, this.key, session);
  }

  public writeAsleepAsync(session: WebViewSavedSession): Promise<void> {
    return this.store.writeAsleepAsync(this.profileFolder, this.key, session);
  }

  public drop(): void {
    this.store.drop(this.profileFolder, this.key);
  }
}
