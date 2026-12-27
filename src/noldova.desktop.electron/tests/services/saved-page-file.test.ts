/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { link, mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { Resources } from "../../src/resources.js";
import { SavedPageFile } from "../../src/services/saved-page-file.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

@TestClass
export class SavedPageFileTests {
  private static page(file: string): SavedPageFile {
    const page = SavedPageFile.create(7, pathToFileURL(file).href);
    if (Object.isNull(page))
      throw new Error("Expected an opening for the test file.");
    page.access.noteStart({ url: page.access.address, isMainFrame: true, isSameDocument: false });
    return page;
  }

  private static async loadAsync(page: SavedPageFile, path: string = "", resourceType: string = "mainFrame"): Promise<Response> {
    const frame = Object.assign(new FakeWebViewFrame(1), { url: page.access.address });
    const url = new URL(path, page.access.address).href;
    const request = { frame, url, webContentsId: 7, resourceType, method: "GET", id: 1 };
    Assert.isTrue(page.access.admit(request));
    const ticket = page.access.issue(request);
    return page.serveAsync(new Request(url, { headers: { [Resources.savedPageTicket]: ticket ?? String.empty } }));
  }

  @TestMethod
  public async servesOnlyThePageAndItsOwnPicturesAndStylesAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const file = join(root.path, "My page.HTM");
    const folder = join(root.path, "My page_files");
    await mkdir(join(folder, "sub"), { recursive: true });
    await writeFile(file, "<title>Page</title>");
    await writeFile(join(folder, "style.css"), "body {}");
    await writeFile(join(folder, "sub", "a.png"), "picture");
    await writeFile(join(folder, ".secret.png"), "hidden");
    await writeFile(join(folder, "a.js"), "script");
    await writeFile(join(root.path, "sibling.png"), "other");
    await link(join(root.path, "sibling.png"), join(folder, "hard.png"));
    const page = SavedPageFileTests.page(file);
    Assert.areEqual(404, (await page.serveAsync(new Request(page.access.address))).status);
    const response = await SavedPageFileTests.loadAsync(page);
    Assert.areEqual("text/html", response.headers.get("content-type"));
    Assert.isTrue(response.headers.get("content-security-policy")?.startsWith("sandbox ") === true);
    Assert.areEqual("<title>Page</title>", await response.text());
    Assert.areEqual("body {}", await (await SavedPageFileTests.loadAsync(page, "My%20page_files/style.css", "stylesheet")).text());
    Assert.areEqual("picture", await (await SavedPageFileTests.loadAsync(page, "My%20page_files/sub/a.png?v=1", "image")).text());
    for (const name of ["sibling.png", "My%20page_files%2Fsub/a.png", "My%20page_files/%2e%2e/sibling.png", "My%20page_files/%252e%252e/sibling.png",
      "My%20page_files/.secret.png", "My%20page_files/missing.png", "My%20page_files/style.css", "My%20page_files/a.js", "My%20page_files/hard.png",
      "My%20page_files/invalid%.png", "My%20page_files/a.png:stream", "My%20page_files/sub%5Ca.png", "My%20page_files/sub/a.png/part.png"]) {
      const answer = await SavedPageFileTests.loadAsync(page, name, "image");
      Assert.areEqual(404, answer.status);
      Assert.areEqual("", await answer.text());
    }
    Assert.areEqual(404, (await SavedPageFileTests.loadAsync(page, "My%20page_files/sub/a.png", "stylesheet")).status);
  }

  @TestMethod
  public async refusesAMissingPageAndAFolderThatPointsElsewhereAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const file = join(root.path, "page.xhtml");
    Assert.isNull(SavedPageFile.create(7, "https://example.test/page.html"));
    const missing = SavedPageFileTests.page(file);
    Assert.areEqual(404, (await SavedPageFileTests.loadAsync(missing)).status);
    Assert.isTrue(missing.takeFailure());
    Assert.isFalse(missing.takeFailure());
    Assert.isFalse(missing.access.active);
    await writeFile(file, "page");
    const page = SavedPageFileTests.page(file);
    const response = await SavedPageFileTests.loadAsync(page);
    Assert.areEqual("application/xhtml+xml", response.headers.get("content-type"));
    Assert.areEqual("page", await response.text());
    await mkdir(join(root.path, "other"));
    await writeFile(join(root.path, "other", "a.png"), "outside");
    await symlink(join(root.path, "other"), join(root.path, "page_files"), "junction");
    Assert.areEqual(404, (await SavedPageFileTests.loadAsync(page, "page_files/a.png", "image")).status);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async refusesPipesAndSymbolicLinksAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const file = join(root.path, "page.html");
    execFileSync("mkfifo", [file]);
    Assert.areEqual(404, (await SavedPageFileTests.loadAsync(SavedPageFileTests.page(file))).status);
    const linked = join(root.path, "linked.html");
    await symlink(file, linked);
    Assert.areEqual(404, (await SavedPageFileTests.loadAsync(SavedPageFileTests.page(linked))).status);
  }
}
