/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

import "@noldova/context.core";

import type { WebViewHandle } from "../models/web-view-handle.js";

@Injectable({ providedIn: "root" })
export class WebViewFocusService {
  private readonly handles: WeakMap<HTMLElement, WebViewHandle> = new WeakMap();

  public add(handle: WebViewHandle): void {
    this.handles.set(handle.guest, handle);
  }

  public focus(element: HTMLElement): void {
    const handle = this.handles.get(element);
    if (Object.isUndefined(handle))
      element.focus();
    else
      handle.focus();
  }
}
