/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { WebViewAskedAction } from "./web-view-asked-action.js";

export class WebViewWaitingMove {
  private readonly guest: IWebViewContents;
  private readonly ask: WebViewAskedAction;
  private readonly navigation: number;
  private readonly latest: number;
  private isOver: boolean = false;

  public readonly answer: Promise<JsonObject | null>;

  public constructor(guest: IWebViewContents, ask: WebViewAskedAction, navigation: number, latest: number, answer: Promise<JsonObject | null>) {
    this.guest = guest;
    this.ask = ask;
    this.navigation = navigation;
    this.latest = latest;
    this.answer = answer;
    const end = (): void => {
      this.isOver = true;
    };
    void answer.then(end, end);
  }

  public isLike(guest: IWebViewContents, ask: WebViewAskedAction): boolean {
    return this.guest === guest && this.ask.action === ask.action && this.ask.isPersons === ask.isPersons;
  }

  public takes(guest: IWebViewContents, ask: WebViewAskedAction, navigation: number): boolean {
    return this.isLike(guest, ask) && (ask.number <= this.latest || !this.isOver && this.navigation === navigation && !this.ask.isOvertaken());
  }
}
