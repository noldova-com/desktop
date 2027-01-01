/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { WebViewApp } from "./web-view-app.js";

export class WebViewAppLink {
  public readonly address: string;
  public readonly origin: string;
  private question: string | null = null;
  private asked: WebViewApp | null = null;
  private isEnded: boolean = false;

  public constructor(address: string, origin: string) {
    this.address = address;
    this.origin = origin;
  }

  public get isCurrent(): boolean {
    return !this.isEnded;
  }

  public ask(question: string, app: WebViewApp): void {
    this.question = question;
    this.asked = app;
  }

  public takeAnswer(question: string): WebViewApp | null {
    if (this.question !== question)
      return null;
    const app = this.asked;
    this.question = null;
    return app;
  }

  public end(): string | null {
    const question = this.question;
    this.question = null;
    this.isEnded = true;
    return question;
  }
}
