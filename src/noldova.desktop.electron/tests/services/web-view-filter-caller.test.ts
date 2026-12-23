/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Failure, FailureCode, Response, ShellMethods, type WebViewCutAddress, WebViewDocument, WebViewRequest, WebViewResourceType, WebViewVerdict } from "@noldova/desktop.protocol";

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
    const answerAsync = (verdict: string): Promise<WebViewVerdict | WebViewCutAddress> => {
      connection.answers.set(ShellMethods.webViewFilterRequests.text, Response.success("r", [verdict]));
      return caller.judgeAsync(WebViewFilterCallerTests.REQUEST);
    };

    const verdicts = [await answerAsync("Allow"), await answerAsync("Block")];
    connection.answers.set(ShellMethods.webViewInjectRequest.text, Response.success("r", { styles: ".ad {}" }));
    const injection = await caller.readInjectionAsync(WebViewFilterCallerTests.DOCUMENT);
    connection.answers.set(ShellMethods.webViewInjectRequest.text, Response.success("r", null));
    const none = await caller.readInjectionAsync(WebViewFilterCallerTests.DOCUMENT);

    Assert.areEqual("Allow,Block", verdicts.join(","));
    Assert.areEqual("{\"styles\":\".ad {}\"}", JSON.stringify(injection?.toJson()));
    Assert.isNull(none);
    Assert.areEqual("500,500,1500,1500", connection.timeouts.join(","));
    Assert.areEqual(JSON.stringify([[WebViewFilterCallerTests.REQUEST.toJson()], WebViewFilterCallerTests.DOCUMENT.toJson()]), JSON.stringify([connection.payloads[0], connection.payloads[2]]));
    Assert.areEqual(String.empty, logs.join(","));
  }

  @TestMethod
  public async allowsWhatTheRuntimeDoesNotAnswerAndLogsItOnceUntilItDoesAndNothingWhileNoneIsConnected(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const logs: string[] = [];
    const caller = new WebViewFilterCaller(new RuntimeCaller(() => connection), t => logs.push(t));
    const unconnected = new WebViewFilterCaller(new RuntimeCaller(() => null), t => logs.push(t));
    const answers = [Response.failure("r", new Failure(FailureCode.DeadlineExceeded, "Too slow.")), Response.failure("r", new Failure(FailureCode.DeadlineExceeded, "Too slow.")), Response.success("r", ["Allow"]),
      Response.failure("r", new Failure(FailureCode.Internal, "Broken."))];
    connection.deferred.set(ShellMethods.webViewFilterRequests.text, () => Promise.resolve(answers.shift() ?? Response.success("r", ["Block"])));
    const verdicts: (WebViewVerdict | WebViewCutAddress)[] = [];

    for (let index = 0; index < 4; index++)
      verdicts.push(await caller.judgeAsync(WebViewFilterCallerTests.REQUEST));
    verdicts.push(await unconnected.judgeAsync(WebViewFilterCallerTests.REQUEST));
    const injection = await unconnected.readInjectionAsync(WebViewFilterCallerTests.DOCUMENT);

    const unanswered = (reason: string): string => `The runtime didn't answer desktop.webViewFilterRequests, so a web view loads without its module's filter until it does: ${reason}`;
    Assert.areEqual("Allow,Allow,Allow,Allow,Allow", verdicts.join(","));
    Assert.isNull(injection);
    Assert.areEqual([unanswered("Too slow."), unanswered("Broken.")].join("|"), logs.join("|"));
  }

  @TestMethod
  public async sendsTheFirstRequestOfATurnAtOnceAndTheRestTogetherAtItsEndEachWithItsOwnAnswer(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const caller = new WebViewFilterCaller(new RuntimeCaller(() => connection), () => undefined);
    const answers = [["Allow"], ["Block", 7, null], ["Block"]];
    connection.deferred.set(ShellMethods.webViewFilterRequests.text, () => Promise.resolve(Response.success("r", answers.shift() ?? null)));
    const late = Promise.withResolvers<Response>();
    connection.deferred.set(ShellMethods.webViewFilterAnswer.text, () => late.promise);
    const settled: string[] = [];
    const askAsync = async (name: string): Promise<void> => {
      settled.push(`${name} ${WebViewFilterCallerTests.describe(await caller.judgeAsync(WebViewFilterCallerTests.requestOf(name)))}`);
    };

    const first = askAsync("a");
    const atOnce = WebViewFilterCallerTests.asked(connection).join("|");
    const rest = ["b", "c", "d"].map(t => askAsync(t));
    await Promise.all([first, rest[0], rest[2]]);
    const before = settled.toSorted().join(",");
    late.resolve(Response.success("r", "Block"));
    await Promise.all(rest);
    await askAsync("e");

    Assert.areEqual("a", atOnce);
    Assert.areEqual("a Allow,b Block,d Allow", before);
    Assert.areEqual("c Block,e Block", settled.slice(3).join(","));
    Assert.areEqual("a|b,c,d|e", WebViewFilterCallerTests.asked(connection).join("|"));
    Assert.areEqual("7", String(connection.payloads[2]));
  }

  @TestMethod
  public async startsTheNextMessageInTheSameTurnOnceOneHoldsItsMostRequestsOrAddresses(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const caller = new WebViewFilterCaller(new RuntimeCaller(() => connection), () => undefined);
    connection.answers.set(ShellMethods.webViewFilterRequests.text, Response.success("r", []));
    const ask = (names: readonly string[]): Promise<WebViewVerdict | WebViewCutAddress>[] => names.map(t => caller.judgeAsync(WebViewFilterCallerTests.requestOf(t)));

    const many = ask(Array.from({ length: 66 }, (_, index) => `n${index}`));
    const inTurn = WebViewFilterCallerTests.asked(connection).map(t => t.split(",").length).join(",");
    const verdicts = await Promise.all(many);
    connection.payloads.length = 0;
    await Promise.all(ask(["first", "small", "x".repeat(300_000), "last"]));

    Assert.areEqual("1,64", inTurn);
    Assert.isTrue(verdicts.every(t => t === WebViewVerdict.Allow));
    Assert.areEqual("5,5,300000,4", WebViewFilterCallerTests.asked(connection).map(t => t.length).join(","));
  }

  @TestMethod
  public async readsACutAddressGivenAtOnceOrLateAndAllowsAnObjectThatIsNone(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const caller = new WebViewFilterCaller(new RuntimeCaller(() => connection), () => undefined);
    const answers = [[{ url: "https://example.com/once" }], [1], [{ url: 2 }]];
    connection.deferred.set(ShellMethods.webViewFilterRequests.text, () => Promise.resolve(Response.success("r", answers.shift() ?? null)));
    connection.answers.set(ShellMethods.webViewFilterAnswer.text, Response.success("r", { url: "https://example.com/late" }));
    const verdicts: string[] = [];

    for (let index = 0; index < 3; index++)
      verdicts.push(WebViewFilterCallerTests.describe(await caller.judgeAsync(WebViewFilterCallerTests.REQUEST)));

    Assert.areEqual("https://example.com/once,https://example.com/late,Allow", verdicts.join(","));
  }

  private static describe(verdict: WebViewVerdict | WebViewCutAddress): string {
    return Object.isString(verdict) ? verdict : verdict.url;
  }

  private static requestOf(name: string): WebViewRequest {
    return new WebViewRequest("1", `https://example.com/${name}`, WebViewResourceType.Image, "https://example.com");
  }

  private static asked(connection: FakeRuntimeConnection): string[] {
    return connection.payloads.filter(t => Array.isArray(t)).map(t => t.map(u => WebViewRequest.fromJson(u).url.slice(20)).join(","));
  }
}
