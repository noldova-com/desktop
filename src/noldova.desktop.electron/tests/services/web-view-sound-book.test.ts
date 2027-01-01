/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewSoundBook } from "../../src/services/web-view-sound-book.js";

@TestClass
export class WebViewSoundBookTests {
  private static readonly FILE: string = "noldova-web-view-sound-sites.json";

  @TestMethod
  public async keepsTheSitesAcrossRestartsAndCountsTheirSubdomains(): Promise<void> {
    await WebViewSoundBookTests.runAsync(async folder => {
      const book = new WebViewSoundBook(folder, "browser", () => undefined);
      const isSaved = await book.noteAsync("www.example.com") && await book.noteAsync("example.net") && await book.noteAsync("example.net") && await book.noteAsync("video.example.com");

      const next = new WebViewSoundBook(folder, "browser", () => undefined);
      await next.loadAsync();

      Assert.isTrue(isSaved);
      Assert.areEqual("{\"sites\":[\"example.net\",\"video.example.com\"]}", await readFile(join(folder, WebViewSoundBookTests.FILE), "utf8"));
      Assert.areEqual("true,true,false", ["example.com", "example.net", "example.org"].map(t => next.has(t)).join(","));
    });
  }

  @TestMethod
  public async keepsTheLastThousandSites(): Promise<void> {
    await WebViewSoundBookTests.runAsync(async folder => {
      await writeFile(join(folder, WebViewSoundBookTests.FILE), JSON.stringify({ sites: Array.from({ length: 1_000 }, (_, t) => `site-${t}.com`) }));
      const book = new WebViewSoundBook(folder, "browser", () => undefined);
      await book.loadAsync();
      const before = book.has("site-0.com");

      await book.noteAsync("new.com");

      Assert.areEqual("true,false,true,true", [before, book.has("site-0.com"), book.has("site-1.com"), book.has("new.com")].join(","));
    });
  }

  @TestMethod
  public async keepsNothingInAProfileWithoutAFolder(): Promise<void> {
    const book = new WebViewSoundBook(null, "browser", () => undefined);
    await book.loadAsync();

    const isSaved = await book.noteAsync("example.com");

    Assert.areEqual("false,false", [isSaved, book.has("example.com")].join(","));
    Assert.isTrue(await book.clearAsync());
  }

  @TestMethod
  public async forgetsASiteAndThenAllAndRemovesTheFile(): Promise<void> {
    await WebViewSoundBookTests.runAsync(async folder => {
      const book = new WebViewSoundBook(folder, "browser", () => undefined);
      await book.noteAsync("example.com");
      await book.noteAsync("example.net");

      await book.clearAsync("www.example.com");
      const one = ["example.com", "example.net"].map(t => book.has(t)).join(",");
      await book.clearAsync();

      Assert.areEqual("false,true", one);
      Assert.isFalse(book.has("example.net"));
      Assert.areEqual(0, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async bringsNoClearedSiteBackFromAFileItReadsLater(): Promise<void> {
    await WebViewSoundBookTests.runAsync(async folder => {
      const file = join(folder, WebViewSoundBookTests.FILE);
      const away = join(folder, "away");
      await writeFile(away, "{\"sites\":[\"example.com\",\"example.net\"]}");
      await mkdir(file);
      const logs: string[] = [];
      const book = new WebViewSoundBook(folder, "browser", t => logs.push(t));
      await book.loadAsync();
      const isFirstSaved = await book.clearAsync("example.com");
      await rmdir(file);
      await rename(away, file);

      const isSaved = await book.noteAsync("example.org");

      Assert.areEqual("false,true", [isFirstSaved, isSaved].join(","));
      Assert.areEqual("{\"sites\":[\"example.net\",\"example.org\"]}", await readFile(file, "utf8"));
      Assert.isTrue(logs[0]?.startsWith("The sites of browser that may start their sound could not be read, so their sound waits for a press: ") === true);
    });
  }

  @TestMethod
  public async saysWhenTheFileIsDamagedOrCantBeSaved(): Promise<void> {
    await WebViewSoundBookTests.runAsync(async folder => {
      await writeFile(join(folder, WebViewSoundBookTests.FILE), "{\"sites\":1}");
      await mkdir(join(folder, `${WebViewSoundBookTests.FILE}.tmp`));
      const logs: string[] = [];
      const book = new WebViewSoundBook(folder, "browser", t => logs.push(t));
      await book.loadAsync();

      const isSaved = await book.noteAsync("example.com");

      Assert.isFalse(isSaved);
      Assert.areEqual(2, logs.length);
      Assert.isTrue(logs[1]?.startsWith("The sites of browser that may start their sound could not be saved, so the next start reads the earlier ones: ") === true);
    });
  }

  private static async runAsync(runAsync: (folder: string) => Promise<void>): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), "sound-book-"));
    try {
      await runAsync(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
