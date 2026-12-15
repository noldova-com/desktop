/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import { WebViewCutAddress, type WebViewDocument, WebViewFailure, WebViewFailureKind, WebViewInjection, type WebViewRequest, WebViewVerdict } from "@noldova/desktop.protocol";

import { RuntimeException } from "../../exceptions/runtime.exception.js";
import { WebViewFailureException } from "../../exceptions/web-view-failure.exception.js";
import type { IWebViewFilter } from "../../interfaces/i-web-view-filter.js";
import { Resources } from "../../resources.js";

export class ModuleWebViewFilter {
  private static readonly VERDICTS: readonly unknown[] = Object.values(WebViewVerdict);

  private readonly moduleId: string;
  private readonly filter: IWebViewFilter;
  private readonly diagnostics: Writable;
  private readonly requestTimeout: number;
  private readonly injectTimeout: number;
  private hasRequestFailed: boolean = false;
  private hasInjectionFailed: boolean = false;

  public constructor(moduleId: string, filter: IWebViewFilter, diagnostics: Writable, requestTimeout: number, injectTimeout: number) {
    this.moduleId = moduleId;
    this.filter = filter;
    this.diagnostics = diagnostics;
    this.requestTimeout = requestTimeout;
    this.injectTimeout = injectTimeout;
  }

  public async judgeAsync(request: WebViewRequest): Promise<WebViewVerdict | WebViewCutAddress> {
    try {
      const answer = this.filter.judge(request);
      const given = answer instanceof Promise ? await ModuleWebViewFilter.withinAsync(answer, this.requestTimeout) : answer;
      const verdict = Object.isString(given) ? given : WebViewCutAddress.fromJson(given.toJson());
      if (verdict instanceof WebViewCutAddress ? !verdict.isCutOf(request.url) : !ModuleWebViewFilter.VERDICTS.includes(verdict))
        throw new RuntimeException(Resources.webViewVerdictInvalid);
      this.hasRequestFailed = false;
      return verdict;
    }
    catch (error) {
      if (!this.hasRequestFailed)
        this.diagnostics.write(Resources.formatWebViewFilterFailed(this.moduleId, String(error)));
      this.hasRequestFailed = true;
      return WebViewVerdict.Allow;
    }
  }

  public async injectAsync(document: WebViewDocument): Promise<WebViewInjection | null> {
    try {
      const answer = await ModuleWebViewFilter.withinAsync(this.filter.injectAsync?.(document) ?? Promise.resolve(null), this.injectTimeout);
      const injection = Object.isNull(answer) ? null : WebViewInjection.fromJson(answer.toJson());
      this.hasInjectionFailed = false;
      return injection;
    }
    catch (error) {
      if (!this.hasInjectionFailed)
        this.diagnostics.write(Resources.formatWebViewInjectionFailed(this.moduleId, String(error)));
      this.hasInjectionFailed = true;
      return null;
    }
  }

  private static async withinAsync<T>(answer: Promise<T>, timeout: number): Promise<T> {
    const expiry = Promise.withResolvers<never>();
    const timer = setTimeout(() => expiry.reject(new WebViewFailureException(new WebViewFailure(WebViewFailureKind.TimedOut))), timeout);
    try {
      return await Promise.race([answer, expiry.promise]);
    }
    finally {
      clearTimeout(timer);
    }
  }
}
