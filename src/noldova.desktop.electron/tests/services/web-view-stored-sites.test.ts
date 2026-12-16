/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewStoredSites } from "../../src/services/web-view-stored-sites.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewStorageReader } from "../fixtures/fake-web-view-storage-reader.fixture.js";

@TestClass
export class WebViewStoredSitesTests {
  @TestMethod
  public async namesTheSitesWithACookieOfTheirWholeSiteOrStorageOfTheirOwnInTheOrderAsked(): Promise<void> {
    const reader = new FakeWebViewStorageReader();
    const clock = new FakeClock();
    reader.cookieHosts.push(".shop.example.com", "example.org", "10.0.0.1", "other.co.uk", ".shop.example.com");
    reader.usages.set("https://used.example", 12);
    reader.items.set("http://localhost:8080", 1);
    reader.databases.set("https://names.example", ["notes"]);

    const stored = await WebViewStoredSitesTests.create(reader, clock).findAsync([
      "https://names.example", "https://www.example.com", "https://none.example", "https://example.org", "http://10.0.0.1:81", "https://mine.co.uk", "https://used.example", "http://localhost:8080"
    ]);

    Assert.areEqual("https://names.example,https://www.example.com,https://example.org,http://10.0.0.1:81,https://used.example,http://localhost:8080", stored?.join(","));
    Assert.areEqual("https://names.example,https://none.example,https://mine.co.uk,https://used.example,http://localhost:8080", reader.opened.join(","));
    Assert.areEqual([
      "Storage.getUsageAndQuota {\"origin\":\"https://names.example\"}",
      "DOMStorage.getDOMStorageItems {\"storageId\":{\"storageKey\":\"https://names.example/\",\"isLocalStorage\":true}}",
      "IndexedDB.requestDatabaseNames {\"storageKey\":\"https://names.example/\"}"
    ].join("|"), reader.asked.slice(0, 3).join("|"));
    Assert.areEqual("1 0", `${reader.closes} ${clock.pending}`);
  }

  @TestMethod
  public async takesAHostEndingInADotForASiteOfItsOwnBesideTheSameHostWithoutIt(): Promise<void> {
    const reader = new FakeWebViewStorageReader();
    reader.cookieHosts.push("example.com", "dotted.example.");

    const stored = await WebViewStoredSitesTests.create(reader, new FakeClock()).findAsync(["https://example.com.", "https://dotted.example.:8443", "https://dotted.example", "https://example.com"]);

    Assert.areEqual("https://dotted.example.:8443,https://example.com", stored?.join(","));
  }

  @TestMethod
  public async answersNothingWhenTheEngineFailsOrTakesTooLongForASiteAndClosesItsPage(): Promise<void> {
    const failing = new FakeWebViewStorageReader();
    const slow = new FakeWebViewStorageReader();
    const held = Promise.withResolvers<void>();
    const clock = new FakeClock();
    failing.failure = new Error("The page is gone.");
    slow.hold = held.promise;

    const failed = await WebViewStoredSitesTests.create(failing, new FakeClock()).findAsync(["https://example.com"]);
    const waiting = WebViewStoredSitesTests.create(slow, clock).findAsync(["https://example.com", "https://example.org"]);
    await setImmediate();
    Assert.areEqual("https://example.com 1", `${slow.opened.join(",")} ${clock.pending}`);
    clock.advance(5000);
    const late = await waiting;
    held.resolve();
    await setImmediate();

    Assert.areEqual("null null", `${String(failed)} ${String(late)}`);
    Assert.areEqual("https://example.com", slow.opened.join(","));
    Assert.areEqual(0, slow.asked.length);
    Assert.areEqual("1 1 0", `${failing.closes} ${slow.closes} ${clock.pending}`);
  }

  @TestMethod
  public async answersNothingWhenTheProfileTakesTooLongToListItsCookiesAndClosesItsReader(): Promise<void> {
    const reader = new FakeWebViewStorageReader();
    const held = Promise.withResolvers<void>();
    const clock = new FakeClock();
    reader.cookieHold = held.promise;

    const waiting = WebViewStoredSitesTests.create(reader, clock).findAsync(["https://example.com"]);
    Assert.areEqual(1, clock.pending);
    clock.advance(5000);
    const late = await waiting;
    held.resolve();
    await setImmediate();

    Assert.isNull(late);
    Assert.areEqual(String.empty, `${reader.opened.join(",")}${reader.asked.join(",")}`);
    Assert.areEqual("1 0", `${reader.closes} ${clock.pending}`);
  }

  private static create(reader: FakeWebViewStorageReader, clock: FakeClock): WebViewStoredSites {
    return new WebViewStoredSites(reader, (milliseconds, signal) => clock.waitAsync(milliseconds, signal));
  }
}
