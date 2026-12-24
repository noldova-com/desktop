/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";

export class WebViewAgentTurn {
  private readonly run: () => void;
  private readonly fail: () => void;

  public readonly view: IWebViewPressTarget;
  public readonly isPress: boolean;

  public constructor(view: IWebViewPressTarget, isPress: boolean, run: () => void, fail: () => void) {
    this.view = view;
    this.isPress = isPress;
    this.run = run;
    this.fail = fail;
  }

  public start(): void {
    this.run();
  }

  public refuse(): void {
    this.fail();
  }
}
