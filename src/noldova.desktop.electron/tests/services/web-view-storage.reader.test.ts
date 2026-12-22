/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewStorageReader } from "../../src/services/web-view-storage.reader.js";
import { FakeWebViewStoragePage } from "../fixtures/fake-web-view-storage-page.fixture.js";

@TestClass
export class WebViewStorageReaderTests {
  @TestMethod
  public async opensOnePageAtTheSitesAddressAsksItAndClosesIt(): Promise<void> {
    const calls: string[] = [];
    const reader = new WebViewStorageReader(() => Promise.resolve(["example.com"]), () => new FakeWebViewStoragePage(calls.length + 7, calls));

    const before = reader.contentsId;
    const hosts = await reader.readCookieHostsAsync();
    await reader.openAsync("https://example.com");
    await reader.sendAsync("Storage.getUsageAndQuota", {});
    await reader.openAsync("https://example.org");
    const open = reader.contentsId;
    reader.close();

    Assert.areEqual("null example.com 7 null", `${String(before)} ${hosts.join(",")} ${String(open)} ${String(reader.contentsId)}`);
    Assert.areEqual([
      "7 load data:text/html, https://example.com/", "7 send Storage.getUsageAndQuota", "7 load data:text/html, https://example.org/", "7 close"
    ].join("|"), calls.join("|"));
  }

  @TestMethod
  public async opensNoPageAndAsksNothingOnceClosedEvenWhenALoadEndsAfterTheClose(): Promise<void> {
    const calls: string[] = [];
    const held = Promise.withResolvers<void>();
    let pages = 0;
    const reader = new WebViewStorageReader(() => Promise.resolve([]), () => {
      pages += 1;
      const page = new FakeWebViewStoragePage(pages, calls);
      page.hold = held.promise;
      return page;
    });

    const loading = reader.openAsync("https://example.com");
    reader.close();
    held.resolve();
    await loading;
    const failures = await Promise.allSettled([reader.openAsync("https://example.com"), Promise.try(() => reader.sendAsync("Storage.getUsageAndQuota", {}))]);
    reader.close();

    Assert.areEqual("rejected rejected", failures.map(t => t.status).join(" "));
    Assert.areEqual("1 load data:text/html, https://example.com/|1 close", calls.join("|"));
    Assert.areEqual(1, pages);
  }
}
