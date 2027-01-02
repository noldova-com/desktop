/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { WebViewEventKind } from "@noldova/desktop.protocol";

import { WebViewSignIn } from "../models/web-view-sign-in.js";
import type { WebViewSignInRequest } from "../models/web-view-sign-in-request.js";
import { Resources } from "../resources.js";

export class WebViewSignIns {
  private readonly emit: (kind: WebViewEventKind, details: JsonObject) => void;
  private open: WebViewSignIn | null = null;
  private declined: readonly WebViewSignInRequest[] = [];
  private declinedLoad: readonly WebViewSignInRequest[] = [];
  private asked: number = 0;

  public constructor(emit: (kind: WebViewEventKind, details: JsonObject) => void) {
    this.emit = emit;
  }

  public ask(request: WebViewSignInRequest, page: string, isTrusted: boolean, answer: (name?: string, password?: string) => void): boolean {
    if (this.declinedLoad.some(t => t.isSameAsker(request)))
      return false;
    if (!request.isPage && (this.declined.some(t => t.isSameAsker(request)) || (!request.isProxy && URL.parse(page)?.origin !== request.origin)))
      return false;
    if (request.isPage)
      this.end();
    if (!Object.isNull(this.open)) {
      const isJoined = !this.open.request.isPage && this.open.request.isSamePlace(request);
      if (isJoined)
        this.open.join(answer);
      return isJoined;
    }
    this.open = new WebViewSignIn(String(this.asked += 1), request, answer);
    this.emit(WebViewEventKind.SignInRequested, {
      [Resources.idField]: this.open.id,
      [Resources.hostField]: request.host,
      [Resources.isProxyField]: request.isProxy,
      [Resources.isSecureField]: request.isSecure(isTrusted),
      [Resources.isRetryField]: request.isRetry
    });
    return true;
  }

  public enter(id: string, name: string, password: string): boolean {
    const question = this.take(id);
    question?.enter(name, password);
    return !Object.isNull(question);
  }

  public cancel(id: string): boolean {
    const question = this.take(id);
    if (Object.isNull(question))
      return false;
    this.declined = [...this.declined, question.request];
    if (question.request.isPage)
      this.declinedLoad = [...this.declinedLoad, question.request];
    question.cancel();
    return true;
  }

  public noteStop(): void {
    if (this.open?.request.isPage === true)
      this.end();
  }

  public noteStart(): void {
    this.declinedLoad = [];
    this.end();
  }

  public noteDocument(): void {
    this.declined = this.declinedLoad;
    this.declinedLoad = [];
  }

  public end(): boolean {
    const question = this.open;
    this.open = null;
    if (Object.isNull(question))
      return false;
    question.cancel();
    this.emit(WebViewEventKind.SignInSettled, { [Resources.idField]: question.id });
    return true;
  }

  private take(id: string): WebViewSignIn | null {
    const question = this.open?.id === id ? this.open : null;
    this.open = Object.isNull(question) ? this.open : null;
    return question;
  }
}
