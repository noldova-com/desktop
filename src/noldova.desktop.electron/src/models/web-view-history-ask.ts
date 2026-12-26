/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewHistoryAsk {
  private readonly answer: PromiseWithResolvers<boolean> = Promise.withResolvers();
  private hasAnswer: boolean = false;

  public readonly press: string;
  public readonly at: number;

  public constructor(press: string, at: number) {
    this.press = press;
    this.at = at;
  }

  public get isForPane(): Promise<boolean> {
    return this.answer.promise;
  }

  public get isSettled(): boolean {
    return this.hasAnswer;
  }

  public settle(isForPane: boolean): void {
    this.hasAnswer = true;
    this.answer.resolve(isForPane);
  }
}
