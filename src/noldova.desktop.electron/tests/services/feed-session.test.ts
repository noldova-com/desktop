/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DailyCheckMark, FeedRequestGuard, FeedSession, type IFeedNetSession, type IFeedResponse, type IFeedWebRequest } from "@noldova/desktop.electron";
import { FolderCreation } from "@noldova/desktop.runtime";

import { ElectronMainFixture } from "../fixtures/electron-main.fixture.js";

@TestClass
export class FeedSessionTests {
  @TestMethod
  public installsTheGuardOnceBeforeTheFirstFetchAndReusesTheSession(): Promise<void> {
    return FeedSessionTests.withGuardAsync(async guard => {
      const events: string[] = [];
      const signals: AbortSignal[] = [];
      const caller = new AbortController();
      const session = new FeedSession(() => {
        events.push("create");
        return FeedSessionTests.createFake(events, signals);
      }, guard);

      const before = events.length;
      const first = await session.fetchAsync("https://updates.example.test/latest-linux-x64.yml", caller.signal);
      const second = await session.fetchAsync("https://updates.example.test/sample-app.AppImage", caller.signal);
      const isAbortedBefore = signals.map(t => t.aborted).join(",");
      caller.abort();

      Assert.areEqual(0, before);
      Assert.areEqual([
        "create",
        "onBeforeRequest",
        "onBeforeSendHeaders",
        "onResponseStarted",
        "onErrorOccurred",
        "fetch https://updates.example.test/latest-linux-x64.yml",
        "fetch https://updates.example.test/sample-app.AppImage"
      ].join("\n"), events.join("\n"));
      Assert.areEqual("https://updates.example.test/latest-linux-x64.yml https://updates.example.test/sample-app.AppImage",
        [await first.text(), await second.text()].join(" "));
      Assert.areEqual("false,false true,true", `${isAbortedBefore} ${signals.map(t => t.aborted).join(",")}`);
    });
  }

  @TestMethod
  public answersARefusedResponseWhenAStatusOutOfRangeFailsTheFetchAndFetchesAfreshOnTheNextCall(): Promise<void> {
    return FeedSessionTests.withGuardAsync(async guard => {
      const asset = "https://release-assets.githubusercontent.com/github-production-release-asset/1/2";
      let started: Parameters<IFeedWebRequest["onResponseStarted"]>[0] = () => undefined;
      const answers: (() => Promise<IFeedResponse>)[] = [
        () => {
          started({ id: 1, statusCode: 999, url: asset });
          return Promise.reject(new RangeError("init[\"status\"] must be in the range of 200 to 599, inclusive."));
        },
        () => Promise.resolve(new Response("version: 1.2.4")),
        () => Promise.reject(new TypeError("fetch failed"))
      ];
      const session = new FeedSession(() => ({
        webRequest: {
          onBeforeRequest: () => undefined,
          onBeforeSendHeaders: () => undefined,
          onResponseStarted: t => {
            started = t;
          },
          onErrorOccurred: () => undefined
        },
        fetch: () => answers.shift()?.() ?? Promise.reject(new Error("No answer is left."))
      }), guard);
      const signal = new AbortController().signal;

      const refused = await session.fetchAsync("https://updates.example.test/latest-linux-x64.yml", signal);
      const next = await session.fetchAsync("https://updates.example.test/latest-linux-x64.yml", signal);
      started({ id: 2, statusCode: 103, url: asset });
      const failure = await Assert.throwsAsync(() => session.fetchAsync("https://updates.example.test/latest-linux-x64.yml", signal), TypeError);

      Assert.areEqual(["false", "999", asset, String.empty, "true", "version: 1.2.4", "fetch failed"].join("\n"),
        [String(refused.ok), String(refused.status), refused.url, await refused.text(), String(next.ok), await next.text(), failure.message].join("\n"));
    });
  }

