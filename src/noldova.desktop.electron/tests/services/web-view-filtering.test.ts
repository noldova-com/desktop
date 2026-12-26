/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewCutAddress, WebViewFilterDeclaration, WebViewInjection } from "@noldova/desktop.protocol";

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewFiltering } from "../../src/services/web-view-filtering.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { CrashedWebViewFrame } from "../fixtures/crashed-web-view-frame.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebViewFilterCaller } from "../fixtures/fake-web-view-filter-caller.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

@TestClass
export class WebViewFilteringTests {
  private static readonly PAGE: string = "https://example.com/";
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";
  private static readonly REMOVE: string = "Page.removeScriptToEvaluateOnNewDocument";

  private readonly caller: FakeWebViewFilterCaller = new FakeWebViewFilterCaller();
  private readonly logs: string[] = [];

  @TestMethod
  public async asksAboutEachRequestButThePageWithItsKindAndTheOriginsOfItsPageAndDocument(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(true));
    const page = new FakeWebViewFrame(1, "https://example.com");
    const frame = new FakeWebViewFrame(2, "https://frame.example", page);
    const moving = new FakeWebViewFrame(4, "https://before.example", page);
    const gone = new CrashedWebViewFrame();
    const requests: IWebViewRequest[] = [
      { id: 1, url: "https://a.example/1", resourceType: "mainFrame", frame: page },
      { id: 2, url: "https://a.example/2", resourceType: "subFrame", frame },
      { id: 3, url: "https://a.example/3", resourceType: "script", frame },
      { id: 4, url: "https://a.example/4", resourceType: "webSocket", frame: null },
      { id: 5, url: "https://a.example/5", resourceType: "speech", frame: new FakeWebViewFrame(3) },
      { id: 6, url: "https://a.example/6", resourceType: "subFrame" },
      { id: 7, url: "https://a.example/7", resourceType: "script", frame },
      { id: 8, url: "https://a.example/8", resourceType: "script", frame: moving },
      { id: 9, url: "https://a.example/9", resourceType: "subFrame", frame: new FakeWebViewFrame(5, "https://inner.example", moving) },
      { id: 10, url: "https://a.example/10", resourceType: "script", frame: gone },
      { id: 11, url: "https://a.example/11", resourceType: "xhr", initiatorOrigin: "https://worker.example" },
      { id: 12, url: "https://a.example/12", resourceType: "subFrame", webContentsId: 1, frame: gone }
    ];
    this.caller.blocked.add("https://a.example/3");
    const pages = new Map([2, 3, 4, 5, 8, 9, 10, 11, 12].map(t => [t, WebViewFilteringTests.PAGE] as const)).set(6, String.empty);
    const allows: boolean[] = [];

    for (const request of requests)
      allows.push(!(await filtering.judgeAsync(request, () => Promise.resolve(pages.get(request.id) ?? null), t => Promise.resolve(t !== moving))).cancel);

