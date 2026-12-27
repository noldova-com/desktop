/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";
import type { WebViewKeyRequest } from "../models/web-view-key-request.js";
import { Resources } from "../resources.js";

export class WebViewKeyAccountBox {
  private readonly window: IPopUpWindow;
  private readonly request: WebViewKeyRequest;

  public constructor(window: IPopUpWindow, request: WebViewKeyRequest) {
    this.window = window;
    this.request = request;
  }

  public async askAsync(signal: AbortSignal, first: number = 0): Promise<string | null> {
    const { accounts, origin, frameOrigin } = this.request;
    const shown = accounts.slice(first, first + Resources.keyBoxAccountsLimit);
    const names = shown.map((_t, index) => Resources.formatPopUpKeyButton(first + index));
    const buttons = [...names, ...accounts.length > Resources.keyBoxAccountsLimit ? [Resources.keyBoxMoreButton] : [], Resources.cancelButton];
    const cancelId = buttons.length - 1;
    const { response } = await this.window.askAsync({
      type: Resources.noneBoxType,
      message: Resources.formatPopUpKeyQuestion(origin, frameOrigin),
      detail: shown.map((t, index) => Resources.formatPopUpKeyAccount(t.name, first + index)).join(Resources.lineBreak),
      buttons,
      defaultId: cancelId,
      cancelId,
      noLink: true,
      signal
    });
    const account = shown[response];
    if (!Object.isUndefined(account))
      return account.id;
    const next = first + shown.length;
    return response === cancelId ? null : this.askAsync(signal, next < accounts.length ? next : 0);
  }
}