  @TestMethod
  @TestData(1, "net::ERR_NO_BUFFER_SPACE", "version: 1.2.4", 2)
  @TestData(2, "net::ERR_NO_BUFFER_SPACE", "version: 1.2.4", 3)
  @TestData(3, "net::ERR_NO_BUFFER_SPACE", "net::ERR_NO_BUFFER_SPACE", 3)
  @TestData(1, "net::ERR_CONNECTION_REFUSED", "net::ERR_CONNECTION_REFUSED", 1)
  public fetchesAgainOnlyWhenWindowsRefusedTheConnectionForWantOfBufferSpaceAndThreeTimesAtMost(failures: number, message: string, expected: string, fetches: number): Promise<void> {
    return FeedSessionTests.withGuardAsync(async guard => {
      const events: string[] = [];
      const fake = FeedSessionTests.createFake(events, []);
      let count = 0;
      const session = new FeedSession(() => ({
        webRequest: fake.webRequest,
        fetch: () => {
          count++;
          return count <= failures ? Promise.reject(new Error(message)) : Promise.resolve(new Response("version: 1.2.4"));
        }
      }), guard);

      const answer = await session.fetchAsync("https://updates.example.test/latest-linux-x64.yml", new AbortController().signal)
        .then(t => t.text(), (error: unknown) => error instanceof Error ? error.message : String.empty);

      Assert.areEqual(`${expected} ${String(fetches)}`, `${answer} ${String(count)}`);
      Assert.areEqual("onBeforeRequest,onBeforeSendHeaders,onResponseStarted,onErrorOccurred", events.join(","));
    });
  }

  @TestMethod
  public answersARefusedResponseAtOnceAndAbortsTheFetchWhenAStatusOutOfRangeStartsOnAFetchThatEndsOnlyWhenAborted(): Promise<void> {
    return FeedSessionTests.withGuardAsync(async guard => {
      const feed = "https://updates.example.test/latest-linux-x64.yml";
      const asset = "https://release-assets.githubusercontent.com/github-production-release-asset/1/2";
      let started: Parameters<IFeedWebRequest["onResponseStarted"]>[0] = () => undefined;
      const signals: AbortSignal[] = [];
      const session = new FeedSession(() => ({
        webRequest: {
          onBeforeRequest: () => undefined,
          onBeforeSendHeaders: () => undefined,
          onResponseStarted: t => {
            started = t;
          },
          onErrorOccurred: () => undefined
        },
        fetch: (_, init) => {
          signals.push(init.signal);
          return new Promise<IFeedResponse>((_resolve, reject) => {
            init.signal.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "AbortError")));
          });
        }
      }), guard);
      const caller = new AbortController();

      const fetching = session.fetchAsync(feed, caller.signal);
      started({ id: 1, statusCode: 302, url: feed });
      const isAbortedAfterTheRedirect = signals.map(t => t.aborted).join(",");
      started({ id: 2, statusCode: 600, url: asset });
      const refused = await fetching;

      Assert.areEqual(["false", "600", asset, "false", "true", "false"].join("\n"),
        [String(refused.ok), String(refused.status), refused.url, isAbortedAfterTheRedirect, signals.map(t => t.aborted).join(","), String(caller.signal.aborted)].join("\n"));
    });
  }

  @TestMethod
  public async answersARefusedResponseForEachOutOfRangeStatusARealSessionFetchesAfterARedirectAsync(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("feed-session-electron-");
    const started = ElectronMainFixture.start("feed-status-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless", "--enable-logging=stderr", folder]);
    try {
      Assert.areEqual(0, await started.endAsync(35_000, "The fetches"), started.text.errors);

      Assert.areEqual(JSON.stringify({
        answers: Array.from({ length: 20 }, () => "false 600 /answer"),
        lines: Array.from({ length: 20 }, () => "An update response from <host> had HTTP status 600, outside 200 to 599.")
      }), started.text.output.trim(), started.text.errors);
    }
    finally {
      started.process.kill("SIGKILL");
      await rm(folder, { recursive: true, force: true });
    }
  }

  private static createFake(events: string[], signals: AbortSignal[]): IFeedNetSession {
    return {
      webRequest: {
        onBeforeRequest: () => {
          events.push("onBeforeRequest");
        },
        onBeforeSendHeaders: () => {
          events.push("onBeforeSendHeaders");
        },
        onResponseStarted: () => {
          events.push("onResponseStarted");
        },
        onErrorOccurred: () => {
          events.push("onErrorOccurred");
        }
      },
      fetch: (url, init) => {
        events.push(`fetch ${url}`);
        signals.push(init.signal);
        return Promise.resolve(new Response(url));
      }
    };
  }

  private static async withGuardAsync(test: (guard: FeedRequestGuard) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("feed-session-");
    try {
      const mark = new DailyCheckMark(join(folder, "last-daily-update-check"), () => new Date(2026, 10, 8, 9), () => undefined);
      await test(new FeedRequestGuard("https://updates.example.test/", ["sample-app", "1.2.3", "linux", "x64"], mark, () => undefined));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
