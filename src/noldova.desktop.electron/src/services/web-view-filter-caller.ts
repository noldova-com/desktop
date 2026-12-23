/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { FailureCode, type QualifiedName, type Response, ShellMethods, WebViewCutAddress, type WebViewDocument, WebViewInjection, type WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

import type { IWebViewFilterCaller } from "../interfaces/i-web-view-filter-caller.js";
import { WaitingRequest } from "../models/waiting-request.js";
import { Resources } from "../resources.js";
import type { RuntimeCaller } from "./runtime-caller.js";

export class WebViewFilterCaller implements IWebViewFilterCaller {
  private readonly runtime: RuntimeCaller;
  private readonly log: (text: string) => void;
  private readonly failing: Set<string> = new Set();
  private waiting: WaitingRequest[] = [];
  private waitingLength: number = 0;
  private isGathering: boolean = false;

  public constructor(runtime: RuntimeCaller, log: (text: string) => void) {
    this.runtime = runtime;
    this.log = log;
  }

  public judgeAsync(request: WebViewRequest): Promise<WebViewVerdict | WebViewCutAddress> {
    const { promise, resolve } = Promise.withResolvers<WebViewVerdict | WebViewCutAddress>();
    if (this.isGathering && (this.waiting.length === Resources.maximumFilterBatch || this.waitingLength + request.url.length > Resources.maximumFilterBatchLength))
      this.sendWaiting();
    this.waiting.push(new WaitingRequest(request, resolve));
    this.waitingLength += request.url.length;
    if (this.isGathering)
      return promise;
    this.isGathering = true;
    this.sendWaiting();
    setImmediate(() => {
      this.isGathering = false;
      this.sendWaiting();
    });
    return promise;
  }

  public async readInjectionAsync(document: WebViewDocument): Promise<WebViewInjection | null> {
    const payload = (await this.callAsync(ShellMethods.webViewInjectRequest, document.toJson(), Resources.webViewInjectTimeout)).payload ?? null;
    return Object.isNull(payload) ? null : WebViewInjection.fromJson(payload);
  }

  private sendWaiting(): void {
    const requests = this.waiting;
    this.waiting = [];
    this.waitingLength = 0;
    if (requests.length === 0)
      return;
    const response = this.callAsync(ShellMethods.webViewFilterRequests, requests.map(t => t.request.toJson()), Resources.webViewFilterTimeout);
    for (const [index, { answer }] of requests.entries())
      answer(this.readAnswerAsync(response, index));
  }

  private async readAnswerAsync(response: Promise<Response>, index: number): Promise<WebViewVerdict | WebViewCutAddress> {
    const { payload } = await response;
    const verdict: unknown = Array.isArray(payload) ? payload[index] : undefined;
    return WebViewFilterCaller.readVerdict(Number.isInteger(verdict)
      ? (await this.callAsync(ShellMethods.webViewFilterAnswer, Number(verdict), Resources.webViewFilterTimeout)).payload
      : verdict);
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

  private static readVerdict(value: unknown): WebViewVerdict | WebViewCutAddress {
    if (!Object.isObject(value))
      return value === WebViewVerdict.Block ? WebViewVerdict.Block : WebViewVerdict.Allow;
    try {
      return WebViewCutAddress.fromJson(value);
    }
    catch {
      return WebViewVerdict.Allow;
    }
  }
}
