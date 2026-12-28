/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { link, mkdir, realpath, rename, stat, symlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, parse } from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { SavedPageLocation } from "../../src/models/saved-page-location.js";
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

  private static async loadAsync(page: SavedPageFile, path: string = "", resourceType: string = "mainFrame", waitAsync: () => Promise<void> = () => new Promise<void>(() => undefined)): Promise<Response> {
    const frame = Object.assign(new FakeWebViewFrame(1), { url: page.access.address });
    const url = new URL(path, page.access.address).href;
    const request = { frame, url, webContentsId: 7, resourceType, method: "GET", id: 1 };
    Assert.isTrue(page.access.admit(request));
    const ticket = page.access.issue(request);
    return page.serveAsync(new Request(url, { headers: { [Resources.savedPageTicket]: ticket ?? String.empty } }), waitAsync);
  }

  @TestMethod
  public namesClosedFilesWithoutAnAddressOrDirectionControls(): void {
    const page = new SavedPageFile(7, "file:///Trip%20%E2%80%AEplan%0A.html");
    Assert.areEqual("Trip plan.html", page.shownTitle(String.empty));
    Assert.areEqual("Trip plan.html", page.shownTitle(page.url + "#day"));
    Assert.areEqual("Trip plan.html", page.shownTitle(page.access.address));
    Assert.areEqual("Trip plan.html", page.shownTitle(`\u202a${page.access.address}\u202c`));
    Assert.areEqual("\u202aDay one\u202c", page.shownTitle("\u202aDay one\u202c"));
    Assert.areEqual("100%.html", new SavedPageFile(7, "file:///100%.html").shownTitle(String.empty));
  }

  @TestMethod
  public checksLocalFoldersOwnersAndReplacementBoundaries(): void {
    Assert.isFalse(SavedPageLocation.isLocal("//server/share", "win32"));
    Assert.isTrue(SavedPageLocation.isLocal("C:/work", "win32"));
    Assert.isTrue(SavedPageLocation.isLocal("/work", "linux"));
    Assert.isTrue(SavedPageLocation.acceptsOwner(1n, undefined));
    Assert.isTrue(SavedPageLocation.acceptsOwner(0n, () => 2));
    Assert.isTrue(SavedPageLocation.acceptsOwner(2n, () => 2));
    Assert.isFalse(SavedPageLocation.acceptsOwner(1n, () => 2));
    const home = join(tmpdir(), "person");
    Assert.isTrue(SavedPageLocation.acceptsIdentity("1:2", "3:4", "linux", tmpdir(), home));
    Assert.isTrue(SavedPageLocation.acceptsIdentity("1:2", "1:2", "win32", tmpdir(), home));
    Assert.isTrue(SavedPageLocation.acceptsIdentity("1:2", "3:4", "win32", join(home, "pages"), home));
    Assert.isFalse(SavedPageLocation.acceptsIdentity("1:2", "3:4", "win32", tmpdir(), home));
    Assert.isFalse(SavedPageLocation.acceptsIdentity("1:2", "3:4", "win32", join(tmpdir(), "person-two"), home));
  }

  @TestMethod
  public async restoresOnlyBoundLocalFilesWithoutMarkingAnUnopenedEntryAsLoadedAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const folder = await realpath(root.path);
    const path = pathToFileURL(join(folder, "saved.html")).href;
    const entry = { key: "binding", path, folder, identity: "123:456" };
    Assert.isNull(new SavedPageLocation(path).save(entry.key));
    for (const change of [{ key: "other" }, { folder: "relative" }, { path: "https://example.com/saved.html" }])
      Assert.isNull(SavedPageLocation.restore(JsonReader.fromValue({ ...entry, ...change }), entry.key));
    const restored = SavedPageLocation.restore(JsonReader.fromValue({ ...entry, savedPageRun: "earlier" }), entry.key);
    Assert.areEqual(JSON.stringify(entry), JSON.stringify(restored?.save(entry.key)));
    const file = join(folder, "saved.html");
    await writeFile(file, "content");
    const info = await stat(file, { bigint: true });
    const location = new SavedPageLocation(path);
    Assert.isTrue(location.accept(folder, info, true));
    Assert.isFalse(location.accept(join(folder, "other"), info, true));
    const saved = JsonReader.fromValue(location.save(entry.key) ?? {});
    const awake = SavedPageLocation.restore(saved, entry.key);
    Assert.areEqual(saved.readString("savedPageRun"), JsonReader.fromValue(awake?.save(entry.key) ?? {}).readString("savedPageRun"));
  }

  @TestMethod
  public async refusesAReadWhenTheTabLeavesBeforeTheFileOpens(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const file = join(root.path, "Trip.html");
    await writeFile(file, "trip");
    const page = SavedPageFileTests.page(file);
    const pending = SavedPageFileTests.loadAsync(page);
    page.access.end();
    const response = await pending;
    Assert.areEqual(404, response.status);
    Assert.areEqual(Resources.missingPageBody, await response.text());
  }

  @TestMethod
  public async aDisplayAddressCanOnlyShowTheClosedPageAsync(): Promise<void> {
    const page = new SavedPageFile(7, "file:///Saved.html");
    Assert.isTrue(page.isClosed);
    page.access.noteStart({ url: page.access.address, isMainFrame: true, isSameDocument: false });
    const response = await SavedPageFileTests.loadAsync(page);
    Assert.areEqual(404, response.status);
    Assert.areEqual(Resources.missingPageBody, await response.text());
    Assert.isFalse(page.access.active);
    Assert.isTrue(page.takeFailure());
  }

  @TestMethod
  public async endsAccessWhenTheDriveDoesNotAnswerInTimeAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const file = join(root.path, "saved.html");
    await writeFile(file, "page");
    const page = SavedPageFileTests.page(file);
    Assert.areEqual(404, (await SavedPageFileTests.loadAsync(page, "", "mainFrame", () => Promise.resolve())).status);
    Assert.isFalse(page.access.active);
  }

  @TestMethod
  public async checksTheOpenFileAndKeepsItsRealFolderAcrossReplacementsAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const folder = join(root.path, "pages");
    await mkdir(folder);
    const file = join(folder, "saved.html");
    await writeFile(file, "first");
    const location = new SavedPageLocation(pathToFileURL(file).href);
    const readAsync = async (): Promise<Response> => {
      const page = new SavedPageFile(7, location);
      page.access.noteStart({ url: page.access.address, isMainFrame: true, isSameDocument: false });
      return SavedPageFileTests.loadAsync(page);
    };
    Assert.areEqual("first", await (await readAsync()).text());
    const savedIdentity = (): string => JsonReader.fromValue(location.save("binding") ?? {}).readString("identity");
    const first = savedIdentity();
    const info = await stat(file, { bigint: true });
    Assert.areEqual(SavedPageLocation.identityOf(info), first);
    Assert.areEqual("first", await (await readAsync()).text());
    Assert.areEqual(first, savedIdentity());
    await rename(file, join(folder, "old.html"));
    await writeFile(file, "second");
    Assert.areEqual("second", await (await readAsync()).text());
    Assert.isFalse(first === savedIdentity());
    const other = join(root.path, "other");
    await rename(folder, other);
    await symlink(other, folder, "junction");
    Assert.areEqual(404, (await readAsync()).status);
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async checksTheFileNumberAndCreationTimeOutsideTheHomeOnTheFirstLoadOnly(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const path = join(root.path, "saved.html");
    await writeFile(path, "saved");
    const info = await stat(path, { bigint: true });
    const identity = SavedPageLocation.identityOf(info);
    const home = homedir();
    const outside = join(parse(home).root, "shared");
    const page = (folder: string, expected: string): SavedPageLocation =>
      new SavedPageLocation(pathToFileURL(join(folder, "saved.html")).href, folder, expected);
    const location = page(outside, identity);
    Assert.isFalse(page(outside, `${info.ino + 1n}:${info.birthtimeNs}`).accept(outside, info, true));
    Assert.isFalse(page(outside, `${info.ino}:${info.birthtimeNs + 1n}`).accept(outside, info, true));
    Assert.isTrue(location.accept(outside, info, true));
    const saved = JsonReader.fromValue(location.save("binding") ?? {});
    const awake = SavedPageLocation.restore(saved, "binding");
    Assert.isTrue(location.accept(outside, Object.assign(info, { ino: info.ino + 1n }), true));
    Assert.isTrue(awake?.accept(outside, info, true) === true);
    Assert.isTrue(page(home, identity).accept(home, info, true));
    const network = String.raw`\\server\share`;
    Assert.isFalse(page(home, identity).acceptsFolder(network));
    const entry = { key: "binding", path: pathToFileURL(path).href, folder: network, identity };
    Assert.isNull(SavedPageLocation.restore(JsonReader.fromValue(entry), "binding"));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async refusesAnotherAccountsFileAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const file = join(root.path, "page.html");
    await writeFile(file, "page");
    const location = new SavedPageLocation(pathToFileURL(file).href);
    const info = await stat(file, { bigint: true });
    const folder = await realpath(root.path);
    Assert.isFalse(location.accept(folder, Object.assign(info, { uid: info.uid + 1n }), true));
    Assert.isTrue(location.accept(folder, Object.assign(info, { uid: 0n }), true));
  }

  @TestMethod
  public async refusesPicturesUntilThePageFileHasBeenCheckedAsync(): Promise<void> {
    await using root = await TemporaryFolderFixture.createAsync();
    const folder = join(root.path, "Trip_files");
    await mkdir(folder);
    await writeFile(join(folder, "map.png"), "picture");
    const page = SavedPageFileTests.page(join(root.path, "Trip.html"));
    const url = page.access.address;
    const request = { url, webContentsId: 7, resourceType: "mainFrame", method: "GET", id: 7 };
    Assert.isTrue(page.access.admit(request));
    const ticket = page.access.issue(request);
    Assert.areEqual(request.id, page.access.take(new Request(url, { headers: { [Resources.savedPageTicket]: ticket ?? String.empty } }))?.id);
    Assert.areEqual(404, (await SavedPageFileTests.loadAsync(page, "Trip_files/map.png", "image")).status);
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
    Assert.areEqual(404, (await page.serveAsync(new Request(page.access.address), () => Promise.resolve())).status);
    const response = await SavedPageFileTests.loadAsync(page);
    Assert.areEqual("text/html", response.headers.get("content-type"));
    Assert.isTrue(response.headers.get("content-security-policy")?.startsWith("sandbox ") === true);
    Assert.isTrue(response.headers.get("content-security-policy")?.includes("script-src 'none'") === true);
    Assert.isTrue(response.headers.get("content-security-policy")?.includes("font-src 'none'") === true);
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
    Assert.isTrue(missing.isFailure(1, missing.access.address));
    Assert.isFalse(missing.isFailure(2, missing.access.address));
    Assert.isFalse(missing.isFailure(1, missing.access.address + "/other"));
    Assert.isTrue(missing.takeFailure());
    Assert.isFalse(missing.isFailure(1, missing.access.address));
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
