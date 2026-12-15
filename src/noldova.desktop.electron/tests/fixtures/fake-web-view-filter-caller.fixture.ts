/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type WebViewCutAddress, type WebViewDocument, type WebViewInjection, type WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

import type { IWebViewFilterCaller } from "../../src/interfaces/i-web-view-filter-caller.js";

export class FakeWebViewFilterCaller implements IWebViewFilterCaller {
  public readonly requests: WebViewRequest[] = [];
  public readonly blocked: Set<string> = new Set();
  public readonly cuts: Map<string, WebViewCutAddress> = new Map();
  public answered: Promise<void> = Promise.resolve();

  public readonly documents: WebViewDocument[] = [];
  public injection: (document: WebViewDocument) => Promise<WebViewInjection | null> = () => Promise.resolve(null);

  public readInjectionAsync(document: WebViewDocument): Promise<WebViewInjection | null> {
    this.documents.push(document);
    return this.injection(document);
  }

  public judgeAsync(request: WebViewRequest): Promise<WebViewVerdict | WebViewCutAddress> {
    this.requests.push(request);
    return this.answered.then(() => this.cuts.get(request.url) ?? (this.blocked.has(request.url) ? WebViewVerdict.Block : WebViewVerdict.Allow));
  }
}
