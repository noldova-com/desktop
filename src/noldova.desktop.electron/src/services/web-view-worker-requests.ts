/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewRedirect } from "../interfaces/i-web-view-redirect.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewRequestAnswer } from "../interfaces/i-web-view-request-answer.js";
import type { IWebViewRequestJudge } from "../interfaces/i-web-view-request-judge.js";
import type { IWebViewResponseAnswer } from "../interfaces/i-web-view-response-answer.js";
import { Resources } from "../resources.js";

export class WebViewWorkerRequests {
  private readonly judges: Map<number, readonly IWebViewRequestJudge[]> = new Map();

  public static findPages(request: IWebViewRequest, pages: readonly IWebViewRequestJudge[]): readonly IWebViewRequestJudge[] {
    const origin = request.initiatorOrigin;
    if (Object.isNumber(request.webContentsId) || Object.isUndefined(origin) || request.resourceType === Resources.mainFrameResource || request.resourceType === Resources.subFrameResource)
      return [];
    return pages.filter(({ contents }) => !Object.isNull(contents) && !contents.isDestroyed() && contents.readFrameOrigins().includes(origin));
  }

  public async judgeRequestAsync(request: IWebViewRequest, pages: readonly IWebViewRequestJudge[]): Promise<IWebViewRequestAnswer> {
    this.judges.set(request.id, pages);
    if (request.url.startsWith(Resources.dataScheme))
      return { cancel: pages.length === 0 };
    const answers = await Promise.all(pages.map(t => t.judgeRequestAsync(request)));
    if (answers.length === 0 || answers.some(t => t.cancel))
      return { cancel: true };
    return answers.find(t => !Object.isUndefined(t.redirectURL)) ?? { cancel: false };
  }

  public async judgeResponseAsync(request: IWebViewRequest, pages: readonly IWebViewRequestJudge[]): Promise<IWebViewResponseAnswer> {
    const judges = (this.judges.get(request.id) ?? []).filter(t => pages.includes(t));
    const answers = await Promise.all(judges.map(t => t.judgeResponseAsync(request)));
    return { cancel: answers.length === 0 || answers.some(t => t.cancel) };
  }

  public isJudged(requestId: number): boolean {
    return this.judges.has(requestId);
  }

  public noteRedirect(redirect: IWebViewRedirect): void {
    for (const judge of this.judges.get(redirect.id) ?? [])
      judge.noteRedirect(redirect);
  }

  public endRequest(requestId: number): void {
    this.judges.delete(requestId);
  }
}
