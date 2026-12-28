/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { ScrollPosition } from "../../src/models/scroll-position.js";
import { WebViewScrollAnchor } from "../../src/models/web-view-scroll-anchor.js";
import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewSavedSession } from "../../src/models/web-view-saved-session.js";
import { WebViewSessionRemoval } from "../../src/models/web-view-session-removal.js";

@TestClass
export class WebViewSavedSessionTests {
  @TestMethod
  public keepsTheFileOnlyForItsOwnSessionAndStripsItFromEveryCopiedEntry(): void {
    const folder = join(process.cwd(), "personal");
    const path = pathToFileURL(join(folder, "Trip.html")).href;
    const binding = ["window", "pages.page", "tab", "session", "profile", "storage"];
    const key = JSON.stringify(binding);
    const file = { url: "file:///Trip.html", title: "Trip", pageState: "old", savedPage: { key, path, folder, identity: "12:34" } };
    const site = { url: "https://example.com/", title: "Site", pageState: "web" };
    const session = new WebViewSavedSession(new WebViewHistory([file, site, file], 1), null);
    const read = WebViewSavedSession.parse(session.format());
    Assert.areEqual(file.url, read.locationFor(key)?.display);
    Assert.isUndefined(read.history.entries[0]?.pageState);
    Assert.isNull(read.locationFor(null));
    for (const invalid of [{ ...file, savedPage: { key } }, { ...file, url: "file:///Other.html" }]) {
      const changed = new WebViewSavedSession(new WebViewHistory([invalid, site], 1), null);
      const restored = WebViewSavedSession.parse(changed.format());
      Assert.isNull(restored.locationFor(key));
      Assert.areEqual(site.url, restored.history.currentUrl);
    }
    for (const field of binding)
      Assert.isNull(read.locationFor(JSON.stringify(binding.map(t => t === field ? "another" : t))));
    Assert.areEqual(file.url, read.withoutStates().locationFor(key)?.display);
    Assert.isNull(read.after(new Set([file.url]), new Set())?.locationFor(key));
    const copy = session.withoutFiles();
    Assert.isFalse(copy.format().includes("personal"));
    Assert.isNull(copy.locationFor(key));
    Assert.areEqual(site.url, copy.history.currentUrl);
    Assert.areEqual("web", copy.history.entries[1]?.pageState);
    Assert.isUndefined(copy.history.entries[0]?.pageState);
    Assert.isUndefined(copy.history.entries[2]?.pageState);
  }

  @TestMethod
  public readsBackTheEntriesTheActiveOneTheirPageStateAndTheScrollPositionItFormats(): void {
    const session = new WebViewSavedSession(new WebViewHistory([
      { url: "https://example.com/a", title: "A", pageState: "state" }, { url: "https://example.com/b", title: "B", isLed: true }
    ], 1), new ScrollPosition(0, 640, new WebViewScrollAnchor("p", 4294967295, -12.5)));

    const read = WebViewSavedSession.parse(session.format());
    const unscrolled = WebViewSavedSession.parse(new WebViewSavedSession(session.history, null).format());

    Assert.areEqual(JSON.stringify(session), JSON.stringify(read));
    Assert.areEqual("https://example.com/b", read.history.currentUrl);
    Assert.isNull(unscrolled.scroll);
  }

  @TestMethod
  @TestData(String.empty)
  @TestData("\"version\":0,")
  public leavesOutThePageStatesOfASessionFromBeforeFormsWereChecked(version: string): void {
    const read = WebViewSavedSession.parse(`{${version}"entries":[{"address":"https://example.com/a","title":"A","pageState":"state"}],"index":0}`);

    Assert.areEqual(JSON.stringify([{ url: "https://example.com/a", title: "A" }]), JSON.stringify(read.history.entries));
  }

  @TestMethod
  public refusesTextThatIsNoSession(): void {
    Assert.throws(() => WebViewSavedSession.parse("{\"entries\":[{\"address\":1}],\"index\":0}"), JsonException);
  }

