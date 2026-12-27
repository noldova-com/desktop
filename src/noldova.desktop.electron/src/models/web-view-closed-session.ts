/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewInfo } from "@noldova/desktop.protocol";

import type { WebViewSavedSession } from "./web-view-saved-session.js";

export class WebViewClosedSession {
  public readonly info: WebViewInfo;
  public readonly session: WebViewSavedSession;
  public readonly bytes: number;

  public constructor(info: WebViewInfo, session: WebViewSavedSession) {
    this.info = info;
    this.session = session;
    this.bytes = Buffer.byteLength(session.format());
  }

  public isOf(module: string, profileKey: string): boolean {
    return this.info.module === module && this.info.profileKey === profileKey;
  }
}
