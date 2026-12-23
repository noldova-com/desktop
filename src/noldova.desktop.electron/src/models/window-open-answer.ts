/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";

export class WindowOpenAnswer {
  public static readonly denied: WindowOpenAnswer = new WindowOpenAnswer(null);

  public readonly open: ((window: IPopUpWindow) => void) | null;

  public constructor(open: ((window: IPopUpWindow) => void) | null) {
    this.open = open;
  }

  public get isAllowed(): boolean {
    return !Object.isNull(this.open);
  }
}
