/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { WebViewPane } from "@noldova/desktop.protocol";

import { WebViewSessionKey } from "../../src/models/web-view-session-key.js";
import type { WebViewSavedSession } from "../../src/models/web-view-saved-session.js";
import { ProtectedStorage } from "../../src/services/protected-storage.js";
import { WebViewSessionRecord } from "../../src/services/web-view-session-record.js";
import { WebViewSessionStore } from "../../src/services/web-view-session-store.js";
import { FakeSecretStorageHost } from "./fake-secret-storage-host.fixture.js";

export class WebViewSessionRecordFixture extends WebViewSessionRecord {
  public readonly writes: WebViewSavedSession[] = [];
  public readonly asleep: WebViewSavedSession[] = [];
  public drops: number = 0;

  public constructor() {
    super(new WebViewSessionStore(() => "profiles", new ProtectedStorage(new FakeSecretStorageHost(), "linux"), () => undefined), "profile",
      new WebViewSessionKey("main", WebViewPane.fromJson({ name: "browser.pane" }), "tab-1"));
  }

  public get lastWrite(): string {
    return WebViewSessionRecordFixture.describe(this.writes.at(-1));
  }

  public get lastAsleep(): string {
    return WebViewSessionRecordFixture.describe(this.asleep.at(-1));
  }

  public override write(session: WebViewSavedSession): void {
    this.writes.push(session);
  }

  public override writeAsleepAsync(session: WebViewSavedSession): Promise<void> {
    this.asleep.push(session);
    return Promise.resolve();
  }

  public override drop(): void {
    this.drops += 1;
  }

  private static describe(session: WebViewSavedSession | undefined): string {
    return session === undefined ? "none" : `${session.history.entries.map(t => t.url).join(" ")} ${session.history.index} ${JSON.stringify(session.scroll)}`;
  }
}
