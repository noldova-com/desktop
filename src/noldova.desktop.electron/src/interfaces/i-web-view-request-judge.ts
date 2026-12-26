/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewContents } from "./i-web-view-contents.js";
import type { IWebViewRedirect } from "./i-web-view-redirect.js";
import type { IWebViewRequest } from "./i-web-view-request.js";
import type { IWebViewRequestAnswer } from "./i-web-view-request-answer.js";
import type { IWebViewResponseAnswer } from "./i-web-view-response-answer.js";

export interface IWebViewRequestJudge {
  readonly contents: IWebViewContents | null;
  judgeRequestAsync(request: IWebViewRequest): Promise<IWebViewRequestAnswer>;
  judgeResponseAsync(request: IWebViewRequest): Promise<IWebViewResponseAnswer>;
  noteRedirect(redirect: IWebViewRedirect): void;
}
