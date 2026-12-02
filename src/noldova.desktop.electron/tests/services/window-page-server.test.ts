/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WindowPageServer } from "@noldova/desktop.electron";
import { FolderCreation } from "@noldova/desktop.runtime";

import { FakeWindowSession } from "../fixtures/fake-window-session.fixture.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

interface IServing {
  readonly folder: string;
  readonly logs: string[];
  serveAsync(address: string, method?: string): Promise<Response>;
}

@TestClass
export class WindowPageServerTests {
  private static readonly PAGE: string = "<!doctype html><title>Window</title>";
  private static readonly SCRIPT: string = "console.log(1);";

  @TestMethod
  public registersAStandardSecureFetchingSchemeAndServesItOnceOnASession(): void {
    const session = new FakeWindowSession();
    const server = new WindowPageServer("unused", () => undefined);

    server.serveOn(session);
    server.serveOn(session);

    Assert.areEqual("{\"scheme\":\"desktop-window\",\"privileges\":{\"standard\":true,\"secure\":true,\"supportFetchAPI\":true,\"codeCache\":true}}",
      JSON.stringify(WindowPageServer.scheme));
    Assert.areEqual("desktop-window", session.protocol.handled.join(","));
  }

  @TestMethod
  public answersTheRequestsOfTheSessionItServesOn(): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      const session = new FakeWindowSession();
      new WindowPageServer(t.folder, line => t.logs.push(line)).serveOn(session);

      const answer = await session.protocol.serveAsync("desktop-window://app/index.html");

      Assert.areEqual(WindowPageServerTests.PAGE, await answer.text());
      Assert.areEqual(0, t.logs.length);
    });
  }

  @TestMethod
  public servesTheWindowsFilesWithTheirTypes(): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      const page = await t.serveAsync("desktop-window://app/index.html");
      const script = await t.serveAsync("desktop-window://app/assets/main.js");
      const unknown = await t.serveAsync("desktop-window://app/assets/data.bin");

      Assert.areEqual("200|text/html; charset=utf-8|nosniff|no-cache", WindowPageServerTests.headers(page));
      Assert.areEqual(WindowPageServerTests.PAGE, await page.text());
      Assert.areEqual("200|text/javascript; charset=utf-8|nosniff|no-cache", WindowPageServerTests.headers(script));
      Assert.areEqual(WindowPageServerTests.SCRIPT, await script.text());
      Assert.areEqual("200|application/octet-stream|nosniff|no-cache", WindowPageServerTests.headers(unknown));
      Assert.areEqual(0, t.logs.length);
    });
  }

  @TestMethod
  public servesAFileWhoseNameIsEncoded(): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      await writeFile(path.join(t.folder, "a page.html"), WindowPageServerTests.PAGE);

      const answer = await t.serveAsync("desktop-window://app/a%20page.html");

      Assert.areEqual("200|text/html; charset=utf-8|nosniff|no-cache", WindowPageServerTests.headers(answer));
      Assert.areEqual(0, t.logs.length);
    });
  }

  @TestMethod
  @TestData("desktop-window://app/index.html", "POST")
  @TestData("desktop-window://other/index.html", "GET")
  @TestData("desktop-window://app/index.html?page=1", "GET")
  @TestData("desktop-window://app/assets%2Fmain.js", "GET")
  @TestData("desktop-window://app/assets%5cmain.js", "GET")
  @TestData("desktop-window://app/index.html%00", "GET")
  @TestData("desktop-window://app/%2e%2e%2fsecret.txt", "GET")
  @TestData("desktop-window://app/", "GET")
  @TestData("desktop-window://app/assets//main.js", "GET")
  @TestData("desktop-window://app/%E0%A4%A", "GET")
  public refusesAnAddressThatIsNotAPlainPathOnTheAppsHost(address: string, method: string): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      await WindowPageServerTests.expectRefusedAsync(t, await t.serveAsync(address, method), "not a GET of a path on the window app's host");
    });
  }

  @TestMethod
  public refusesAMissingFile(): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      await WindowPageServerTests.expectRefusedAsync(t, await t.serveAsync("desktop-window://app/missing.js"),
        "it is not a file inside the window app's folder");
    });
  }

  @TestMethod
  public refusesAFolder(): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      await WindowPageServerTests.expectRefusedAsync(t, await t.serveAsync("desktop-window://app/assets"), "the file could not be read");
    });
  }

  @TestMethod
  public refusesEveryFileWhenTheFolderIsMissing(): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      await rm(t.folder, { recursive: true, force: true });

      await WindowPageServerTests.expectRefusedAsync(t, await t.serveAsync("desktop-window://app/index.html"),
        "it is not a file inside the window app's folder");
    });
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public refusesALinkToAFileOutsideTheFolder(): Promise<void> {
    return WindowPageServerTests.runAsync(async t => {
      const outside = `${t.folder}-outside.txt`;
      await writeFile(outside, "secret");
      try {
        await symlink(outside, path.join(t.folder, "linked.txt"));

        await WindowPageServerTests.expectRefusedAsync(t, await t.serveAsync("desktop-window://app/linked.txt"),
          "it is not a file inside the window app's folder");
      }
      finally {
        await rm(outside, { force: true });
      }
    });
  }

  private static async runAsync(test: (serving: IServing) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-window-pages-");
    try {
      await writeFile(path.join(folder, "index.html"), WindowPageServerTests.PAGE);
      await mkdir(path.join(folder, "assets"));
      await writeFile(path.join(folder, "assets", "main.js"), WindowPageServerTests.SCRIPT);
      await writeFile(path.join(folder, "assets", "data.bin"), "data");
      const logs: string[] = [];
      const server = new WindowPageServer(folder, line => logs.push(line));
      await test({ folder, logs, serveAsync: (address, method) => server.serveAsync(new Request(address, { method: method ?? "GET" })) });
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  private static headers(answer: Response): string {
    return [String(answer.status), ...["Content-Type", "X-Content-Type-Options", "Cache-Control"].map(t => answer.headers.get(t))].join("|");
  }

  private static async expectRefusedAsync(serving: IServing, answer: Response, reason: string): Promise<void> {
    Assert.areEqual("404||nosniff|no-cache|0", `${WindowPageServerTests.headers(answer)}|${(await answer.arrayBuffer()).byteLength}`);
    Assert.areEqual(`A window page file was not served: ${reason}.`, serving.logs.join("\n"));
    Assert.isFalse(serving.logs.some(t => t.includes(serving.folder)), serving.logs.join("\n"));
  }
}
