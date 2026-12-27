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
  private readonly names: readonly string[];

  public constructor(window: IPopUpWindow, request: WebViewKeyRequest) {
    this.window = window;
    this.request = request;
    const names = request.accounts.map((t, index) => Resources.formatPopUpKeyAccount(t.name, index));
    const labels = [...names, Resources.keyBoxMoreButton, Resources.cancelButton];
    this.names = names.map((t, index) => labels.indexOf(t) === labels.lastIndexOf(t) ? t : Resources.formatSamePopUpKeyAccount(t, index));
  }

  public async askAsync(signal: AbortSignal, first: number = 0): Promise<string | null> {
    const { accounts, origin, frameOrigin } = this.request;
    const shown = accounts.slice(first, first + Resources.keyBoxAccountsLimit);
    const buttons = [...this.names.slice(first, first + shown.length), ...accounts.length > Resources.keyBoxAccountsLimit ? [Resources.keyBoxMoreButton] : [], Resources.cancelButton];
    const cancelId = buttons.length - 1;
    const { response } = await this.window.askAsync({
      type: Resources.noneBoxType,
      message: Resources.formatPopUpKeyQuestion(origin, frameOrigin),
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
