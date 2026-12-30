/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewKeyAccount } from "@noldova/desktop.protocol";

import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";

export class WebViewEarlyAccounts {
  public readonly contentsId: number;
  public readonly origin: string;
  public readonly accounts: readonly WebViewKeyAccount[];
  public readonly choose: (account: string | null) => void;
  public readonly popUp: IPopUpWindow | null;
  public readonly deadline: number;
  public readonly limit: AbortController = new AbortController();

  public constructor(contentsId: number, origin: string, accounts: readonly WebViewKeyAccount[], choose: (account: string | null) => void, popUp: IPopUpWindow | null, deadline: number) {
    this.contentsId = contentsId;
    this.origin = origin;
    this.accounts = accounts;
    this.choose = choose;
    this.popUp = popUp;
    this.deadline = deadline;
  }
}
