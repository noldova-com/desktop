/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, readdir, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPermissionSetting, WebViewSiteApp } from "@noldova/desktop.protocol";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { WebViewAppLinkBook } from "../../src/services/web-view-app-link-book.js";

@TestClass
export class WebViewAppLinkBookTests {
  private static readonly FILE: string = "noldova-web-view-app-links.json";
  private static readonly SITE: string = "https://example.com";
  private static readonly MEETINGS: WebViewSiteApp = new WebViewSiteApp(WebViewAppLinkBookTests.SITE, "meetings", "Example Meetings", WebViewPermissionSetting.Allow);
  private static readonly NOTES: WebViewSiteApp = new WebViewSiteApp(WebViewAppLinkBookTests.SITE, "notes", "Example Notes", WebViewPermissionSetting.Block);
  private static readonly OTHER: WebViewSiteApp = new WebViewSiteApp("https://example.net", "meetings", "Example Meetings", WebViewPermissionSetting.Block);

  @TestMethod
  public async keepsAnAnswerForItsSiteAndAppAcrossRestarts(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const profile = join(folder.path, "profile");
    const logs: string[] = [];
    const book = await WebViewAppLinkBookTests.openAsync(profile, logs);
    for (const choice of [WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.NOTES, WebViewAppLinkBookTests.OTHER])
      Assert.isTrue(await book.setAsync(choice));

    const next = await WebViewAppLinkBookTests.openAsync(profile, logs);

    Assert.areEqual("Allow,Block,Block,Ask,Ask", [
      next.find(WebViewAppLinkBookTests.SITE, "meetings", "Example Meetings"), next.find(WebViewAppLinkBookTests.SITE, "notes", "Example Notes"),
      next.find("https://example.net", "meetings", "Example Meetings"), next.find("https://example.net", "notes", "Example Notes"),
      next.find(WebViewAppLinkBookTests.SITE, "meetings", "Another App")
    ].join(","));
    Assert.areEqual(WebViewAppLinkBookTests.FILE, (await readdir(profile)).join(","));
    Assert.areEqual("", logs.join("|"));
  }

  @TestMethod
  public async forgetsAnAnswerSetBackToAskASiteAndAllOfThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const book = await WebViewAppLinkBookTests.openAsync(folder.path, []);
    for (const choice of [WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.NOTES, WebViewAppLinkBookTests.OTHER])
      await book.setAsync(choice);

    await book.setAsync(new WebViewSiteApp(WebViewAppLinkBookTests.SITE, "meetings", "Example Meetings", WebViewPermissionSetting.Ask));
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

    const isSaved = await book.setAsync(WebViewAppLinkBookTests.MEETINGS);
    await rmdir(file);
    await writeFile(file, JSON.stringify({ appLinks: [WebViewAppLinkBookTests.MEETINGS, WebViewAppLinkBookTests.OTHER].map(t => ({ ...t.toJson(), setting: "Block" })) }));
    const isSavedNext = await book.setAsync(WebViewAppLinkBookTests.NOTES);

    Assert.isFalse(isSaved);
    Assert.isTrue(isSavedNext);
    Assert.areEqual(2, logs.length);
    Assert.areEqual("Allow,Block,Block", [
      book.find(WebViewAppLinkBookTests.SITE, "meetings", "Example Meetings"), book.find(WebViewAppLinkBookTests.SITE, "notes", "Example Notes"),
      book.find("https://example.net", "meetings", "Example Meetings")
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

    Assert.isFalse(await book.setAsync(WebViewAppLinkBookTests.MEETINGS));
    Assert.areEqual(1, logs.length);
    Assert.isTrue(logs.join("").startsWith("The apps that browser's sites may open could not be saved"));
  }

  @TestMethod
  public async keepsTheAnswersOfAPrivateProfileInMemoryAlone(): Promise<void> {
    const book = await WebViewAppLinkBookTests.openAsync(null, []);

    Assert.isTrue(await book.setAsync(WebViewAppLinkBookTests.MEETINGS));
    Assert.areEqual(WebViewPermissionSetting.Allow, book.find(WebViewAppLinkBookTests.SITE, "meetings", "Example Meetings"));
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
