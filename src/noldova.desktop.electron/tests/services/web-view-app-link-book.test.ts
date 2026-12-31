/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, readdir, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPermissionSetting, WebViewSiteApp } from "@noldova/desktop.protocol";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { WebViewApp } from "../../src/models/web-view-app.js";
import { WebViewAppLinkBook } from "../../src/services/web-view-app-link-book.js";

@TestClass
export class WebViewAppLinkBookTests {
  private static readonly FILE: string = "noldova-web-view-app-links.json";
  private static readonly SITE: string = "https://example.com";
  private static readonly MEETINGS: WebViewSiteApp = new WebViewSiteApp(WebViewAppLinkBookTests.SITE, "meetings", "Example Meetings", WebViewPermissionSetting.Allow);
  private static readonly NOTES: WebViewSiteApp = new WebViewSiteApp(WebViewAppLinkBookTests.SITE, "notes", "Example Notes", WebViewPermissionSetting.Block);
  private static readonly OTHER: WebViewSiteApp = new WebViewSiteApp("https://example.net", "meetings", "Example Meetings", WebViewPermissionSetting.Block);
  private static readonly HANDLER: string = "/Applications/Example Meetings.app";
  private static readonly APP: WebViewApp = new WebViewApp("Example Meetings", WebViewAppLinkBookTests.HANDLER);
  private static readonly NOTES_APP: WebViewApp = new WebViewApp("Example Notes", WebViewAppLinkBookTests.HANDLER);

  @TestMethod
  public async keepsAnAnswerForItsSiteAndAppAcrossRestarts(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const profile = join(folder.path, "profile");
    const logs: string[] = [];
    const book = await WebViewAppLinkBookTests.openAsync(profile, logs);
    for (const choice of [WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.NOTES, WebViewAppLinkBookTests.OTHER])
      Assert.isTrue(await book.setAsync(choice, WebViewAppLinkBookTests.HANDLER));

    const next = await WebViewAppLinkBookTests.openAsync(profile, logs);

    Assert.areEqual("Allow,Block,Block,Ask,Ask,Ask,Ask", [
      next.find(WebViewAppLinkBookTests.SITE, "meetings", WebViewAppLinkBookTests.APP), next.find(WebViewAppLinkBookTests.SITE, "notes", WebViewAppLinkBookTests.NOTES_APP),
      next.find("https://example.net", "meetings", WebViewAppLinkBookTests.APP), next.find("https://example.net", "notes", WebViewAppLinkBookTests.NOTES_APP),
      next.find(WebViewAppLinkBookTests.SITE, "meetings", new WebViewApp("Another App", WebViewAppLinkBookTests.HANDLER)), next.find(WebViewAppLinkBookTests.SITE, "meetings", new WebViewApp("Example Meetings", "/tmp/Example Meetings.app")),
      next.find(WebViewAppLinkBookTests.SITE, "meetings", new WebViewApp("Example Meetings", null))
    ].join(","));
    Assert.areEqual(WebViewAppLinkBookTests.FILE, (await readdir(profile)).join(","));
    Assert.areEqual("", logs.join("|"));
  }

  @TestMethod
  public async forgetsAnAnswerSetBackToAskASiteAndAllOfThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const book = await WebViewAppLinkBookTests.openAsync(folder.path, []);
    for (const choice of [WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.NOTES, WebViewAppLinkBookTests.OTHER])
      await book.setAsync(choice, WebViewAppLinkBookTests.HANDLER);

    await book.setAsync(new WebViewSiteApp(WebViewAppLinkBookTests.SITE, "meetings", "Example Meetings", WebViewPermissionSetting.Ask), null);
    const afterAsk = WebViewAppLinkBookTests.describe(book);
    await book.clearAsync(WebViewAppLinkBookTests.SITE);
    const afterSite = WebViewAppLinkBookTests.describe(book);
    const isCleared = await book.clearAsync();

