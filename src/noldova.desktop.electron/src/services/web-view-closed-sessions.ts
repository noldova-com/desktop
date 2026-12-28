/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { WebViewInfo } from "@noldova/desktop.protocol";

import { WebViewClosedSession } from "../models/web-view-closed-session.js";
import type { WebViewSavedSession } from "../models/web-view-saved-session.js";
import type { WebViewSessionRemoval } from "../models/web-view-session-removal.js";
import { Resources } from "../resources.js";

export class WebViewClosedSessions {
  private kept: readonly WebViewClosedSession[] = [];

  public keep(info: WebViewInfo, session: WebViewSavedSession | null): void {
    if (Object.isNull(session) || Object.isNull(session.history.currentUrl))
      return;
    const own = [new WebViewClosedSession(info, session.withoutFiles()), ...this.kept.filter(t => t.info.module === info.module)].slice(0, Resources.webViewClosedSessionLimit);
    const fitting = own.filter((_, index) => own.slice(0, index + 1).reduce((sum, t) => sum + t.bytes, 0) <= Resources.webViewClosedSessionByteLimit);
    this.kept = [...fitting, ...this.kept.filter(t => t.info.module !== info.module)];
  }

  public take(module: string, profileKey: string, view: string): WebViewSavedSession | null {
    const found = this.kept.find(t => t.info.id === view && t.isOf(module, profileKey));
    this.kept = this.kept.filter(t => t !== found);
    return found?.session ?? null;
  }

  public remove(module: string, profileKey: string, removal: WebViewSessionRemoval | null): void {
    this.kept = this.kept.flatMap(t => {
      if (!t.isOf(module, profileKey))
        return [t];
      const rest = Object.isNull(removal) ? null : t.session.without(removal);
      return Object.isNull(rest) ? [] : [new WebViewClosedSession(t.info, rest)];
    });
  }

  public clear(): void {
    this.kept = [];
  }
}
