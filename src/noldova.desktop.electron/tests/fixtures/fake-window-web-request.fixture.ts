/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWindowWebRequest } from "@noldova/desktop.electron";

type Listener = Parameters<IWindowWebRequest["onBeforeRequest"]>[1];

export class FakeWindowWebRequest implements IWindowWebRequest {
  public readonly filters: string[] = [];
  private listener: Listener | null = null;

  public onBeforeRequest(filter: { readonly urls: string[] }, listener: Listener): void {
    this.filters.push(filter.urls.join(","));
    this.listener = listener;
  }

  public isCancelledAsync(url: string, contents?: number, origin?: string): Promise<boolean> {
    const listener = this.listener;
    return new Promise(resolve => {
      listener?.({ url, ...Object.isUndefined(contents) ? {} : { webContentsId: contents }, frame: Object.isUndefined(origin) ? null : { origin } }, t => resolve(t.cancel));
    });
  }
}
