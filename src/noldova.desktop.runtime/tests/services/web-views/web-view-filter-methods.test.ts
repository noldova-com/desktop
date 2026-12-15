/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ShellEvents, WebViewCutAddress, WebViewEvent, WebViewEventKind, WebViewEvents, WebViewInjection, WebViewVerdict } from "@noldova/desktop.protocol";

import { RequestContext } from "../../../src/models/request-context.js";
import { EventRegistry } from "../../../src/services/registry/event-registry.js";
import { WebViewCenter } from "../../../src/services/web-views/web-view-center.js";
import { WebViewFilterAnswerMethod } from "../../../src/services/web-views/web-view-filter-answer-method.js";
import { WebViewFilterRequestsMethod } from "../../../src/services/web-views/web-view-filter-requests-method.js";
import { WebViewInjectRequestMethod } from "../../../src/services/web-views/web-view-inject-request-method.js";
import { WebViewVerdicts } from "../../../src/services/web-views/web-view-verdicts.js";
import { EventSinkFixture } from "../../fixtures/event-sink.fixture.js";
import { MockedTimersFixture } from "../../fixtures/mocked-timers.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class WebViewFilterMethodsTests {
  private static readonly MAIN: number = 7;

  @TestMethod
  public async asksOnlyTheFilterOfTheModuleThatOwnsTheViewAndOnlyForTheMainProcess(): Promise<void> {
    const center = WebViewFilterMethodsTests.create();
    const asked: string[] = [];
    for (const module of ["notes", "files"])
      center.filter(module, {
        judge: t => {
          asked.push(`${module} ${t.viewId}`);
          return WebViewVerdict.Block;
        },
        injectAsync: t => {
          asked.push(`${module} ${t.viewId} ${t.url}`);
          return Promise.resolve(new WebViewInjection(`.${module} {}`));
        }
      });
    const judge = new WebViewFilterRequestsMethod(new WebViewVerdicts(center));
    const inject = new WebViewInjectRequestMethod(center);

    const verdicts = [
      await judge.handleAsync(WebViewFilterMethodsTests.request("1")),
      await judge.handleAsync(WebViewFilterMethodsTests.request("2")),
      await judge.handleAsync(WebViewFilterMethodsTests.request("9")),
      await judge.handleAsync(WebViewFilterMethodsTests.request("1", WebViewFilterMethodsTests.MAIN + 1))
    ];
    const injections = [
      await inject.handleAsync(WebViewFilterMethodsTests.document("2")),
      await inject.handleAsync(WebViewFilterMethodsTests.document("9")),
      await inject.handleAsync(WebViewFilterMethodsTests.document("2", WebViewFilterMethodsTests.MAIN + 1))
    ];

    Assert.areEqual("Block,Block,Allow,Allow", verdicts.join(","));
    Assert.areEqual("[{\"styles\":\".files {}\"},null,null]", JSON.stringify(injections));
    Assert.areEqual("notes 1,files 2,files 2 https://example.com/", asked.join(","));
  }

  @TestMethod
  public async replacesAModulesFilterByItsNextAndKeepsThatOneWhenTheFirstIsReleased(): Promise<void> {
    const center = WebViewFilterMethodsTests.create();
    const judge = new WebViewFilterRequestsMethod(new WebViewVerdicts(center));
    const verdictAsync = async (): Promise<string> => String(await judge.handleAsync(WebViewFilterMethodsTests.request("1")));

    const before = await verdictAsync();
    const releaseFirst = center.filter("notes", { judge: () => WebViewVerdict.Allow });
    const releaseSecond = center.filter("notes", { judge: () => WebViewVerdict.Block });
    releaseFirst();
    const replaced = await verdictAsync();
    releaseSecond();
    const released = await verdictAsync();
    center.filter("clock", { judge: () => WebViewVerdict.Block })();

    Assert.areEqual("Allow,Block,Allow", [before, replaced, released].join(","));
  }

  @TestMethod
  public async refusesAPayloadThatIsNoRequestOrDocument(): Promise<void> {
    const center = WebViewFilterMethodsTests.create();

    await Assert.throwsAsync(() => new WebViewFilterRequestsMethod(new WebViewVerdicts(center)).handleAsync(WebViewFilterMethodsTests.context({ viewId: "1" })), JsonException);
    await Assert.throwsAsync(() => new WebViewInjectRequestMethod(center).handleAsync(WebViewFilterMethodsTests.context({ viewId: "1" })), JsonException);
  }

  @TestMethod
  public async failsARequestItCantReadForAReasonOfItsOwn(): Promise<void> {
    const broken = {
      get viewId(): string {
        throw new TypeError("Not read.");
      }
    };

    await Assert.throwsAsync(() => new WebViewVerdicts(WebViewFilterMethodsTests.create()).judgeAsync(WebViewFilterMethodsTests.MAIN, [broken]), TypeError);
  }

  @TestMethod
  public async givesEachRequestOfAListItsOwnVerdictAndALaterOneByItsNumberOnceAndOnlyToItsConnection(): Promise<void> {
    using timers = new MockedTimersFixture();
    const center = WebViewFilterMethodsTests.create();
    const slow = [Promise.withResolvers<WebViewVerdict>(), Promise.withResolvers<WebViewVerdict>(), Promise.withResolvers<WebViewVerdict>()];
    const waiting = [...slow];
    center.filter("notes", {
      judge: t => {
        if (t.url.endsWith("broken"))
          throw new Error("No lists.");
        return t.url.endsWith("slow") ? waiting.shift()?.promise ?? WebViewVerdict.Allow : Promise.resolve(WebViewVerdict.Block);
      }
    });
    const verdicts = new WebViewVerdicts(center);
    const answer = new WebViewFilterAnswerMethod(verdicts);
    const takeAsync = async (id: JsonValue, connection?: number): Promise<string> => String(await answer.handleAsync(WebViewFilterMethodsTests.context(id, connection)));
    const questions = ["a", "slow", "broken", "slow", "b", "slow"].map(t => WebViewFilterMethodsTests.question("1", `https://ads.example/${t}`));

    const first = await new WebViewFilterRequestsMethod(verdicts).handleAsync(WebViewFilterMethodsTests.context([...questions, { viewId: "1" }]));
    for (const { resolve } of slow)
      resolve(WebViewVerdict.Block);
    const taken = [await takeAsync(1, WebViewFilterMethodsTests.MAIN + 1), await takeAsync(1), await takeAsync(1), await takeAsync(2), await takeAsync("2"), await takeAsync(9)];
    timers.tick(2_000);
    const forgotten = await takeAsync(3);

    Assert.areEqual("[\"Block\",1,\"Allow\",2,\"Block\",3,\"Allow\"]", JSON.stringify(first));
    Assert.areEqual("Allow,Block,Allow,Block,Allow,Allow|Allow", `${taken.join(",")}|${forgotten}`);
  }

  @TestMethod
  public async givesACutAddressInItsWireFormAtOnceAndLate(): Promise<void> {
    using _timers = new MockedTimersFixture();
    const center = WebViewFilterMethodsTests.create();
    const late = Promise.withResolvers<WebViewCutAddress>();
    center.filter("notes", { judge: t => t.url.endsWith("?a=1") ? new WebViewCutAddress("https://example.com/") : late.promise });
    const verdicts = new WebViewVerdicts(center);
    const questions = ["https://example.com/?a=1", "https://example.com/?b=1"].map(t => WebViewFilterMethodsTests.question("1", t));

    const first = await new WebViewFilterRequestsMethod(verdicts).handleAsync(WebViewFilterMethodsTests.context(questions));
    late.resolve(new WebViewCutAddress("https://example.com/"));
    const taken = await new WebViewFilterAnswerMethod(verdicts).handleAsync(WebViewFilterMethodsTests.context(1));

    Assert.areEqual("[[{\"url\":\"https://example.com/\"},1],{\"url\":\"https://example.com/\"}]", JSON.stringify([first, taken]));
  }

  private static create(): WebViewCenter {
    const center = new WebViewCenter(new TextOutputFixture(), new EventRegistry(new EventSinkFixture()).declare(ShellEvents.webViewCommand));
    center.attach("notes");
    center.attach("files");
    center.check(WebViewFilterMethodsTests.MAIN);
    center.receive(WebViewFilterMethodsTests.MAIN, new WebViewEvents([
      new WebViewEvent("notes", "1", WebViewEventKind.Opened, { pane: { name: "notes.note" }, profileKey: "workspace-1" }),
      new WebViewEvent("files", "2", WebViewEventKind.Opened, { pane: { name: "files.list" }, profileKey: "workspace-1" })
    ]));
    return center;
  }

  private static request(viewId: string, connection: number = WebViewFilterMethodsTests.MAIN): RequestContext {
    return WebViewFilterMethodsTests.context([WebViewFilterMethodsTests.question(viewId, "https://ads.example/ad.js")], connection);
  }

  private static question(viewId: string, url: string): JsonValue {
    return { viewId, url, resourceType: "Script", pageOrigin: "https://example.com" };
  }

  private static document(viewId: string, connection: number = WebViewFilterMethodsTests.MAIN): RequestContext {
    return WebViewFilterMethodsTests.context({ viewId, url: "https://example.com/" }, connection);
  }

  private static context(payload: JsonValue, connection: number = WebViewFilterMethodsTests.MAIN): RequestContext {
    return new RequestContext("main", payload, new AbortController().signal, connection);
  }
}
