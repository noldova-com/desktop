/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewRedirect } from "../../src/interfaces/i-web-view-redirect.js";
import type { IWebViewRequestAnswer } from "../../src/interfaces/i-web-view-request-answer.js";
import type { IWebViewRequestJudge } from "../../src/interfaces/i-web-view-request-judge.js";
import type { IWebViewResponseAnswer } from "../../src/interfaces/i-web-view-response-answer.js";
import { FakeWebViewContents } from "./fake-web-view-contents.fixture.js";

export class FakeWebViewRequestJudge implements IWebViewRequestJudge {
  public contents: FakeWebViewContents | null = new FakeWebViewContents(1);
  public answer: IWebViewRequestAnswer;
  public allowsResponses: boolean = true;
  public readonly redirects: string[] = [];

  public constructor(answer: IWebViewRequestAnswer = { cancel: false }, origins: readonly string[] = []) {
    this.answer = answer;
    if (this.contents !== null)
      this.contents.frameOrigins = origins;
  }

  public judgeRequestAsync(): Promise<IWebViewRequestAnswer> {
    return Promise.resolve(this.answer);
  }

  public judgeResponseAsync(): Promise<IWebViewResponseAnswer> {
    return Promise.resolve({ cancel: !this.allowsResponses });
  }

  public noteRedirect(redirect: IWebViewRedirect): void {
    this.redirects.push(redirect.redirectURL);
  }
}
