/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import type { WebViewAskedAction } from "./web-view-asked-action.js";

export class WebViewWaitingMove {
  private readonly ask: WebViewAskedAction;
  private readonly navigation: number;
  private readonly latest: number;
  private isOver: boolean = false;

  public readonly answer: Promise<JsonObject | null>;

  public constructor(ask: WebViewAskedAction, navigation: number, latest: number, answer: Promise<JsonObject | null>) {
    this.ask = ask;
    this.navigation = navigation;
    this.latest = latest;
    this.answer = answer;
    const end = (): void => {
      this.isOver = true;
    };
    void answer.then(end, end);
  }

  public isLike(ask: WebViewAskedAction): boolean {
    return this.ask.action === ask.action && this.ask.isPersons === ask.isPersons;
  }

  public takes(ask: WebViewAskedAction, navigation: number): boolean {
    return this.isLike(ask) && (ask.number <= this.latest || !this.isOver && this.navigation === navigation && !this.ask.isOvertaken());
  }
}
