/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewLinkSearch } from "../../src/services/web-view-link-search.js";
import { FakeWebViewDebugger } from "../fixtures/fake-web-view-debugger.fixture.js";

interface ILinkHost {
  readonly kind: string | null;
  readonly root: ILinkRoot;
}

interface ILinkRoot {
  readonly links: readonly { readonly address: string | null; readonly isPointed: boolean }[];
  readonly hosts: readonly ILinkHost[];
}

@TestClass
export class WebViewLinkSearchTests {
  private static readonly LINK: string = "https://example.com/a";
  private static readonly EMPTY: ILinkRoot = { links: [], hosts: [] };
  private static readonly POINTED: ILinkRoot = { links: [{ address: WebViewLinkSearchTests.LINK, isPointed: true }], hosts: [] };
  private static readonly FOCUSED: ILinkRoot = { links: [{ address: WebViewLinkSearchTests.LINK, isPointed: false }], hosts: [] };

  private static readonly PLUGIN: ILinkRoot = { links: [{ address: null, isPointed: true }], hosts: [] };

  private readonly debuggee: FakeWebViewDebugger = new FakeWebViewDebugger();
  private readonly frames: Map<string, ILinkRoot> = new Map();
  private readonly worlds: string[] = [];
  private readonly roots: ILinkRoot[] = [];
  private readonly hosts: ILinkHost[] = [];

  @TestMethod
  @TestData("pointed", true, true)
  @TestData("pointed", false, true)
  @TestData("focused", true, true)
  @TestData("focused", false, false)
  @TestData("none", true, false)
  public async findsALinkUnderTheMouseAndOneWithTheFocusOnlyWhenThatCounts(what: string, isFocusCounted: boolean, expected: boolean): Promise<void> {
    const { EMPTY, FOCUSED, LINK, POINTED } = WebViewLinkSearchTests;
    this.answer(what === "pointed" ? POINTED : what === "focused" ? FOCUSED : EMPTY);

    Assert.areEqual(expected, await WebViewLinkSearch.findAsync(this.debuggee, [], LINK, isFocusCounted));
    Assert.isFalse(this.debuggee.sent.some(t => JSON.stringify(t.params).includes(LINK)));
    Assert.isTrue(this.debuggee.methods().includes("Runtime.releaseObjectGroup"));
  }

  @TestMethod
  @TestData("inner", "")
  @TestData("other", "session-1")
  public async looksInEveryFrameAlsoOfAnotherProcess(frame: string, session: string): Promise<void> {
    this.answer(WebViewLinkSearchTests.EMPTY);
    this.frames.set(frame, WebViewLinkSearchTests.POINTED);

    Assert.isTrue(await WebViewLinkSearch.findAsync(this.debuggee, ["session-1"], WebViewLinkSearchTests.LINK, true));
    Assert.areEqual(session.length > 0, frame === "other");
    Assert.isTrue(this.debuggee.framed.includes("session-1 Runtime.evaluate"));
  }

