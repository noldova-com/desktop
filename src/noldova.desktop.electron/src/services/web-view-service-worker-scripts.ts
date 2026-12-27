/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewResponseAnswer } from "../interfaces/i-web-view-response-answer.js";
import { Resources } from "../resources.js";
import { WebViewContentPolicy } from "./web-view-content-policy.js";

export class WebViewServiceWorkerScripts {
  private readonly requests: Set<number> = new Set();

  public note(request: IWebViewRequest): boolean {
    const name = Object.keys(request.requestHeaders ?? {}).find(t => t.toLowerCase() === Resources.serviceWorkerHeader);
    const isScript = !Object.isUndefined(name) && request.requestHeaders?.[name] === Resources.serviceWorkerScript;
    if (isScript)
      this.requests.add(request.id);
    return isScript;
  }

  public guard(request: IWebViewRequest, answer: IWebViewResponseAnswer): IWebViewResponseAnswer {
    if (answer.cancel || !this.requests.has(request.id))
      return answer;
    return { ...answer, responseHeaders: WebViewContentPolicy.add(answer.responseHeaders ?? request.responseHeaders ?? {}, Resources.serviceWorkerPolicy) };
  }

  public endRequest(requestId: number): void {
    this.requests.delete(requestId);
  }
}
