/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { WebViewPermissionBook } from "../../src/services/web-view-permission-book.js";

@TestClass
export class WebViewPermissionBookTests {
  private static readonly FILE: string = "noldova-web-view-permissions.json";
  private static readonly SITE: string = "https://example.com";
  private static readonly CAMERA: WebViewSitePermission = new WebViewSitePermission(WebViewPermissionBookTests.SITE, WebViewPermission.Camera, WebViewPermissionSetting.Allow);
  private static readonly MICROPHONE: WebViewSitePermission = new WebViewSitePermission(WebViewPermissionBookTests.SITE, WebViewPermission.Microphone, WebViewPermissionSetting.Block);
  private static readonly OTHER: WebViewSitePermission = new WebViewSitePermission("https://example.net", WebViewPermission.Camera, WebViewPermissionSetting.Block);
  private static readonly END_NONE: () => Promise<void> = () => Promise.resolve();

  @TestMethod
  public async keepsWhatThePersonChoseAcrossRestarts(): Promise<void> {
    await WebViewPermissionBookTests.runAsync(async folder => {
      const profile = join(folder, "profile");
      const logs: string[] = [];
      const book = new WebViewPermissionBook(profile, "browser", t => logs.push(t), WebViewPermissionBookTests.END_NONE);
      await book.loadAsync();

      const isSaved = await book.setAsync([WebViewPermissionBookTests.CAMERA, WebViewPermissionBookTests.MICROPHONE, WebViewPermissionBookTests.OTHER]);
      const next = new WebViewPermissionBook(profile, "browser", t => logs.push(t), WebViewPermissionBookTests.END_NONE);
      await next.loadAsync();

      Assert.isTrue(isSaved);
      Assert.areEqual(3, next.all.length);
      Assert.areEqual("Allow,Block,Ask,Block", [
        next.find(WebViewPermissionBookTests.SITE, WebViewPermission.Camera), next.find(WebViewPermissionBookTests.SITE, WebViewPermission.Microphone),
        next.find(WebViewPermissionBookTests.SITE, WebViewPermission.ClipboardRead), next.find("https://example.net", WebViewPermission.Camera)
      ].join(","));
      Assert.areEqual(WebViewPermissionBookTests.FILE, (await readdir(profile)).join(","));
      Assert.areEqual("", logs.join("|"));
    });
  }

  @TestMethod
  public async forgetsAChoiceSetBackToAskASiteAndAllOfThem(): Promise<void> {
    await WebViewPermissionBookTests.runAsync(async folder => {
      const book = new WebViewPermissionBook(folder, "browser", () => undefined, WebViewPermissionBookTests.END_NONE);
      await book.setAsync([WebViewPermissionBookTests.CAMERA, WebViewPermissionBookTests.MICROPHONE, WebViewPermissionBookTests.OTHER]);

      await book.setAsync([new WebViewSitePermission(WebViewPermissionBookTests.SITE, WebViewPermission.Camera, WebViewPermissionSetting.Ask)]);
      const afterAsk = book.all.map(t => `${t.permission} ${t.origin}`).join("|");
      await book.clearAsync(WebViewPermissionBookTests.SITE);
      const afterSite = book.all.map(t => `${t.permission} ${t.origin}`).join("|");
      const isCleared = await book.clearAsync();

      Assert.areEqual("Microphone https://example.com|Camera https://example.net", afterAsk);
      Assert.areEqual("Camera https://example.net", afterSite);
      Assert.isTrue(isCleared);
      Assert.areEqual(0, book.all.length);
      Assert.areEqual("", (await readdir(folder)).join(","));
    });
  }

  @TestMethod
  public async dropsAQuestionTheFileHoldsAndTheChoiceBeforeIt(): Promise<void> {
    await WebViewPermissionBookTests.runAsync(async folder => {
      const camera = WebViewPermissionBookTests.CAMERA.toJson();
      const file = join(folder, WebViewPermissionBookTests.FILE);
      await writeFile(file, JSON.stringify({ permissions: [camera, { ...camera, setting: "Ask" }, { ...camera, permission: "Microphone", setting: "Ask" }, WebViewPermissionBookTests.OTHER.toJson()] }));
      const book = new WebViewPermissionBook(folder, "browser", () => undefined, WebViewPermissionBookTests.END_NONE);
      await book.loadAsync();

      const listed = book.all.map(t => `${t.permission} ${t.origin} ${t.setting}`).join("|");
      await book.setAsync([WebViewPermissionBookTests.OTHER]);

      Assert.areEqual("Camera https://example.net Block", listed);
      Assert.areEqual(JSON.stringify({ permissions: [WebViewPermissionBookTests.OTHER.toJson()] }), await readFile(file, "utf8"));
    });
  }

  @TestMethod
  public async asksAgainWhenTheFileIsDamagedAndSaysSo(): Promise<void> {
    await WebViewPermissionBookTests.runAsync(async folder => {
      const file = join(folder, WebViewPermissionBookTests.FILE);
      await writeFile(file, "{\"permissions\":[{\"origin\":\"https://example.com\",\"permission\":\"everything\",\"setting\":\"Allow\"}]}");
      const logs: string[] = [];
      const book = new WebViewPermissionBook(folder, "browser", t => logs.push(t), WebViewPermissionBookTests.END_NONE);

      await Promise.all([book.loadAsync(), book.loadAsync()]);
      await book.setAsync([WebViewPermissionBookTests.OTHER]);

      Assert.areEqual(1, logs.length);
      Assert.isTrue(logs[0]?.startsWith("The permissions of browser's sites could not be read, so its pages ask again: ") === true);
      Assert.areEqual("{\"permissions\":[{\"origin\":\"https://example.net\",\"permission\":\"Camera\",\"setting\":\"Block\"}]}", await readFile(file, "utf8"));
    });
  }

