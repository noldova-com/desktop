/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewSignInRequest } from "./web-view-sign-in-request.js";

export class WebViewSignIn {
  public readonly id: string;
  public readonly request: WebViewSignInRequest;
  private readonly waiting: ((name?: string, password?: string) => void)[];

  public constructor(id: string, request: WebViewSignInRequest, answer: (name?: string, password?: string) => void) {
    this.id = id;
    this.request = request;
    this.waiting = [answer];
  }

  public join(answer: (name?: string, password?: string) => void): void {
    this.waiting.push(answer);
  }

  public enter(name: string, password: string): void {
    for (const answer of this.waiting)
      answer(name, password);
  }

  public cancel(): void {
    for (const answer of this.waiting)
      answer();
  }
}
