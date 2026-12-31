/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { Resources } from "../../resources.js";
import type { IWebViewGuest } from "../interfaces/i-web-view-guest.js";

export class WebViewGuestLogins {
  public static hide(guest: IWebViewGuest): void {
    const setAttribute = guest.setAttribute.bind(guest);
    const dispatchEvent = guest.dispatchEvent.bind(guest);
    guest.setAttribute = (name, value): void => setAttribute(name, name === Resources.webViewSourceAttribute ? WebViewGuestLogins.without(value) : value);
    guest.dispatchEvent = (event): boolean => {
      WebViewGuestLogins.hideIn(event);
      return dispatchEvent(event);
    };
  }

  private static hideIn(event: Event): void {
    const values: readonly unknown[] = Object.values(event);
    for (const holder of [event, ...values.filter(t => Object.isObject(t))])
      for (const [field, value] of Object.entries(holder))
        if (Object.isString(value) && WebViewGuestLogins.without(value) !== value)
          Reflect.set(holder, field, WebViewGuestLogins.without(value));
  }

  private static without(text: string): string {
    return text.replaceAll(Resources.loginInText, String.empty);
  }
}
