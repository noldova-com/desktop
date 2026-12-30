/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewPane } from "@noldova/desktop.protocol";

import { ProtectedStorage } from "../../src/services/protected-storage.js";
import { WebViewSessionStore } from "../../src/services/web-view-session-store.js";
import { FakeSecretStorageHost } from "./fake-secret-storage-host.fixture.js";

export class MovingSessions extends WebViewSessionStore {
  public readonly kept: Set<string> = new Set();

  private readonly onChanged: () => void;

  public constructor(onChanged: () => void) {
    super(() => "profiles", new ProtectedStorage(new FakeSecretStorageHost(), "linux"), () => undefined);
    this.onChanged = onChanged;
  }

  public override copyPanesAsync(_from: string, to: string, panes: readonly WebViewPane[]): Promise<boolean> {
    if (panes.some(t => this.has(to, t.instance)))
      return Promise.resolve(false);
    for (const pane of panes)
      this.add(to, pane.instance);
    this.onChanged();
    return Promise.resolve(true);
  }

  public override dropPanesAsync(window: string, panes: readonly WebViewPane[]): Promise<boolean> {
    for (const pane of panes)
      this.kept.delete(MovingSessions.nameOf(window, pane.instance));
    this.onChanged();
    return Promise.resolve(true);
  }

  public override dropCopiesAsync(window: string, panes: readonly WebViewPane[]): Promise<boolean> {
    return this.dropPanesAsync(window, panes);
  }

  public add(window: string, tab: string | null): void {
    this.kept.add(MovingSessions.nameOf(window, tab));
  }

  public has(window: string, tab: string | null): boolean {
    return this.kept.has(MovingSessions.nameOf(window, tab));
  }

  private static nameOf(window: string, tab: string | null): string {
    return JSON.stringify([window, tab]);
  }
}