    Assert.areEqual("true,true,false,true,true,true,true,true,true,true,true,true", allows.join(","));
    Assert.areEqual([
      "1 https://a.example/2 SubFrame https://example.com https://example.com",
      "1 https://a.example/3 Script https://example.com https://frame.example",
      "1 https://a.example/4 WebSocket https://example.com null",
      "1 https://a.example/5 Other https://example.com null",
      "1 https://a.example/6 SubFrame null null",
      "1 https://a.example/7 Script null null",
      "1 https://a.example/8 Script https://example.com null",
      "1 https://a.example/9 SubFrame https://example.com null",
      "1 https://a.example/10 Script https://example.com null",
      "1 https://a.example/11 Xhr https://example.com https://worker.example",
      "1 https://a.example/12 SubFrame https://example.com null"
    ].join("|"), this.caller.requests.map(t => `${t.viewId} ${t.url} ${t.resourceType} ${t.pageOrigin} ${t.frameOrigin}`).join("|"));
  }

  @TestMethod
  public async asksNothingForAModuleThatDoesNotDeclareItOrAViewTurnedOff(): Promise<void> {
    const guest = new FakeWebViewContents(5);
    const request = { id: 1, url: "https://a.example/1", resourceType: "script" };
    const injectOnly = this.create(new WebViewFilterDeclaration(false, true));
    const requestsOnly = this.create(new WebViewFilterDeclaration(true));
    const none = this.create(null);
    const off = this.create(new WebViewFilterDeclaration(true, true));
    off.setFiltered(false);

    const answers = [await WebViewFilteringTests.judgeAsync(injectOnly, request), await WebViewFilteringTests.judgeAsync(none, request), await WebViewFilteringTests.judgeAsync(off, request)];
    for (const filtering of [requestsOnly, none, off])
      await WebViewFilteringTests.loadAsync(filtering, guest, 1, WebViewFilteringTests.PAGE);
    const asked = this.caller.requests.length + this.caller.documents.length;
    off.setFiltered(true);
    await WebViewFilteringTests.judgeAsync(off, request);

    Assert.areEqual("goes,goes,goes", answers.join(","));
    Assert.areEqual(0, asked);
    Assert.areEqual(0, guest.debugger.sent.length);
    Assert.areEqual(1, this.caller.requests.length);
  }

  @TestMethod
  public async givesThePagesScriptOnlyWhileTheViewIsFiltered(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, true));
    this.caller.injection = () => Promise.resolve(new WebViewInjection(null, "void 0;"));

    await WebViewFilteringTests.loadAsync(filtering, this.createGuest(), 1, WebViewFilteringTests.PAGE);
    const on = filtering.pageScript;
    filtering.setFiltered(false);

    Assert.isTrue(on?.includes("void 0;") === true);
    Assert.isNull(filtering.pageScript);
  }

  @TestMethod
  public async asksAboutThePagesOwnAddressOnlyWhenDeclaredAndForAGetRequestAndNeverBlocksIt(): Promise<void> {
    const pages = this.create(new WebViewFilterDeclaration(false, false, true));
    const requestsOnly = this.create(new WebViewFilterDeclaration(true));
    const page = { id: 1, url: "https://example.com/?a=1", resourceType: "mainFrame", method: "GET" };
    this.caller.blocked.add(page.url);

    const answers = [
      await WebViewFilteringTests.judgeAsync(pages, page),
      await WebViewFilteringTests.judgeAsync(pages, { ...page, method: "POST" }),
      await WebViewFilteringTests.judgeAsync(pages, { ...page, resourceType: "script" }),
      await WebViewFilteringTests.judgeAsync(requestsOnly, page)
    ];

    Assert.areEqual("goes,goes,goes,goes", answers.join(","));
    Assert.areEqual("https://example.com/?a=1 Page https://example.com null", this.caller.requests.map(t => `${t.url} ${t.resourceType} ${t.pageOrigin} ${t.frameOrigin}`).join("|"));
  }

  @TestMethod
  public async sendsARequestToTheCutAddressOncePerAddressAndLeavesAnyOtherAnswerAndMethodAlone(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(true, false, true));
    const page = { id: 1, url: "https://example.com/?a=1&b=2", resourceType: "mainFrame", method: "GET" };
    const script = { id: 2, url: "https://example.com/a.js?a=1", resourceType: "script", method: "GET" };
    this.caller.cuts.set(page.url, new WebViewCutAddress("https://example.com/?b=2"));
    this.caller.cuts.set(script.url, new WebViewCutAddress("https://example.com/a.js"));
    this.caller.cuts.set("https://example.com/other?a=1", new WebViewCutAddress("https://example.net/other"));

    const answers = [
      await WebViewFilteringTests.judgeAsync(filtering, page),
      await WebViewFilteringTests.judgeAsync(filtering, page),
      await WebViewFilteringTests.judgeAsync(filtering, { ...page, id: 3 }),
      await WebViewFilteringTests.judgeAsync(filtering, script),
      await WebViewFilteringTests.judgeAsync(filtering, { ...script, id: 4, method: "POST" }),
      await WebViewFilteringTests.judgeAsync(filtering, { ...page, id: 5, url: "https://example.com/other?a=1" })
    ];
    filtering.endRequest(page.id);
    answers.push(await WebViewFilteringTests.judgeAsync(filtering, page));

    Assert.areEqual(["https://example.com/?b=2", "goes", "https://example.com/?b=2", "https://example.com/a.js", "goes", "goes", "https://example.com/?b=2"].join(","), answers.join(","));
  }

  @TestMethod
  public async letsTheWholeAddressThroughWhenASiteSendsTheCutOneBackWithAnotherValue(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, false, true));
    const ask = (value: number, path: string = "a"): Promise<string> => {
      const url = `https://example.com/${path}?id=${value}&round=${value}`;
      this.caller.cuts.set(url, new WebViewCutAddress(`https://example.com/${path}?round=${value}`));
      return WebViewFilteringTests.judgeAsync(filtering, { id: 1, url, resourceType: "mainFrame", method: "GET" });
    };

    Assert.areEqual("https://example.com/a?round=1,goes,https://example.com/b?round=3,goes", [await ask(1), await ask(2), await ask(3, "b"), await ask(4)].join(","));
  }

  @TestMethod
  public async cutsNothingOnceTheRequestEndedOrThePageWasReplacedBeforeTheAnswerAndCutsTheNextWithItsId(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, false, true));
    const page = { id: 1, url: "https://example.com/?a=1", resourceType: "mainFrame", method: "GET" };
    this.caller.cuts.set(page.url, new WebViewCutAddress("https://example.com/"));
    const lateAsync = async (end: () => void): Promise<string> => {
      const answered = Promise.withResolvers<void>();
      this.caller.answered = answered.promise;
      const judged = WebViewFilteringTests.judgeAsync(filtering, page);
      end();
      this.caller.answered = Promise.resolve();
      const next = await WebViewFilteringTests.judgeAsync(filtering, page);
      answered.resolve();
      const late = await judged;
      filtering.endRequest(page.id);
      return `${late} ${next}`;
    };

    const answers = [await lateAsync(() => filtering.endRequest(page.id)), await lateAsync(() => filtering.endRequests())];

    Assert.areEqual("goes https://example.com/|goes https://example.com/", answers.join("|"));
  }

  @TestMethod
  public async setsThePagesScriptOnItsResponseAndItsStylesOnceItCommitsAndReplacesThemOnTheNextLoad(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, true));
    const guest = this.createGuest();
    const injections = [new WebViewInjection(".ad {}", "globalThis.fixed = 1; // first"), new WebViewInjection(null), null];
    this.caller.injection = () => Promise.resolve(injections.shift() ?? null);

    await WebViewFilteringTests.loadAsync(filtering, guest, 1, "https://example.com/first");
    const before = guest.styles.length;
    guest.url = "https://example.com/first";
    filtering.noteNavigation(guest);
    filtering.noteNavigation(guest);
    await WebViewFilteringTests.loadAsync(filtering, guest, 2, "https://example.com/second");
    filtering.noteNavigation(guest);
    await WebViewFilteringTests.loadAsync(filtering, guest, 3, "https://example.com/third");
    filtering.noteNavigation(guest);

    Assert.areEqual(0, before);
    Assert.areEqual(".ad {}", guest.styles.join("|"));
    Assert.areEqual("1 https://example.com/first,1 https://example.com/second,1 https://example.com/third", this.caller.documents.map(t => `${t.viewId} ${t.url}`).join(","));
    Assert.areEqual(JSON.stringify([
      { method: WebViewFilteringTests.ADD, params: { source: "if (self.origin === \"https://example.com\") (() => {\nglobalThis.fixed = 1; // first\n})();" } },
      { method: WebViewFilteringTests.REMOVE, params: { identifier: "script-1" } }
    ]), JSON.stringify(guest.debugger.sent));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async injectsOnlyOnTheLoadsOwnLastResponseAndOnlyForTheNewestLoad(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, true));
    const guest = this.createGuest();
    const late = Promise.withResolvers<WebViewInjection | null>();
    const injections = [Promise.resolve(new WebViewInjection(null, "redirected")), late.promise, Promise.resolve(new WebViewInjection(null, "newest"))];
    this.caller.injection = () => injections.shift() ?? Promise.resolve(null);

    filtering.startLoad({ id: 1, url: "https://example.com/old", resourceType: "mainFrame" });
    await filtering.injectAsync(guest, { id: 1, url: "https://example.com/old", resourceType: "mainFrame", statusCode: 302 });
    filtering.startLoad({ id: 1, url: "https://example.com/new", resourceType: "mainFrame" });
    await filtering.injectAsync(guest, { id: 9, url: "https://example.com/a.js", resourceType: "script", statusCode: 200 });
    const superseded = filtering.injectAsync(guest, { id: 1, url: "https://example.com/new", resourceType: "mainFrame" });
    const before = guest.debugger.sent.length;
    await WebViewFilteringTests.loadAsync(filtering, guest, 2, "https://example.com/other");
    late.resolve(new WebViewInjection(".late {}", "late"));
    await superseded;
    await filtering.injectAsync(guest, { id: 2, url: "https://example.com/other", resourceType: "mainFrame", statusCode: 200 });
    guest.url = "https://example.com/other";
    filtering.noteNavigation(guest);

    Assert.areEqual(0, before);
    Assert.areEqual("newest", guest.debugger.sent.map(t => String(Reflect.get(t.params, "source")).split("\n")[1]).join(","));
    Assert.areEqual(0, guest.styles.length);
  }

  @TestMethod
  public async removesAReplacedScriptWhoseIdentifierComesLate(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, true));
    const guest = this.createGuest();
    const added = Promise.withResolvers<unknown>();
    guest.debugger.replies.set(WebViewFilteringTests.ADD, () => added.promise);
    guest.debugger.replies.set(WebViewFilteringTests.REMOVE, () => Promise.reject(new Error("Script not found")));
    const injections = [new WebViewInjection(null, "void 0;"), null];
    this.caller.injection = () => Promise.resolve(injections.shift() ?? null);

    await WebViewFilteringTests.loadAsync(filtering, guest, 1, WebViewFilteringTests.PAGE);
    await WebViewFilteringTests.loadAsync(filtering, guest, 2, WebViewFilteringTests.PAGE);
    const before = guest.debugger.methods().join(",");
    added.resolve({ identifier: "late" });
    await Condition.waitAsync(() => guest.debugger.sent.length === 2);

    Assert.areEqual(WebViewFilteringTests.ADD, before);
    Assert.areEqual(JSON.stringify({ method: WebViewFilteringTests.REMOVE, params: { identifier: "late" } }), JSON.stringify(guest.debugger.sent[1]));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async givesNoStylesToAPageOfAnotherOriginAndDropsStylesThePageCannotTake(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, true));
    const guest = this.createGuest();
    this.caller.injection = () => Promise.resolve(new WebViewInjection(".ad {}"));

    await WebViewFilteringTests.loadAsync(filtering, guest, 1, WebViewFilteringTests.PAGE);
    guest.url = "https://example.net/";
    filtering.noteNavigation(guest);
    const other = guest.styles.length;
    await WebViewFilteringTests.loadAsync(filtering, guest, 2, WebViewFilteringTests.PAGE);
    guest.url = WebViewFilteringTests.PAGE;
    guest.stylesFailure = new Error("The page has gone.");
    filtering.noteNavigation(guest);
    await Promise.resolve();

    Assert.areEqual(0, other);
    Assert.areEqual(1, guest.styles.length);
  }

  @TestMethod
  public async loadsThePageWithoutItsInjectionAndLogsWhyWhenItCannotBeReadOrThePageDoesNotTakeIt(): Promise<void> {
    const filtering = this.create(new WebViewFilterDeclaration(false, true));
    const guest = this.createGuest();

    this.caller.injection = () => Promise.reject(new Error("Not an injection."));
    await WebViewFilteringTests.loadAsync(filtering, guest, 1, WebViewFilteringTests.PAGE);
    this.caller.injection = () => Promise.resolve(new WebViewInjection(null, "void 0;"));
    for (const reply of [() => Promise.reject(new Error("No target.")), () => Promise.resolve({}), () => Promise.resolve(null)]) {
      guest.debugger.replies.set(WebViewFilteringTests.ADD, reply);
      const logged = this.logs.length;
      await WebViewFilteringTests.loadAsync(filtering, guest, 2, WebViewFilteringTests.PAGE);
      await Condition.waitAsync(() => this.logs.length > logged);
    }

    const script = (reason: string): string => `Web view 1 loads a page without its module's script: ${reason}`;
    Assert.areEqual(["Web view 1 loads a page without its module's injection: Error: Not an injection.", script("Error: No target."), script("the engine gave it no identifier"), script("the engine gave it no identifier")].join("|"),
      this.logs.join("|"));
  }

  private static async judgeAsync(filtering: WebViewFiltering, request: IWebViewRequest): Promise<string> {
    const answer = await filtering.judgeAsync(request, () => Promise.resolve(WebViewFilteringTests.PAGE), () => Promise.resolve(true));
    return answer.redirectURL ?? (answer.cancel ? "stops" : "goes");
  }

  private static async loadAsync(filtering: WebViewFiltering, guest: FakeWebViewContents, id: number, url: string): Promise<void> {
    filtering.startLoad({ id, url, resourceType: "mainFrame" });
    await filtering.injectAsync(guest, { id, url, resourceType: "mainFrame", statusCode: 200 });
  }

  private create(declaration: WebViewFilterDeclaration | null): WebViewFiltering {
    return new WebViewFiltering("1", declaration, this.caller, t => this.logs.push(t));
  }

  private createGuest(): FakeWebViewContents {
    const guest = new FakeWebViewContents(5);
    let scripts = 0;
    guest.debugger.replies.set(WebViewFilteringTests.ADD, () => {
      scripts += 1;
      return Promise.resolve({ identifier: `script-${scripts}` });
    });
    return guest;
  }
}
