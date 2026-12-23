/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { WebViewDownloadMark } from "../../src/services/web-view-download-mark.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";

@TestClass
export class WebViewDownloadMarkTests {
  @TestMethod
  public async carriesTheMarkOntoACopyOnWindowsOnly(): Promise<void> {
    for (const platform of ["win32", "linux"])
      await WebViewDownloadMarkTests.runAsync(platform, async (mark, folder, logged) => {
        const [source, copy] = [join(folder, "report.pdf"), join(folder, "copy.pdf")];
        await writeFile(source, "saved");
        await writeFile(copy, "saved");
        await writeFile(`${source}:Zone.Identifier`, "ZoneId=3");

        await mark.carryAsync(source, copy);

        const carried = await readFile(`${copy}:Zone.Identifier`, "utf8").catch(() => "none");
        Assert.areEqual(`${platform === "win32" ? "ZoneId=3" : "none"} saved 0`, `${carried} ${await readFile(copy, "utf8")} ${logged.length}`);
      });
  }

  @TestMethod
  public async logsACopyThatGetsNoMark(): Promise<void> {
    await WebViewDownloadMarkTests.runAsync("win32", async (mark, folder, logged) => {
      await mark.carryAsync(join(folder, "missing.pdf"), join(folder, "copy.pdf"));

      Assert.isTrue(logged.join(",").startsWith("A web view's download was saved without the mark that it's from the web: Error: ENOENT"));
      Assert.areEqual(0, (await readdir(folder)).length);
    });
  }

  private static async runAsync(platform: string, run: (mark: WebViewDownloadMark, folder: string, logged: readonly string[]) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    const environment = new FakeMainProcessEnvironment(platform);
    const logged: string[] = [];
    try {
      await run(new WebViewDownloadMark(environment, environment.programs, t => logged.push(t)), folder, logged);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
