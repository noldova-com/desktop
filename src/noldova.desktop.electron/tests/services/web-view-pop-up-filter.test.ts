/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewCutAddress, WebViewFilterDeclaration, WebViewInjection } from "@noldova/desktop.protocol";

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewFiltering } from "../../src/services/web-view-filtering.js";
import { WebViewPopUpFilter } from "../../src/services/web-view-pop-up-filter.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebViewFilterCaller } from "../fixtures/fake-web-view-filter-caller.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

class PopUpFilterHarness {
  private readonly waits: Map<number, Set<() => void>> = new Map();
  public readonly contents: FakeWebViewContents = new FakeWebViewContents(21);
  public readonly caller: FakeWebViewFilterCaller = new FakeWebViewFilterCaller();
  public readonly page: FakeWebViewFrame = new FakeWebViewFrame(1, "https://example.com");
  public readonly frame: FakeWebViewFrame = new FakeWebViewFrame(2, "https://frame.example", this.page);
  public readonly filter: WebViewPopUpFilter;
  public isViewFiltered: boolean = true;

  public constructor() {
    const waitAsync = (milliseconds: number, signal: AbortSignal): Promise<void> => new Promise((resolve, reject) => {
      const waits = this.waits.get(milliseconds) ?? new Set<() => void>();
      this.waits.set(milliseconds, waits.add(resolve));
      signal.addEventListener("abort", () => {
        waits.delete(resolve);
        reject(new Error("The wait was aborted."));
      }, { once: true });
    });
    this.contents.url = "https://example.com/shown";
    this.contents.loading = true;
    this.contents.frames = [1, 2];
    this.filter = new WebViewPopUpFilter(this.contents, new WebViewFiltering("4", new WebViewFilterDeclaration(true, true, true), this.caller, () => undefined, true),
      () => this.isViewFiltered, waitAsync, true);
  }

  public elapse(milliseconds: number): void {
    for (const resolve of this.waits.get(milliseconds) ?? [])
      resolve();
  }

  public async askAsync(id: number, isInFrame: boolean = false): Promise<string> {
    const url = `https://ads.example/${String(id)}`;
    const answered = this.filter.judgeAsync({ id, url, resourceType: "script", method: "GET", frame: isInFrame ? this.frame : this.page });
    await setImmediate();
    const isHeld = !this.caller.requests.some(t => t.url === url);
    if (isHeld)
      this.filter.end();
    await answered;
    const asked = this.caller.requests.find(t => t.url === url);
    return `${isHeld ? "held " : String.empty}${asked?.pageOrigin ?? String.empty} ${String(asked?.frameOrigin)}`;
  }

  public answer(id: number, isInFrame: boolean = false, statusCode: number | null = 200): IWebViewRequest {
    return {
      id, url: "https://next.example/", resourceType: isInFrame ? "subFrame" : "mainFrame", method: "GET", frame: isInFrame ? this.frame : this.page,
      ...Object.isNull(statusCode) ? {} : { statusCode }
    };
  }
}

@TestClass
export class WebViewPopUpFilterTests {
  private static readonly SHOWN: string = "https://example.com https://example.com";
  private static readonly SHOWN_FRAME: string = "https://example.com https://frame.example";

  @TestMethod
  public async asksForThePopUpUnderItsViewWithItsOwnPagesOriginAndTakesTheAnswers(): Promise<void> {
    const harness = new PopUpFilterHarness();
    harness.caller.blocked.add("https://ads.example/ad.js").add("https://example.com/sign-in");
    harness.caller.cuts.set("https://example.com/sign-in?click=1", new WebViewCutAddress("https://example.com/sign-in"));

    const cut = await harness.filter.judgeAsync({ id: 1, url: "https://example.com/sign-in?click=1", resourceType: "mainFrame", method: "GET" });
    const page = await harness.filter.judgeAsync({ id: 1, url: "https://example.com/sign-in", resourceType: "mainFrame", method: "GET" });
    const blocked = await harness.filter.judgeAsync({ id: 2, url: "https://ads.example/ad.js", resourceType: "script", method: "GET", frame: harness.page });
    harness.isViewFiltered = false;
    const trusted = await harness.filter.judgeAsync({ id: 3, url: "https://ads.example/ad.js", resourceType: "script", method: "GET", frame: harness.page });

    Assert.areEqual(JSON.stringify([{ cancel: false, redirectURL: "https://example.com/sign-in" }, { cancel: false }, { cancel: true }, { cancel: false }]), JSON.stringify([cut, page, blocked, trusted]));
    Assert.areEqual("4 Page true,4 Page true,4 Script true", harness.caller.requests.map(t => `${t.viewId} ${t.resourceType} ${String(t.isPopUp)}`).join(","));
    Assert.areEqual("4 https://example.com/sign-in?click=1 true,4 https://example.com/sign-in true", harness.caller.documents.map(t => `${t.viewId} ${t.url} ${String(t.isPopUp)}`).join(","));
  }

  @TestMethod
  public async injectsTheModulesScriptAndStylesInItsPage(): Promise<void> {
    const harness = new PopUpFilterHarness();
    harness.caller.injection = () => Promise.resolve(new WebViewInjection("#ad { display: none; }", "globalThis.fixed = 1;"));

    await harness.filter.judgeAsync({ id: 1, url: "https://example.com/sign-in", resourceType: "mainFrame", method: "GET" });
    await harness.filter.injectAsync(harness.answer(1));
    harness.contents.emit("did-navigate");

    Assert.areEqual("Page.addScriptToEvaluateOnNewDocument", harness.contents.debugger.methods().join(","));
    Assert.areEqual("#ad { display: none; }", harness.contents.styles.join(","));
  }

