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
  @TestData("http://device.example/other", "http://person:word@device.example/other")
  @TestData("http://device.example:8080/", "http://device.example:8080/")
  @TestData("not an address", "not an address")
  public carriesALoginToAnotherAddressOfTheSameSiteAlone(redirect: string, expected: string): void {
    Assert.areEqual(expected, new WebViewLogins(true).carry(WebViewLoginsTests.WHOLE, redirect));
    Assert.areEqual(redirect, new WebViewLogins(true).carry(WebViewLoginsTests.SHOWN, redirect));
    Assert.areEqual(redirect, new WebViewLogins(true).carry("not an address", redirect));
  }

  @TestMethod
  public hidesLoginsInWhatTheEngineReports(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const report = (): unknown[] => [{ url: WHOLE, frame: { url: WHOLE }, id: 4 }, WHOLE, null, 3, { linkURL: WHOLE.replace("page", "link"), srcURL: "", pageURL: SHOWN, linkText: `At ${WHOLE}` }, `About ${WHOLE}`];
    const [open, closed] = [report(), report()];
    const logins = new WebViewLogins(true);

    logins.hideIn(open);
    new WebViewLogins(false).hideIn(closed);

    Assert.areEqual(JSON.stringify([{ url: SHOWN, frame: { url: WHOLE }, id: 4 }, SHOWN, null, 3, { linkURL: SHOWN.replace("page", "link"), srcURL: "", pageURL: SHOWN, linkText: `At ${SHOWN}` }, `About ${SHOWN}`]), JSON.stringify(open));
    Assert.areEqual(JSON.stringify(report()), JSON.stringify(closed));
  }

  @TestMethod
  public hidesLoginsInTheListsTheEngineReports(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const [open, closed] = [[{}, [WHOLE, SHOWN, [{ url: WHOLE }]]], [{}, [WHOLE]]];

    new WebViewLogins(true).hideIn(open);
    new WebViewLogins(false).hideIn(closed);

    Assert.areEqual(JSON.stringify([{}, [SHOWN, SHOWN, [{ url: SHOWN }]]]), JSON.stringify(open));
    Assert.areEqual(JSON.stringify([{}, [WHOLE]]), JSON.stringify(closed));
  }

  @TestMethod
  public hidesLoginsWhereverAnAnswerOfTheEngineHoldsThem(): void {
    const { WHOLE, SHOWN } = WebViewLoginsTests;
    const answer = { currentIndex: 1, isDone: true, none: null, entries: [{ id: 3, url: WHOLE, userTypedURL: WHOLE, title: `Panel at ${WHOLE} today` }, WHOLE, [WHOLE]], frame: { parts: { any: WHOLE } }, mail: "person@device.example" };

    const shown = new WebViewLogins(true).hideObject(answer);

    Assert.areEqual(JSON.stringify(answer).replaceAll(WHOLE, SHOWN), JSON.stringify(shown));
    Assert.isTrue(JSON.stringify(answer).includes(WHOLE));
    Assert.areEqual(answer, new WebViewLogins(false).hideObject(answer));
  }

  @TestMethod
  @TestData("Authorization", "Basic cGVyc29uOndvcmQ=", false)
  @TestData("authorization", "basic cGVyc29uOndvcmQ=", false)
  @TestData("Authorization", "Digest username=\"person\", realm=\"home\"", false)
  @TestData("Authorization", "NTLM TlRMTVNT", false)
  @TestData("Authorization", "Negotiate TlRMTVNT", false)
  @TestData("Authorization", "Bearer page-token", true)
  @TestData("X-Kind", "Basic plan", true)
  public leavesOutTheHeaderThatSignsIn(name: string, value: string, isKept: boolean): void {
    const line = `${name}: ${value}\r\n`;
    const request = { headers: { Accept: "*/*", [name]: value }, requestHeadersText: `GET / HTTP/1.1\r\n${line}Accept: */*\r\n`, text: line };

    const shown = new WebViewLogins(true).hideObject(request);

    Assert.areEqual(JSON.stringify({ headers: { Accept: "*/*", ...isKept ? { [name]: value } : {} }, requestHeadersText: `GET / HTTP/1.1\r\n${isKept ? line : ""}Accept: */*\r\n`, text: line }), JSON.stringify(shown));
  }

  @TestMethod
  public keepsAnAuthorizationThatIsNoText(): void {
    Assert.areEqual("{\"authorization\":{\"kind\":\"Basic\"},\"requestHeadersText\":4}", JSON.stringify(new WebViewLogins(true).hideObject({ authorization: { kind: "Basic" }, requestHeadersText: 4 })));
  }

  @TestMethod
  @TestData("http://person:word@device.example/", "http://device.example/")
  @TestData("Panel at http://person:word@device.example/ and https://other:word@[::1]:8080, open", "Panel at http://device.example/ and https://[::1]:8080, open")
  @TestData("(WSS://person:it's@device.example)", "(WSS://device.example)")
  @TestData("seehttp://person%40home@device.example/", "seehttp://device.example/")
  @TestData("Mail to person@device.example, http://device.example/@person", "Mail to person@device.example, http://device.example/@person")
  @TestData("", "")
  public takesTheLoginOfEveryAddressOutOfAText(text: string, shown: string): void {
    Assert.areEqual(shown, new WebViewLogins(true).hideText(text));
    Assert.areEqual(text, new WebViewLogins(false).hideText(text));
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
    const states = [encode(WHOLE, "utf16le"), encode(WHOLE, "utf8"), encode(SHOWN, "utf16le"), encode("http://person:it's@device.example/", "utf16le")];
    const history = new WebViewHistory([...states.map(t => ({ url: WHOLE, title: `Page at ${WHOLE}`, pageState: t })), { url: SHOWN, title: "Page" }], 1);

    const at = `Page at ${SHOWN}`;

    const shown = new WebViewLogins(true).hideHistory(history);

    Assert.areEqual(JSON.stringify([{ url: SHOWN, title: at }, { url: SHOWN, title: at }, { url: SHOWN, title: at, pageState: states[2] }, { url: SHOWN, title: at }, { url: SHOWN, title: "Page" }]),
      JSON.stringify(shown.entries));
    Assert.areEqual(1, shown.index);
    Assert.areEqual(history, new WebViewLogins(false).hideHistory(history));
  }
}
