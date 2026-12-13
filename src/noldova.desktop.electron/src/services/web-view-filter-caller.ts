/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { FailureCode, type QualifiedName, type Response, ShellMethods, type WebViewDocument, WebViewInjection, type WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

import type { IWebViewFilterCaller } from "../interfaces/i-web-view-filter-caller.js";
import { Resources } from "../resources.js";
import type { RuntimeCaller } from "./runtime-caller.js";

export class WebViewFilterCaller implements IWebViewFilterCaller {
  private readonly runtime: RuntimeCaller;
  private readonly log: (text: string) => void;
  private readonly failing: Set<string> = new Set();

  public constructor(runtime: RuntimeCaller, log: (text: string) => void) {
    this.runtime = runtime;
    this.log = log;
  }

  public async allowsAsync(request: WebViewRequest): Promise<boolean> {
    return (await this.callAsync(ShellMethods.webViewFilterRequest, request.toJson(), Resources.webViewFilterTimeout)).payload !== WebViewVerdict.Block;
  }

  public async readInjectionAsync(document: WebViewDocument): Promise<WebViewInjection | null> {
    const payload = (await this.callAsync(ShellMethods.webViewInjectRequest, document.toJson(), Resources.webViewInjectTimeout)).payload ?? null;
    return Object.isNull(payload) ? null : WebViewInjection.fromJson(payload);
  }

  private async callAsync(method: QualifiedName, payload: JsonValue, timeout: number): Promise<Response> {
    const response = await this.runtime.callAsync(method, payload, undefined, undefined, undefined, timeout);
    if (Object.isUndefined(response.failure)) {
      this.failing.delete(method.text);
      return response;
    }
    if (response.failure.code !== FailureCode.Disconnected && !this.failing.has(method.text)) {
      this.failing.add(method.text);
      this.log(Resources.formatWebViewFilterNotAnswered(method.text, response.failure.message));
    }
    return response;
  }
}
