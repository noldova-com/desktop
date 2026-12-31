/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewLogins } from "../../src/services/web-view-logins.js";

@TestClass
export class WebViewLoginsTests {
  private static readonly WHOLE: string = "http://person:word@device.example/page?a=b#part";
  private static readonly SHOWN: string = "http://device.example/page?a=b#part";

  @TestMethod
  @TestData("http://person:word@device.example/page", "http://device.example/page")
  @TestData("https://person@device.example/", "https://device.example/")
  @TestData("https://:word@device.example/", "https://device.example/")
  @TestData("ws://person:word@device.example/live", "ws://device.example/live")
  @TestData("http://person%40home:a%3Ab@192.168.1.1:8080/", "http://192.168.1.1:8080/")
  @TestData("http://device.example/@person", "http://device.example/@person")
  @TestData("HTTP://device.example", "HTTP://device.example")
  @TestData("mailto:person@device.example", "mailto:person@device.example")
  @TestData("ftp://person:word@device.example/", "ftp://person:word@device.example/")
  @TestData("write to person@device.example", "write to person@device.example")
  @TestData("", "")
  public takesTheNameAndThePasswordOutOfAWebAddressAlone(address: string, shown: string): void {
    Assert.areEqual(shown, WebViewLogins.withoutLogin(address));
    Assert.areEqual(shown !== address, WebViewLogins.holdsLogin(address));
    Assert.areEqual(shown, new WebViewLogins(true).hide(address));
    Assert.areEqual(address, new WebViewLogins(false).hide(address));
  }

  @TestMethod
  public opensAKeptAddressWithItsLoginUntilThePersonAsksForItWithout(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const logins = new WebViewLogins(true);

    Assert.areEqual(SHOWN, logins.keep(WHOLE));
    Assert.areEqual(WHOLE, logins.reveal(SHOWN));
    Assert.areEqual(SHOWN, logins.keep(SHOWN));
    Assert.areEqual(WHOLE, logins.reveal(SHOWN));
    Assert.areEqual(SHOWN, logins.keep(SHOWN, false));
    Assert.areEqual(SHOWN, logins.reveal(SHOWN));

    logins.keep(WHOLE, false);
    Assert.areEqual(WHOLE, logins.reveal(SHOWN));
    logins.clear();
    Assert.areEqual(SHOWN, logins.reveal(SHOWN));
  }

  @TestMethod
  public keepsTheNewestLoginsAlone(): void {
    const logins = new WebViewLogins(true);
    const at = (index: number, login: string = String.empty): string => `http://${login}device.example/${index}`;

    for (let i = 0; i <= 100; i++)
      logins.keep(at(i, "person:word@"));

    Assert.areEqual(at(0), logins.reveal(at(0)));
    Assert.areEqual(at(1, "person:word@"), logins.reveal(at(1)));
    Assert.areEqual(at(100, "person:word@"), logins.reveal(at(100)));
  }

  @TestMethod
  @TestData("http://device.example/other", "http://person:word@device.example/other")
  @TestData("http://device.example:8080/", "http://device.example:8080/")
  @TestData("not an address", "not an address")
  public carriesALoginToAnotherAddressOfTheSameSiteAlone(redirect: string, expected: string): void {
    Assert.areEqual(expected, new WebViewLogins(true).carry(WebViewLoginsTests.WHOLE, redirect));
    Assert.areEqual(redirect, new WebViewLogins(true).carry(WebViewLoginsTests.SHOWN, redirect));
    Assert.areEqual(redirect, new WebViewLogins(true).carry("not an address", redirect));
  }

  @TestMethod
  public hidesLoginsInWhatTheEngineReportsAndKeepsTheOnesOfLinksThePersonMayOpen(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const report = (): unknown[] => [{ url: WHOLE, frame: { url: WHOLE }, id: 4 }, WHOLE, null, 3, { linkURL: WHOLE.replace("page", "link"), srcURL: "", pageURL: SHOWN }];
    const [open, closed] = [report(), report()];
    const logins = new WebViewLogins(true);

    logins.hideIn(open);
    new WebViewLogins(false).hideIn(closed);

    Assert.areEqual(JSON.stringify([{ url: SHOWN, frame: { url: WHOLE }, id: 4 }, SHOWN, null, 3, { linkURL: SHOWN.replace("page", "link"), srcURL: "", pageURL: SHOWN }]), JSON.stringify(open));
    Assert.areEqual(JSON.stringify(report()), JSON.stringify(closed));
    Assert.areEqual(SHOWN, logins.reveal(SHOWN));
    Assert.areEqual(WHOLE.replace("page", "link"), logins.reveal(SHOWN.replace("page", "link")));
  }

  @TestMethod
  public leavesNoLoginInAWarningOfTheEngine(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const warning = new Error(`Failed to load URL: ${WHOLE} with error: ERR_FAILED, from ${WHOLE}`);
    const plain = new Error(`Failed to load URL: ${SHOWN}?mail=person@site.example with error: ERR_FAILED`);
    const text = plain.message;

    WebViewLogins.hideInWarning(warning);
    WebViewLogins.hideInWarning(plain);

    Assert.areEqual(`Failed to load URL: ${SHOWN} with error: ERR_FAILED, from ${SHOWN}`, warning.message);
    Assert.areEqual(text, plain.message);
  }

  @TestMethod
  public leavesNoLoginInAViewsHistory(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const encode = (text: string, encoding: BufferEncoding): string => Buffer.concat([Buffer.from([9]), Buffer.from(text, encoding)]).toString("base64");
    const states = [encode(WHOLE, "utf16le"), encode(WHOLE, "utf8"), encode(SHOWN, "utf16le")];
    const history = new WebViewHistory([...states.map(t => ({ url: WHOLE, title: "Page", pageState: t })), { url: SHOWN, title: "Page" }], 1);

    const shown = new WebViewLogins(true).hideHistory(history);

    Assert.areEqual(JSON.stringify([{ url: SHOWN, title: "Page" }, { url: SHOWN, title: "Page" }, { url: SHOWN, title: "Page", pageState: states[2] }, { url: SHOWN, title: "Page" }]),
      JSON.stringify(shown.entries));
    Assert.areEqual(1, shown.index);
    Assert.areEqual(history, new WebViewLogins(false).hideHistory(history));
  }

  @TestMethod
  public opensTheNewPageOfARestoredHistoryWithItsLogin(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const logins = new WebViewLogins(true);
    logins.keep(WHOLE);
    const entry = { url: SHOWN, title: "Page" };
    const read = (...entries: readonly { readonly url: string; readonly title: string; readonly pageState?: string }[]): string =>
      logins.revealHistory(new WebViewHistory(entries, 1)).entries.map(t => t.url === WHOLE ? "whole" : "shown").join(",");

    Assert.areEqual("shown,whole", read(entry, entry));
    Assert.areEqual("shown,shown", read(entry, { ...entry, pageState: "AQID" }));
  }
}
