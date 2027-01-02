/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import type { WebViewLoadAgain } from "./web-view-load-again.js";
import type { WebViewNavigationPolicy } from "./web-view-navigation-policy.js";

export class WebViewNavigationRequest {
  private readonly answer: PromiseWithResolvers<JsonObject | null> = Promise.withResolvers();
  private isSettled: boolean = false;
  private refusal: JsonObject | null = null;
  private own: JsonObject | null = null;

  public readonly url: string;
  public readonly isOpening: boolean;
  public readonly policy: WebViewNavigationPolicy;
  public readonly ask: number;
  public readonly countsAsPress: boolean;
  public readonly controls: number | null;
  public readonly windowLink: (() => boolean) | null;
  public readonly again: WebViewLoadAgain | null;

  public constructor(url: string, isOpening: boolean, policy: WebViewNavigationPolicy, ask: number, countsAsPress: boolean, controls: number | null,
    again: WebViewLoadAgain | null = null, windowLink: (() => boolean) | null = null) {
    this.windowLink = windowLink;
    this.url = url;
    this.isOpening = isOpening;
    this.policy = policy;
    this.ask = ask;
    this.countsAsPress = countsAsPress;
    this.controls = controls;
    this.again = again;
  }

  public get answered(): Promise<JsonObject | null> {
    return this.answer.promise;
  }

  public get isWaiting(): boolean {
    return !this.isSettled && Object.isNull(this.refusal);
  }

  public noteOwn(answer: JsonObject | null): void {
    this.own = answer;
  }

  public owns(answer: JsonObject | null): boolean {
    return this.own === answer;
  }

  public refuse(refusal: JsonObject): void {
    this.refusal = refusal;
  }

  public settleRefusal(instead: JsonObject | null): void {
    if (!Object.isNull(this.refusal))
      this.settle(instead ?? this.refusal);
  }

  public settle(answer: JsonObject | null): void {
    this.isSettled = true;
    this.answer.resolve(answer);
  }
}
