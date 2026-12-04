/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IFeedResponse } from "../interfaces/i-feed-response.js";

export class RefusedFeedResponse implements IFeedResponse {
  public readonly ok: boolean;
  public readonly status: number;
  public readonly url: string;
  public readonly body: null;

  public constructor(status: number, url: string) {
    this.ok = false;
    this.status = status;
    this.url = url;
    this.body = null;
  }

  public text(): Promise<string> {
    return Promise.resolve(String.empty);
  }
}
