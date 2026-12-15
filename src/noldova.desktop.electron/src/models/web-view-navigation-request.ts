/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

export class WebViewNavigationRequest {
  private readonly answer: PromiseWithResolvers<JsonObject | null> = Promise.withResolvers();
  private isSettled: boolean = false;

  public readonly url: string;
  public readonly isOpening: boolean;

  public constructor(url: string, isOpening: boolean) {
    this.url = url;
    this.isOpening = isOpening;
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