  @TestMethod
  @TestData("closed", true)
  @TestData("user-agent", false)
  @TestData(null, false)
  public async looksInAClosedShadowRootAlsoInsideAnotherOne(kind: string | null, expected: boolean): Promise<void> {
    const { LINK, POINTED } = WebViewLinkSearchTests;
    this.answer({ links: [], hosts: [{ kind: null, root: POINTED }, { kind: "closed", root: { links: [], hosts: [{ kind, root: POINTED }] } }] });

    Assert.areEqual(expected, await WebViewLinkSearch.findAsync(this.debuggee, [], LINK, false));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async countsWhatShowsADocumentOfItsOwnAsTheLink(isFocusCounted: boolean): Promise<void> {
    this.answer(WebViewLinkSearchTests.PLUGIN);

    Assert.isTrue(await WebViewLinkSearch.findAsync(this.debuggee, [], WebViewLinkSearchTests.LINK, isFocusCounted));
    Assert.isFalse(await WebViewLinkSearch.findAsync(this.debuggee, [], String.empty, isFocusCounted));
  }

  @TestMethod
  @TestData("https://person:word@example.com/next", true)
  @TestData("https://person:word@example.com/other", false)
  public async findsALinkWhoseAddressHoldsALoginByTheAddressWithoutIt(address: string, expected: boolean): Promise<void> {
    this.answer({ links: [{ address, isPointed: true }], hosts: [] });

    Assert.areEqual(expected, await WebViewLinkSearch.findAsync(this.debuggee, [], "https://example.com/next", false));
  }

  @TestMethod
  public async looksInNoShadowRootWithoutAnAddress(): Promise<void> {
    this.answer({ links: [], hosts: [{ kind: "closed", root: WebViewLinkSearchTests.POINTED }] });

    Assert.isFalse(await WebViewLinkSearch.findAsync(this.debuggee, [], String.empty, true));
    Assert.isFalse(this.debuggee.methods().includes("DOM.describeNode"));
  }

  @TestMethod
  @TestData("Page.getFrameTree")
  @TestData("Page.createIsolatedWorld")
  @TestData("Runtime.evaluate")
  @TestData("DOM.describeNode")
  public async findsNoLinkInAPageThatHasGone(method: string): Promise<void> {
    this.answer({ links: [], hosts: [{ kind: "closed", root: WebViewLinkSearchTests.POINTED }] });
    for (const lost of [method, "Runtime.releaseObjectGroup"])
      this.debuggee.replies.set(lost, () => Promise.reject(new Error("target closed while handling command")));

    Assert.isFalse(await WebViewLinkSearch.findAsync(this.debuggee, [], WebViewLinkSearchTests.LINK, true));
  }

  private answer(page: ILinkRoot): void {
    const { replies } = this.debuggee;
    this.frames.set("page", page);
    replies.set("Page.getFrameTree", (_params, session) => Promise.resolve({
      frameTree: session === "session-1" ? { frame: { id: "other" } } : { frame: { id: "page" }, childFrames: [{ frame: { id: "inner" } }] }
    }));
    replies.set("Page.createIsolatedWorld", params => {
      this.worlds.push(String(Reflect.get(params, "frameId")));
      return Promise.resolve({ executionContextId: this.worlds.length });
    });
    replies.set("Runtime.evaluate", params => this.tellAsync("result", "root", this.roots, this.frames.get(this.worlds[Number(Reflect.get(params, "contextId")) - 1] ?? String.empty)));
    replies.set("Runtime.callFunctionOn", params => {
      const target = String(Reflect.get(params, "objectId"));
      if (target.startsWith("inner "))
        return this.tellAsync("result", "root", this.roots, this.hosts[Number(target.slice(6))]?.root);
      const root = this.roots[Number(target.slice(5))] ?? WebViewLinkSearchTests.EMPTY;
      const [chosen] = [Reflect.get(params, "arguments")].flat();
      return Object.isNullOrUndefined(chosen) ? Promise.resolve({ result: { value: { links: root.links, hosts: root.hosts.length } } })
        : this.tellAsync("result", "host", this.hosts, root.hosts[Number(Reflect.get(Object(chosen), "value"))]);
    });
    replies.set("DOM.describeNode", params => {
      const index = Number(String(Reflect.get(params, "objectId")).slice(5));
      const kind = this.hosts[index]?.kind ?? null;
      return Promise.resolve({ node: Object.isNull(kind) ? {} : { shadowRoots: [{ shadowRootType: kind, backendNodeId: index }] } });
    });
    replies.set("DOM.resolveNode", params => Promise.resolve({ object: { objectId: `inner ${String(Reflect.get(params, "backendNodeId"))}` } }));
  }

  private tellAsync<T>(field: string, kind: string, kept: T[], value: T | undefined): Promise<object> {
    if (value === undefined)
      return Promise.reject(new Error("Nothing is there."));
    return Promise.resolve({ [field]: { objectId: `${kind} ${kept.push(value) - 1}` } });
  }
}
