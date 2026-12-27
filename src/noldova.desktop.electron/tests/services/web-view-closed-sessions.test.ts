/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, WebViewInfo, WebViewPane } from "@noldova/desktop.protocol";

import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewSavedSession } from "../../src/models/web-view-saved-session.js";
import { WebViewSessionRemoval } from "../../src/models/web-view-session-removal.js";
import { WebViewClosedSessions } from "../../src/services/web-view-closed-sessions.js";

@TestClass
export class WebViewClosedSessionsTests {
  @TestMethod
  public givesAClosedViewsHistoryOnceAndOnlyToItsModuleAndProfile(): void {
    const closed = new WebViewClosedSessions();
    closed.keep(WebViewClosedSessionsTests.info("1"), WebViewClosedSessionsTests.session("https://example.com/a"));

    const others = [closed.take("notes", "main", "1"), closed.take("browser", "other", "1"), closed.take("browser", "main", "2")];
    const first = closed.take("browser", "main", "1");

    Assert.areEqual("null,null,null", others.map(String).join(","));
    Assert.areEqual("https://example.com/a", first?.history.currentUrl);
    Assert.isNull(closed.take("browser", "main", "1"));
  }

  @TestMethod
  public keepsOnlyTheDisplayAddressAndTitleOfAClosedFile(): void {
    const closed = new WebViewClosedSessions();
    const entry = { url: "file:///Saved.html", title: "Saved", pageState: "old state", savedPage: { path: "private" } };
    const session = new WebViewSavedSession(new WebViewHistory([entry], 0), null);
    closed.keep(WebViewClosedSessionsTests.info("1"), session);

    const copy = closed.take("browser", "main", "1");
    Assert.areEqual(entry.url, copy?.history.currentUrl);
    Assert.areEqual(entry.title, copy?.history.entries[0]?.title);
    Assert.isUndefined(copy?.history.entries[0]?.savedPage);
    Assert.isUndefined(copy?.history.entries[0]?.pageState);
    Assert.isNotNull(session.history.entries[0]?.savedPage);
  }

  @TestMethod
  public keepsNothingOfAViewWithoutAPage(): void {
    const closed = new WebViewClosedSessions();

    closed.keep(WebViewClosedSessionsTests.info("1"), null);
    closed.keep(WebViewClosedSessionsTests.info("2"), new WebViewSavedSession(new WebViewHistory([], 0), null));

    Assert.isNull(closed.take("browser", "main", "1"));
    Assert.isNull(closed.take("browser", "main", "2"));
  }

  @TestMethod
  public keepsEachModulesLastTwentyFiveViews(): void {
    const closed = new WebViewClosedSessions();
    closed.keep(WebViewClosedSessionsTests.info("0", "notes"), WebViewClosedSessionsTests.session("https://example.com/notes"));

    for (let view = 1; view <= 26; view++)
      closed.keep(WebViewClosedSessionsTests.info(String(view)), WebViewClosedSessionsTests.session("https://example.com/a"));

    Assert.isNull(closed.take("browser", "main", "1"));
    Assert.isNotNull(closed.take("browser", "main", "2"));
    Assert.isNotNull(closed.take("browser", "main", "26"));
    Assert.isNotNull(closed.take("notes", "main", "0"));
  }

  @TestMethod
  public dropsTheOldestOnceAModulesHistoriesAreOverEightMebibytes(): void {
    const closed = new WebViewClosedSessions();

    for (let view = 1; view <= 9; view++)
      closed.keep(WebViewClosedSessionsTests.info(String(view)), WebViewClosedSessionsTests.session("https://example.com/a", "s".repeat(1024 * 1000)));

    Assert.isNull(closed.take("browser", "main", "1"));
    Assert.areEqual("2,3,4,5,6,7,8,9", Array.from({ length: 9 }, (_, index) => String(index + 1)).filter(t => !Object.isNull(closed.take("browser", "main", t))).join(","));
  }

  @TestMethod
  public takesARemovedSiteOutAndDropsTheHistoryWhoseLastPageIsThere(): void {
    const closed = new WebViewClosedSessions();
    const history = (...urls: readonly string[]): WebViewSavedSession => new WebViewSavedSession(new WebViewHistory(urls.map(t => ({ url: t, title: t })), urls.length - 1), null);
    closed.keep(WebViewClosedSessionsTests.info("1"), history("https://gone.example/a", "https://example.com/b"));
    closed.keep(WebViewClosedSessionsTests.info("2"), history("https://example.com/b", "https://gone.example/a"));
    closed.keep(WebViewClosedSessionsTests.info("3", "browser", "other"), history("https://gone.example/a"));

    closed.remove("browser", "main", WebViewSessionRemoval.fromJson({ hosts: ["gone.example"] }));

    Assert.areEqual("https://example.com/b", closed.take("browser", "main", "1")?.history.entries.map(t => t.url).join(","));
    Assert.isNull(closed.take("browser", "main", "2"));
    Assert.isNotNull(closed.take("browser", "other", "3"));
  }

  @TestMethod
  public dropsAProfilesHistoriesOrAll(): void {
    const closed = new WebViewClosedSessions();
    for (const [view, profile] of [["1", "main"], ["2", "other"], ["3", "third"]] as const)
      closed.keep(WebViewClosedSessionsTests.info(view, "browser", profile), WebViewClosedSessionsTests.session("https://example.com/a"));

    closed.remove("browser", "main", null);
    const cleared = closed.take("browser", "main", "1");
    const other = closed.take("browser", "other", "2");
    closed.clear();

    Assert.isNull(cleared);
    Assert.isNotNull(other);
    Assert.isNull(closed.take("browser", "third", "3"));
  }

  private static info(view: string, module: string = "browser", profileKey: string = "main"): WebViewInfo {
    return new WebViewInfo(view, module, new WebViewPane(QualifiedName.parse(`${module}.page`)), profileKey);
  }

  private static session(url: string, pageState: string = "saved"): WebViewSavedSession {
    return new WebViewSavedSession(new WebViewHistory([{ url, title: "Page", pageState }], 0), null);
  }
}
