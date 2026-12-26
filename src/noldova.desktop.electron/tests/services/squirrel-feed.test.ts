/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { SquirrelFeed, UpdateNotStagedException } from "@noldova/desktop.electron";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";

@TestClass
export class SquirrelFeedTests {
  private static readonly CONTENT: string = "Noldova Desktop Sample 1.3.0 for macOS";

  @TestMethod
  public givesTheZipOnlyToARequestWithItsSecretAndNothingOnceClosed(): Promise<void> {
    return SquirrelFeedTests.withFileAsync(async file => {
      const feed = await SquirrelFeed.openAsync(file, () => undefined);
      const statuses: number[] = [];
      for (const [path, headers] of [["/", {}], ["/", { Authorization: "Bearer other" }], ["/update.zip", feed.headers]] as const)
        statuses.push((await fetch(`${feed.url}${path}`, { headers })).status);

      const answer = await fetch(feed.url, { headers: feed.headers });
      const { url } = await answer.json() as { url: string };
      const zip = await fetch(url);
      const content = await zip.text();
      feed.close();

      Assert.areEqual(JSON.stringify([404, 404, 404]), JSON.stringify(statuses));
      Assert.areEqual(200, answer.status);
      Assert.isTrue(url.startsWith(`${feed.url}/`) && url.endsWith(".zip"));
      Assert.areEqual(SquirrelFeedTests.CONTENT, content);
      Assert.areEqual(String(SquirrelFeedTests.CONTENT.length), zip.headers.get("Content-Length"));
      Assert.isTrue(feed.url.startsWith("http://127.0.0.1:"));
      await Assert.throwsAsync(() => fetch(feed.url, { headers: feed.headers }), Error);
    });
  }

  @TestMethod
  public logsAZipItCannotGiveWholeAndRefusesOneThatIsGone(): Promise<void> {
    return SquirrelFeedTests.withFileAsync(async file => {
      const lines: string[] = [];
      const feed = await SquirrelFeed.openAsync(file, t => lines.push(t));
      try {
        const { url } = await (await fetch(feed.url, { headers: feed.headers })).json() as { url: string };
        await rm(file);

        await Assert.throwsAsync(async () => (await fetch(url)).text(), Error);
        await Condition.waitAsync(() => lines.length === 1);

        Assert.isTrue(lines[0]?.startsWith("The ready update could not be given to macOS whole: Error: ENOENT") === true, lines[0]);
        await Assert.throwsAsync(() => SquirrelFeed.openAsync(file, () => undefined), Error);
      }
      finally {
        feed.close();
      }
    });
  }

  @TestMethod
  public refusesAServerWithoutAPort(): void {
    Assert.areEqual("http://127.0.0.1:8080", SquirrelFeed.formatUrl({ address: "127.0.0.1", family: "IPv4", port: 8080 }));
    Assert.throws(() => SquirrelFeed.formatUrl(null), UpdateNotStagedException);
    Assert.throws(() => SquirrelFeed.formatUrl("/tmp/socket"), UpdateNotStagedException);
  }

  private static async withFileAsync(run: (file: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-squirrel-feed-");
    try {
      const file = join(folder, "Noldova Desktop Sample-1.3.0-macos-arm64.zip");
      await writeFile(file, SquirrelFeedTests.CONTENT);
      await run(file);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
