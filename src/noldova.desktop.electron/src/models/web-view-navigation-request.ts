/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import type { WebViewNavigationPolicy } from "./web-view-navigation-policy.js";

export class WebViewNavigationRequest {
  private readonly answer: PromiseWithResolvers<JsonObject | null> = Promise.withResolvers();
  private isSettled: boolean = false;

  public readonly url: string;
  public readonly isOpening: boolean;
  public readonly policy: WebViewNavigationPolicy;
  public readonly ask: number;
  public readonly countsAsPress: boolean;
  public readonly controls: number | null;

  public constructor(url: string, isOpening: boolean, policy: WebViewNavigationPolicy, ask: number, countsAsPress: boolean, controls: number | null) {
    this.url = url;
    this.isOpening = isOpening;
    this.policy = policy;
    this.ask = ask;
    this.countsAsPress = countsAsPress;
    this.controls = controls;
  }

  public get answered(): Promise<JsonObject | null> {
    return this.answer.promise;
  }

  public get isWaiting(): boolean {
    return !this.isSettled;
  }

  public settle(answer: JsonObject | null): void {
    this.isSettled = true;
    this.answer.resolve(answer);
  }
}
