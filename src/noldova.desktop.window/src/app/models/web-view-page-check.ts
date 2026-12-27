/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WebViewPageCheck {
  public readonly isWithoutPage: boolean;
  public readonly connectedPage: number | null;

  public constructor(isWithoutPage: boolean, connectedPage: number | null) {
    this.isWithoutPage = isWithoutPage;
    this.connectedPage = connectedPage;
  }

  public static fromAnswer(answer: unknown): WebViewPageCheck {
    return new WebViewPageCheck(answer === true, Object.isNumber(answer) ? answer : null);
  }
}