  @TestMethod
  @TestData(50, 49, "0 49 50")
  @TestData(51, 50, "1 49 50")
  @TestData(120, 60, "35 25 50")
  @TestData(120, 0, "0 0 50")
  @TestData(120, 119, "70 49 50")
  public keepsTheFiftyEntriesAroundTheActiveOne(count: number, index: number, kept: string): void {
    const limited = WebViewSavedSessionTests.createSession(count, index).limit();

    Assert.areEqual(kept, `${limited.history.entries[0]?.title} ${limited.history.index} ${limited.history.entries.length}`);
    Assert.areEqual(`https://example.com/${index}`, limited.history.currentUrl);
  }

  @TestMethod
  public keepsOnlyTheActiveEntryWithNoPageStateWhenAsked(): void {
    const active = WebViewSavedSessionTests.createSession(3, 1).withActiveOnly();

    Assert.areEqual(JSON.stringify([{ url: "https://example.com/1", title: "1" }]), JSON.stringify(active.history.entries));
    Assert.areEqual(0, active.history.index);
  }

  @TestMethod
  @TestData("0,1", "2 3 at 0")
  @TestData("", "0 1 2 3 at 2")
  @TestData("1", "0 2 3 at 1")
  @TestData("1,3", "0 2 at 1")
  @TestData("2", "none")
  @TestData("0,1,2,3", "none")
  public leavesOutTheEntriesFromBeforeAClearAndIsNoneWhileOneOfThemShows(cleared: string, kept: string): void {
    const urls = new Set(cleared.split(",").map(t => `https://example.com/${t}`));

    const rest = WebViewSavedSessionTests.createSession(4, 2).after(urls, new Set());

    Assert.areEqual(kept, Object.isNull(rest) ? "none" : `${rest.history.entries.map(t => t.title).join(" ")} at ${rest.history.index}`);
  }

  @TestMethod
  public isNoneAfterAClearWhenItHoldsNoEntry(): void {
    Assert.isNull(new WebViewSavedSession(new WebViewHistory([], 0), null).after(new Set(), new Set()));
  }

  @TestMethod
  public keepsAnEntryVisitedAgainAfterAClearWithoutItsPageState(): void {
    const rest = WebViewSavedSessionTests.createSession(3, 2).after(new Set(["https://example.com/0"]), new Set(["https://example.com/1"]));

    Assert.areEqual("1 none,2 state 2", Object.isNull(rest) ? "none" : rest.history.entries.map(t => `${t.title} ${t.pageState ?? "none"}`).join(","));
  }

  @TestMethod
  @TestData("utf16le")
  @TestData("utf8")
  public takesAPageOutAndTheStateOfEachOtherOneThatNamesItsSite(encoding: BufferEncoding): void {
    const naming = Buffer.from("\u0001https://gone.example/ and text", encoding).toString("base64");
    const silent = Buffer.from("own text", encoding).toString("base64");
    const session = new WebViewSavedSession(new WebViewHistory([
      { url: "https://gone.example/a", title: "Gone", pageState: silent }, { url: "https://kept.example/b", title: "Naming", pageState: naming },
      { url: "https://kept.example/c", title: "Kept", pageState: silent }, { url: "https://gone.example/d", title: "Later", pageState: silent }
    ], 2), new ScrollPosition(0, 7));

    const rest = session.without(WebViewSessionRemoval.fromJson({ hosts: ["gone.example"] }));
    const none = session.without(WebViewSessionRemoval.fromJson({ addresses: ["https://kept.example/c"] }));
    const same = session.without(WebViewSessionRemoval.fromJson({ hosts: ["other.example"] }));

    Assert.areEqual(JSON.stringify({ history: { entries: [{ url: "https://kept.example/b", title: "Naming" }, { url: "https://kept.example/c", title: "Kept", pageState: silent }], index: 1 }, scroll: { x: 0, y: 7, anchor: null } }),
      JSON.stringify(rest));
    Assert.isNull(none);
    Assert.areEqual(session.format(), same?.format());
  }

  private static createSession(count: number, index: number): WebViewSavedSession {
    const entries = Array.from({ length: count }, (_, entry) => ({ url: `https://example.com/${entry}`, title: String(entry), pageState: `state ${entry}` }));
    return new WebViewSavedSession(new WebViewHistory(entries, index), null);
  }
}
