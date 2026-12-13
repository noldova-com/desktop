/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException, type JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ShellEvents, WebViewEvent, WebViewEventKind, WebViewEvents, WebViewInjection, WebViewVerdict } from "@noldova/desktop.protocol";

import { RequestContext } from "../../../src/models/request-context.js";
import { EventRegistry } from "../../../src/services/registry/event-registry.js";
import { WebViewCenter } from "../../../src/services/web-views/web-view-center.js";
import { WebViewFilterRequestMethod } from "../../../src/services/web-views/web-view-filter-request-method.js";
import { WebViewInjectRequestMethod } from "../../../src/services/web-views/web-view-inject-request-method.js";
import { EventSinkFixture } from "../../fixtures/event-sink.fixture.js";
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
    const judge = new WebViewFilterRequestMethod(center);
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
    const judge = new WebViewFilterRequestMethod(center);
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

    Assert.throws(() => new WebViewFilterRequestMethod(center).handleAsync(WebViewFilterMethodsTests.context({ viewId: "1" })), JsonException);
    await Assert.throwsAsync(() => new WebViewInjectRequestMethod(center).handleAsync(WebViewFilterMethodsTests.context({ viewId: "1" })), JsonException);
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
    return WebViewFilterMethodsTests.context({ viewId, url: "https://ads.example/ad.js", resourceType: "Script", pageOrigin: "https://example.com" }, connection);
  }

  private static document(viewId: string, connection: number = WebViewFilterMethodsTests.MAIN): RequestContext {
    return WebViewFilterMethodsTests.context({ viewId, url: "https://example.com/" }, connection);
  }

  private static context(payload: JsonObject, connection: number = WebViewFilterMethodsTests.MAIN): RequestContext {
    return new RequestContext("main", payload, new AbortController().signal, connection);
  }
}