  @TestMethod
  public async holdsANewPagesRequestsUntilTheEngineSaysWhichPageShows(): Promise<void> {
    const ends: readonly ((harness: PopUpFilterHarness) => void)[] = [
      t => t.contents.emit("did-navigate"),
      t => t.contents.emit("did-stop-loading"),
      t => t.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://next.example/", true, FakeWebViewContents.PROCESS, 1),
      t => t.filter.noteDownload("https://next.example/"),
      t => t.filter.end()
    ];
    const kept: readonly ((harness: PopUpFilterHarness) => void)[] = [
      t => t.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://next.example/", false, FakeWebViewContents.PROCESS, 1),
      t => t.contents.emit("did-frame-navigate", {}, "https://next.example/", 200, "OK", true, FakeWebViewContents.PROCESS, 1),
      t => t.filter.noteDownload("https://other.example/"),
      t => t.filter.noteRequestEnd(9)
    ];
    const askAfterAsync = (change: (harness: PopUpFilterHarness) => void): Promise<string> => {
      const harness = new PopUpFilterHarness();
      harness.filter.startCommit(harness.answer(1));
      change(harness);
      return harness.askAsync(2);
    };

    const ended = await Promise.all(ends.map(askAfterAsync));
    const held = await Promise.all(kept.map(askAfterAsync));

    Assert.areEqual(ends.map(() => WebViewPopUpFilterTests.SHOWN).join(","), ended.join(","));
    Assert.areEqual(kept.map(() => `held ${WebViewPopUpFilterTests.SHOWN}`).join(","), held.join(","));
  }

  @TestMethod
  public async holdsANewFramesRequestsUntilTheEngineSaysWhichDocumentShows(): Promise<void> {
    const ends: readonly ((harness: PopUpFilterHarness) => void)[] = [
      t => t.contents.emit("did-frame-navigate", {}, "https://next.example/", 200, "OK", false, FakeWebViewContents.PROCESS, 2),
      t => t.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://next.example/", false, FakeWebViewContents.PROCESS, 2),
      t => t.filter.noteDownload("https://next.example/")
    ];
    const kept: readonly ((harness: PopUpFilterHarness) => void)[] = [
      t => t.contents.emit("did-frame-navigate", {}, "https://next.example/", 200, "OK", false, 0, 2),
      t => t.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://next.example/", true, FakeWebViewContents.PROCESS, 2),
      t => {
        t.filter.startCommit(t.answer(5));
        t.filter.noteDownload("https://next.example/");
      }
    ];
    const askAfterAsync = (change: (harness: PopUpFilterHarness) => void): Promise<string> => {
      const harness = new PopUpFilterHarness();
      harness.filter.startCommit(harness.answer(1, true));
      change(harness);
      return harness.askAsync(2, true);
    };

    const ended = await Promise.all(ends.map(askAfterAsync));
    const held = await Promise.all(kept.map(askAfterAsync));

    Assert.areEqual(ends.map(() => WebViewPopUpFilterTests.SHOWN_FRAME).join(","), ended.join(","));
    Assert.areEqual(kept.map(() => `held ${WebViewPopUpFilterTests.SHOWN_FRAME}`).join(","), held.join(","));
  }

  @TestMethod
  public async holdsNothingForAnAnswerThatShowsNoNewPage(): Promise<void> {
    const askAfterAsync = (change: (harness: PopUpFilterHarness) => void): Promise<string> => {
      const harness = new PopUpFilterHarness();
      change(harness);
      return harness.askAsync(2);
    };

    const asked = await Promise.all([
      askAfterAsync(t => t.filter.startCommit(t.answer(1, false, 302))),
      askAfterAsync(t => t.filter.startCommit(t.answer(1, false, 204))),
      askAfterAsync(t => {
        t.contents.loading = false;
        t.filter.startCommit(t.answer(1));
      }),
      askAfterAsync(t => t.filter.startCommit({ id: 1, url: "https://next.example/", resourceType: "subFrame", statusCode: 200 })),
      askAfterAsync(t => t.filter.startCommit({ id: 1, url: "https://next.example/a.js", resourceType: "script", statusCode: 200, frame: t.page }))
    ]);
    const unknownStatus = await askAfterAsync(t => t.filter.startCommit(t.answer(1, false, null)));

    Assert.areEqual(asked.map(() => WebViewPopUpFilterTests.SHOWN).join(","), asked.join(","));
    Assert.areEqual(`held ${WebViewPopUpFilterTests.SHOWN}`, unknownStatus);
  }

  @TestMethod
  public async namesNoPageWhenTheEngineNeverSaysWhichShowsOrThePopUpIsGone(): Promise<void> {
    const silent = new PopUpFilterHarness();
    silent.filter.startCommit(silent.answer(1));
    const gone = new PopUpFilterHarness();
    gone.contents.destroyed = true;

    const held = silent.askAsync(2);
    silent.filter.noteRequestEnd(1);
    silent.elapse(10_000);
    const answers = [await held, await gone.askAsync(2)];

    Assert.areEqual("null null,null null", answers.join(","));
  }
}