    Assert.areEqual("notes https://example.com|meetings https://example.net", afterAsk);
    Assert.areEqual("meetings https://example.net", afterSite);
    Assert.isTrue(isCleared);
    Assert.areEqual("", WebViewAppLinkBookTests.describe(book) + (await readdir(folder.path)).join(","));
  }

  @TestMethod
  public async asksAgainWhenTheFileIsDamagedAndSaysSo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await writeFile(join(folder.path, WebViewAppLinkBookTests.FILE), "{\"appLinks\":[{\"origin\":\"https://example.com\"}]}");
    const logs: string[] = [];

    const book = await WebViewAppLinkBookTests.openAsync(folder.path, logs);

    Assert.areEqual(0, book.all.length);
    Assert.areEqual(1, logs.length);
    Assert.isTrue(logs.join("").startsWith("The apps that browser's sites may open could not be read"));
  }

  @TestMethod
  public async writesOverNoFileItCouldNotReadAndKeepsTheAnswerOnceItCan(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = join(folder.path, WebViewAppLinkBookTests.FILE);
    await mkdir(file);
    const logs: string[] = [];
    const book = await WebViewAppLinkBookTests.openAsync(folder.path, logs);

    const isSaved = await book.setAsync(WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.HANDLER);
    await rmdir(file);
    await writeFile(file, JSON.stringify({ appLinks: [WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.OTHER].map(t => ({ ...t.toJson(), setting: "Block" })) }));
    const isSavedNext = await book.setAsync(WebViewAppLinkBookTests.NOTES, WebViewAppLinkBookTests.HANDLER);

    Assert.isFalse(isSaved);
    Assert.isTrue(isSavedNext);
    Assert.areEqual(2, logs.length);
    Assert.areEqual("Allow,Block,Block", [
      book.find(WebViewAppLinkBookTests.SITE, "meetings", WebViewAppLinkBookTests.APP), book.find(WebViewAppLinkBookTests.SITE, "notes", WebViewAppLinkBookTests.NOTES_APP),
      book.find("https://example.net", "meetings", WebViewAppLinkBookTests.APP)
    ].join(","));
    Assert.isTrue((await readFile(file, "utf8")).includes("Example Notes"));
  }

  @TestMethod
  public async saysThatAnAnswerCouldNotBeSaved(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const blocked = join(folder.path, "blocked");
    const logs: string[] = [];
    const book = await WebViewAppLinkBookTests.openAsync(blocked, logs);
    await writeFile(blocked, "");

    Assert.isFalse(await book.setAsync(WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.HANDLER));
    Assert.areEqual(1, logs.length);
    Assert.isTrue(logs.join("").startsWith("The apps that browser's sites may open could not be saved"));
  }

  @TestMethod
  public async keepsTheAnswersOfAPrivateProfileInMemoryAlone(): Promise<void> {
    const book = await WebViewAppLinkBookTests.openAsync(null, []);

    Assert.isTrue(await book.setAsync(WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.HANDLER));
    Assert.areEqual(WebViewPermissionSetting.Allow, book.find(WebViewAppLinkBookTests.SITE, "meetings", WebViewAppLinkBookTests.APP));
  }

  @TestMethod
  public async keepsNoYesForAnAppTheSystemDoesNotTellFromOthersButANo(): Promise<void> {
    const book = await WebViewAppLinkBookTests.openAsync(null, []);

    Assert.isFalse(await book.setAsync(WebViewAppLinkBookTests.MEETINGS, null));
    Assert.isTrue(await book.setAsync(WebViewAppLinkBookTests.NOTES, null));

    Assert.areEqual("notes https://example.com", WebViewAppLinkBookTests.describe(book));
    Assert.areEqual("Block,Block,Ask", [
      book.find(WebViewAppLinkBookTests.SITE, "notes", new WebViewApp("Example Notes", null)), book.find(WebViewAppLinkBookTests.SITE, "notes", WebViewAppLinkBookTests.NOTES_APP),
      book.find(WebViewAppLinkBookTests.SITE, "notes", WebViewAppLinkBookTests.APP)
    ].join(","));
  }

  @TestMethod
  public async tellsForWhichAppAChoiceIsKept(): Promise<void> {
    const book = await WebViewAppLinkBookTests.openAsync(null, []);
    await book.setAsync(WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.HANDLER);

    Assert.areEqual(WebViewAppLinkBookTests.HANDLER, book.findHandler(WebViewAppLinkBookTests.MEETINGS));
    Assert.isNull(book.findHandler(WebViewAppLinkBookTests.NOTES));
    Assert.isNull(book.findHandler(new WebViewSiteApp(WebViewAppLinkBookTests.SITE, "meetings", "Another App", WebViewPermissionSetting.Allow)));
  }

  @TestMethod
  public async dropsAQuestionAndAYesWithoutItsAppFromTheFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = join(folder.path, WebViewAppLinkBookTests.FILE);
    const allowed = { ...WebViewAppLinkBookTests.MEETINGS.toJson(), handler: WebViewAppLinkBookTests.HANDLER };
    await writeFile(file, JSON.stringify({ appLinks: [allowed, { ...allowed, setting: "Ask" }, { ...allowed, scheme: "calls", setting: "Ask" },
      { ...WebViewAppLinkBookTests.MEETINGS.toJson(), scheme: "video" }, WebViewAppLinkBookTests.OTHER.toJson()] }));
    const book = await WebViewAppLinkBookTests.openAsync(folder.path, []);

    Assert.areEqual("meetings https://example.net", WebViewAppLinkBookTests.describe(book));
    await book.setAsync(WebViewAppLinkBookTests.NOTES, null);

    const next = await WebViewAppLinkBookTests.openAsync(folder.path, []);
    Assert.areEqual("meetings https://example.net|notes https://example.com", WebViewAppLinkBookTests.describe(next));
    Assert.isFalse((await readFile(file, "utf8")).includes("Ask"));
  }

  @TestMethod
  @TestData(false, "meetings https://example.net")
  @TestData(true, "")
  public async forgetsWhatAFileHoldsThatCouldNotBeReadBefore(isEverySite: boolean, expected: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = join(folder.path, WebViewAppLinkBookTests.FILE);
    await mkdir(file);
    const book = await WebViewAppLinkBookTests.openAsync(folder.path, []);
    await rmdir(file);
    await writeFile(file, JSON.stringify({ appLinks: [WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.OTHER].map(t => ({ ...t.toJson(), handler: WebViewAppLinkBookTests.HANDLER })) }));

    const isCleared = await book.clearAsync(isEverySite ? null : WebViewAppLinkBookTests.SITE);

    const next = await WebViewAppLinkBookTests.openAsync(folder.path, []);
    Assert.isTrue(isCleared);
    Assert.areEqual(`${expected},${expected}`, [book, next].map(t => WebViewAppLinkBookTests.describe(t)).join(","));
  }

  private static async openAsync(folder: string | null, logs: string[]): Promise<WebViewAppLinkBook> {
    const book = new WebViewAppLinkBook(folder, "browser", t => logs.push(t));
    await book.loadAsync();
    return book;
  }

  private static describe(book: WebViewAppLinkBook): string {
    return book.all.map(t => `${t.scheme} ${t.origin}`).join("|");
  }
}
