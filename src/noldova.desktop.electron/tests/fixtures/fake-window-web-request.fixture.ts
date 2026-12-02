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
  public readonly answers: boolean[] = [];
  private listener: Listener | null = null;

  public onBeforeRequest(filter: { readonly urls: string[] }, listener: Listener): void {
    this.filters.push(filter.urls.join(","));
    this.listener = listener;
  }

  public async isCancelledAsync(url: string, contents?: number, origin?: string): Promise<boolean> {
    await this.listener?.({ url, ...Object.isUndefined(contents) ? {} : { webContentsId: contents }, frame: Object.isUndefined(origin) ? null : { origin } },
      t => this.answers.push(t.cancel));
    return this.answers.at(-1) ?? false;
  }
}