  @TestMethod
  public async saysWhenAChoiceCouldNotBeSavedAndKeepsItUntilTheAppQuits(): Promise<void> {
    await WebViewPermissionBookTests.runAsync(async folder => {
      await mkdir(join(folder, `${WebViewPermissionBookTests.FILE}.tmp`), { recursive: true });
      const logs: string[] = [];
      const book = new WebViewPermissionBook(folder, "browser", t => logs.push(t), WebViewPermissionBookTests.END_NONE);

      const isSaved = await book.setAsync([WebViewPermissionBookTests.CAMERA]);

      Assert.isFalse(isSaved);
      Assert.areEqual(WebViewPermissionSetting.Allow, book.find(WebViewPermissionBookTests.SITE, WebViewPermission.Camera));
      Assert.isTrue(logs[0]?.startsWith("The permissions of browser's sites could not be saved, so the next start reads the earlier ones: ") === true);
    });
  }

  @TestMethod
  public async writesNothingOverAFileItCouldNotReadAndAddsItsChoicesOnceItCan(): Promise<void> {
    await WebViewPermissionBookTests.runAsync(async folder => {
      const file = join(folder, WebViewPermissionBookTests.FILE);
      const away = join(folder, "away");
      await new WebViewPermissionBook(folder, "browser", () => undefined, WebViewPermissionBookTests.END_NONE).setAsync([WebViewPermissionBookTests.CAMERA, WebViewPermissionBookTests.MICROPHONE, WebViewPermissionBookTests.OTHER]);
      await rename(file, away);
      await mkdir(file);
      const logs: string[] = [];
      const book = new WebViewPermissionBook(folder, "browser", t => logs.push(t), WebViewPermissionBookTests.END_NONE);
      await book.loadAsync();

      const isSaved = await book.setAsync([new WebViewSitePermission(WebViewPermissionBookTests.SITE, WebViewPermission.Camera, WebViewPermissionSetting.Ask)]);
      const isForgotten = await book.clearAsync("https://example.net");
      const isFolderKept = (await readdir(folder)).includes(WebViewPermissionBookTests.FILE);
      await rmdir(file);
      await rename(away, file);
      const isSavedLater = await book.setAsync([new WebViewSitePermission(WebViewPermissionBookTests.SITE, WebViewPermission.ClipboardRead, WebViewPermissionSetting.Block)]);

      Assert.areEqual("false,false,true,true", [isSaved, isForgotten, isFolderKept, isSavedLater].join(","));
      Assert.areEqual("ClipboardRead,Microphone", book.all.map(t => t.permission).sort().join(","));
      Assert.areEqual(3, logs.length);
      const next = new WebViewPermissionBook(folder, "browser", () => undefined, WebViewPermissionBookTests.END_NONE);
      await next.loadAsync();
      Assert.areEqual(2, next.all.length);
    });
  }

  @TestMethod
  public async leavesNothingOfASaveThatRanWhileEverythingWasForgotten(): Promise<void> {
    await WebViewPermissionBookTests.runAsync(async folder => {
      const book = new WebViewPermissionBook(folder, "browser", () => undefined, WebViewPermissionBookTests.END_NONE);
      await book.loadAsync();

      const saved = book.setAsync([WebViewPermissionBookTests.CAMERA]);
      const cleared = book.clearAsync();

      Assert.areEqual("true,true", (await Promise.all([saved, cleared])).join(","));
      Assert.areEqual("", (await readdir(folder)).join(","));
    });
  }

  @TestMethod
  public async keepsTheChoicesOfAProfileWithoutAFolderInMemory(): Promise<void> {
    const book = new WebViewPermissionBook(null, "browser", () => undefined, WebViewPermissionBookTests.END_NONE);
    await book.loadAsync();

    const isSaved = await book.setAsync([WebViewPermissionBookTests.CAMERA]);

    Assert.isTrue(isSaved);
    Assert.areEqual(1, book.all.length);
  }

  @TestMethod
  public async takesBackOnlyWhatIsNoLongerAllowedAndAnswersOnceItHasEnded(): Promise<void> {
    const taken: string[] = [];
    const ended = Promise.withResolvers<void>();
    const book = new WebViewPermissionBook(null, "browser", () => undefined, (origin, permissions) => {
      taken.push(`${origin ?? "every site"} ${permissions.join("+")}`);
      return ended.promise;
    });
    const answers: boolean[] = [];

    await book.setAsync([WebViewPermissionBookTests.CAMERA]);
    const afterAllow = taken.length;
    const changes = [
      book.setAsync([WebViewPermissionBookTests.CAMERA, WebViewPermissionBookTests.MICROPHONE, WebViewPermissionBookTests.OTHER]),
      book.setAsync([new WebViewSitePermission(WebViewPermissionBookTests.SITE, WebViewPermission.Camera, WebViewPermissionSetting.Ask)]),
      book.clearAsync(WebViewPermissionBookTests.SITE), book.clearAsync()
    ].map(async t => answers.push(await t));
    await new Promise(resolve => setImmediate(resolve));
    const before = answers.length;
    ended.resolve();
    await Promise.all(changes);

    const all = Object.values(WebViewPermission).join("+");
    Assert.areEqual("0,0,true,true,true,true", [afterAllow, before, ...answers].join(","));
    Assert.areEqual(`https://example.com Microphone,https://example.net Camera,https://example.com Camera,https://example.com ${all},every site ${all}`, taken.join(","));
  }

  private static async runAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
