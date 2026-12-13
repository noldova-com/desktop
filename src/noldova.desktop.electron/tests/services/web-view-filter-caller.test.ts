/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Failure, FailureCode, Response, ShellMethods, WebViewDocument, WebViewRequest, WebViewResourceType } from "@noldova/desktop.protocol";

import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { WebViewFilterCaller } from "../../src/services/web-view-filter-caller.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";

@TestClass
export class WebViewFilterCallerTests {
  private static readonly REQUEST: WebViewRequest = new WebViewRequest("1", "https://ads.example/ad.js", WebViewResourceType.Script, "https://example.com");
  private static readonly DOCUMENT: WebViewDocument = new WebViewDocument("1", "https://example.com/");

  @TestMethod
  public async asksTheRuntimeWithinItsTimeAndBlocksOnlyOnItsWord(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const logs: string[] = [];
    const caller = new WebViewFilterCaller(new RuntimeCaller(() => connection), t => logs.push(t));
    const answerAsync = (verdict: string): Promise<boolean> => {
      connection.answers.set(ShellMethods.webViewFilterRequest.text, Response.success("r", verdict));
      return caller.allowsAsync(WebViewFilterCallerTests.REQUEST);
    };

    const allows = [await answerAsync("Allow"), await answerAsync("Block")];
    connection.answers.set(ShellMethods.webViewInjectRequest.text, Response.success("r", { styles: ".ad {}" }));
    const injection = await caller.readInjectionAsync(WebViewFilterCallerTests.DOCUMENT);
    connection.answers.set(ShellMethods.webViewInjectRequest.text, Response.success("r", null));
    const none = await caller.readInjectionAsync(WebViewFilterCallerTests.DOCUMENT);

    Assert.areEqual("true,false", allows.join(","));
    Assert.areEqual("{\"styles\":\".ad {}\"}", JSON.stringify(injection?.toJson()));
    Assert.isNull(none);
    Assert.areEqual("500,500,1500,1500", connection.timeouts.join(","));
    Assert.areEqual(JSON.stringify([WebViewFilterCallerTests.REQUEST.toJson(), WebViewFilterCallerTests.DOCUMENT.toJson()]), JSON.stringify([connection.payloads[0], connection.payloads[2]]));
    Assert.areEqual(String.empty, logs.join(","));
  }

  @TestMethod
  public async allowsWhatTheRuntimeDoesNotAnswerAndLogsItOnceUntilItDoesAndNothingWhileNoneIsConnected(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const logs: string[] = [];
    const caller = new WebViewFilterCaller(new RuntimeCaller(() => connection), t => logs.push(t));
    const unconnected = new WebViewFilterCaller(new RuntimeCaller(() => null), t => logs.push(t));
    const answers = [Response.failure("r", new Failure(FailureCode.DeadlineExceeded, "Too slow.")), Response.failure("r", new Failure(FailureCode.DeadlineExceeded, "Too slow.")), Response.success("r", "Allow"),
      Response.failure("r", new Failure(FailureCode.Internal, "Broken."))];
    connection.deferred.set(ShellMethods.webViewFilterRequest.text, () => Promise.resolve(answers.shift() ?? Response.success("r", "Block")));
    const allows: boolean[] = [];

    for (let index = 0; index < 4; index++)
      allows.push(await caller.allowsAsync(WebViewFilterCallerTests.REQUEST));
    allows.push(await unconnected.allowsAsync(WebViewFilterCallerTests.REQUEST));
    const injection = await unconnected.readInjectionAsync(WebViewFilterCallerTests.DOCUMENT);

    const unanswered = (reason: string): string => `The runtime didn't answer desktop.webViewFilterRequest, so a web view loads without its module's filter until it does: ${reason}`;
    Assert.areEqual("true,true,true,true,true", allows.join(","));
    Assert.isNull(injection);
    Assert.areEqual([unanswered("Too slow."), unanswered("Broken.")].join("|"), logs.join("|"));
  }
}
