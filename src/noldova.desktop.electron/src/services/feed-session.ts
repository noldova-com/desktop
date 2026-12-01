/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IFeedNetSession } from "../interfaces/i-feed-net-session.js";
import type { IFeedResponse } from "../interfaces/i-feed-response.js";
import type { FeedRequestGuard } from "./feed-request-guard.js";

export class FeedSession {
  private readonly create: () => IFeedNetSession;
  private readonly guard: FeedRequestGuard;
  private session: IFeedNetSession | undefined;
  private refuse: ((response: IFeedResponse) => void) | undefined;

  public constructor(create: () => IFeedNetSession, guard: FeedRequestGuard) {
    this.create = create;
    this.guard = guard;
    this.session = undefined;
    this.refuse = undefined;
  }

  public async fetchAsync(url: string, signal: AbortSignal): Promise<IFeedResponse> {
    const session = this.open();
    const stop = new AbortController();
    const refusal = new Promise<IFeedResponse>(resolve => {
      this.refuse = response => {
        stop.abort();
        resolve(response);
      };
    });
    try {
      return await Promise.race([refusal, session.fetch(url, { signal: AbortSignal.any([signal, stop.signal]) })]);
    }
    finally {
      this.refuse = undefined;
    }
  }

  private open(): IFeedNetSession {
    if (Object.isUndefined(this.session)) {
      const created = this.create();
      const webRequest = created.webRequest;
      this.guard.install({
        onBeforeRequest: listener => webRequest.onBeforeRequest(listener),
        onBeforeSendHeaders: listener => webRequest.onBeforeSendHeaders(listener),
        onResponseStarted: listener => webRequest.onResponseStarted(details => {
          listener(details);
          const refused = this.guard.takeRefused();
          if (!Object.isUndefined(refused))
            this.refuse?.(refused);
        }),
        onErrorOccurred: listener => webRequest.onErrorOccurred(listener)
      });
      this.session = created;
    }
    return this.session;
  }
}
