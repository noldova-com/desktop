/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewWorkerRequests } from "../../src/services/web-view-worker-requests.js";
import { FakeWebViewRequestJudge } from "../fixtures/fake-web-view-request-judge.fixture.js";

@TestClass
export class WebViewWorkerRequestsTests {
  private static readonly REQUEST: IWebViewRequest = { id: 1, url: "https://example.com/a.js", resourceType: "script", initiatorOrigin: "https://example.com" };

  @TestMethod
  public findsThePagesThatShowTheOriginThatAskedAndNoneThatIsGone(): void {
    const shows = new FakeWebViewRequestJudge(undefined, ["https://example.com"]);
    const other = new FakeWebViewRequestJudge(undefined, ["https://example.net"]);
    const empty = new FakeWebViewRequestJudge();
    empty.contents = null;
    const gone = new FakeWebViewRequestJudge(undefined, ["https://example.com"]);
    if (!Object.isNull(gone.contents))
      gone.contents.destroyed = true;

    const found = WebViewWorkerRequests.findPages(WebViewWorkerRequestsTests.REQUEST, [other, empty, gone, shows]);

    Assert.areEqual(1, found.length);
    Assert.isTrue(found[0] === shows);
  }

  @TestMethod
  public findsNoPageForAPageOrFrameARequestThatNamesItsPageAndOneThatNamesNoOrigin(): void {
    const shows = new FakeWebViewRequestJudge(undefined, ["https://example.com"]);
    const requests: readonly IWebViewRequest[] = [
      { ...WebViewWorkerRequestsTests.REQUEST, resourceType: "mainFrame" },
      { ...WebViewWorkerRequestsTests.REQUEST, resourceType: "subFrame" },
      { ...WebViewWorkerRequestsTests.REQUEST, webContentsId: 9 },
      { id: 1, url: "https://example.com/a.js", resourceType: "script" }
    ];

    Assert.areEqual("0,0,0,0", requests.map(t => WebViewWorkerRequests.findPages(t, [shows]).length).join(","));
  }

  @TestMethod
  @TestData("", true, null)
  @TestData("allow", false, null)
  @TestData("allow,allow", false, null)
  @TestData("allow,block", true, null)
  @TestData("cut,block", true, null)
  @TestData("allow,cut", false, "https://example.com/cut")
  public async allowsARequestOnlyWhenEveryPageDoes(pages: string, isRefused: boolean, redirect: string | null): Promise<void> {
    const judges = pages.split(",").filter(t => t.length > 0).map(t => new FakeWebViewRequestJudge({ cancel: t === "block", ...t === "cut" ? { redirectURL: "https://example.com/cut" } : {} }));

    const answer = await new WebViewWorkerRequests().judgeRequestAsync(WebViewWorkerRequestsTests.REQUEST, judges);

    Assert.areEqual(isRefused, answer.cancel);
    Assert.areEqual(redirect, answer.redirectURL ?? null);
  }

  @TestMethod
  @TestData(0, true)
  @TestData(1, false)
  public async letsTheCodeOfADataWorkerThroughWithoutAskingAPageThatShowsTheOrigin(count: number, isRefused: boolean): Promise<void> {
    const requests = new WebViewWorkerRequests();
    const pages = Array.from({ length: count }, () => new FakeWebViewRequestJudge({ cancel: true }));

    const before = requests.isJudged(1);
    const answer = await requests.judgeRequestAsync({ ...WebViewWorkerRequestsTests.REQUEST, url: `data:text/javascript,${"a".repeat(40_000)}` }, pages);
    const judged = requests.isJudged(1);
    requests.endRequest(1);

    Assert.areEqual(isRefused, answer.cancel);
    Assert.areEqual("false,true,false", [before, judged, requests.isJudged(1)].join(","));
  }

  @TestMethod
  public async letsOnlyThePagesThatJudgedTheRequestAndStillShowItsOriginJudgeTheResponse(): Promise<void> {
    const requests = new WebViewWorkerRequests();
    const [first, second, late] = [new FakeWebViewRequestJudge(), new FakeWebViewRequestJudge(), new FakeWebViewRequestJudge()];
    const request = WebViewWorkerRequestsTests.REQUEST;
    const refuses = async (pages: readonly FakeWebViewRequestJudge[]): Promise<boolean> => (await requests.judgeResponseAsync(request, pages)).cancel;
    const redirect = { id: 1, url: request.url, redirectURL: "https://example.com/b.js" };

    const unknown = await refuses([first]);
    requests.noteRedirect(redirect);
    await requests.judgeRequestAsync(request, [first, second]);
    requests.noteRedirect(redirect);
    late.allowsResponses = false;
    const both = await refuses([first, second, late]);
    const left = await refuses([late]);
    second.allowsResponses = false;
    const disagree = await refuses([first, second]);
    const one = await refuses([first]);
    requests.endRequest(1);
    const ended = await refuses([first]);

    Assert.areEqual("true,false,true,true,false,true", [unknown, both, left, disagree, one, ended].join(","));
    Assert.areEqual("https://example.com/b.js|https://example.com/b.js|", [first, second, late].map(t => t.redirects.join(",")).join("|"));
  }
}
