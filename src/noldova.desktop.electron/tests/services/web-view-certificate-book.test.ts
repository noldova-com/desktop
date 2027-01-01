/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewCertificateRefusal } from "../../src/models/web-view-certificate-refusal.js";
import { WebViewCertificateBook } from "../../src/services/web-view-certificate-book.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

@TestClass
export class WebViewCertificateBookTests {
  @TestMethod
  public acceptsOnlyTheSitePortAndCertificatesThePersonOpenedAndRemembersTheSiteAfterAClearing(): void {
    const book = new WebViewCertificateBook();
    const refusalOf = (address: string, fingerprint: string): WebViewCertificateRefusal => {
      const { origin, hostname } = new URL(address);
      return new WebViewCertificateRefusal(origin, hostname, "ERR_CERT_AUTHORITY_INVALID", fingerprint);
    };
    const asked = [refusalOf("https://printer.example/", "A"), refusalOf("https://printer.example/", "B"), refusalOf("https://printer.example/", "C"),
      refusalOf("https://printer.example:8443/", "A"), refusalOf("https://a.printer.example/", "A")];
    const readAll = (): string => asked.map(t => book.accepts(t)).join(",");

    const before = readAll();
    book.accept(refusalOf("https://printer.example/", "A"));
    const first = readAll();
    book.accept(refusalOf("https://printer.example/", "B"));
    const second = readAll();
    const cleared = [book.clear("https://other.example"), book.accepts(refusalOf("https://printer.example/", "A")), book.clear("https://printer.example")].join(",");

    Assert.areEqual("false,false,false,false,false", before);
    Assert.areEqual("true,false,false,false,false", first);
    Assert.areEqual("true,true,false,false,false", second);
    Assert.areEqual("false,true,true", cleared);
    Assert.areEqual(before, readAll());
    Assert.isTrue(book.clear(null));
    Assert.isFalse(new WebViewCertificateBook().clear(null));
    Assert.areEqual("true,false", [book.wasOpened("https://printer.example"), book.wasOpened("https://printer.example:8443")].join(","));
  }

  @TestMethod
  @TestData("a view's own page", "https://printer.example/", "mainFrame", "view", "https://other.example/", false, false)
  @TestData("its page's picture", "https://printer.example/a.svg", "image", "view", "https://printer.example/panel", false, true)
  @TestData("its page's socket", "wss://printer.example/live", "webSocket", "view", "https://printer.example/panel", false, true)
  @TestData("its worker's request", "https://printer.example/data", "xhr", "worker", "https://printer.example", false, true)
  @TestData("another site's picture", "https://printer.example/a.svg", "image", "view", "https://other.example/", true, true)
  @TestData("another site's frame", "https://printer.example/", "subFrame", "view", "https://other.example/", true, true)
  @TestData("another site's socket", "wss://printer.example/live", "webSocket", "view", "https://other.example/", true, true)
  @TestData("the site's other port", "https://printer.example/a.svg", "image", "view", "https://printer.example:8443/", true, true)
  @TestData("a page with no address", "https://printer.example/a.svg", "image", "view", "", true, true)
  @TestData("another site's worker", "https://printer.example/data", "xhr", "worker", "https://other.example", true, true)
  @TestData("a request of nobody", "https://printer.example/favicon.ico", "other", "nobody", "", true, true)
  @TestData("a page nobody shows", "https://printer.example/", "mainFrame", "nobody", "", true, true)
  @TestData("a pop-up's page", "https://printer.example/", "mainFrame", "pop-up", "https://printer.example/", true, true)
  @TestData("a pop-up's picture", "https://printer.example/a.svg", "image", "pop-up", "https://printer.example/", true, true)
  @TestData("a site the person never opened", "https://router.example/a.svg", "image", "view", "https://other.example/", false, false)
  public keepsAnOpenedSiteToItsOwnPagesAlsoAfterAClearing(_name: string, url: string, resourceType: string, asker: string, page: string, isRefused: boolean, isRefusedAfterClear: boolean): void {
    const book = new WebViewCertificateBook();
    book.accept(new WebViewCertificateRefusal("https://printer.example", "printer.example", "ERR_CERT_AUTHORITY_INVALID", "A"));
    const frame = new FakeWebViewFrame(3, String.empty, new FakeWebViewFrame(2, String.empty, new FakeWebViewFrame(1, String.empty, null, page), "about:blank"), "about:blank");
    const request = { id: 1, url, resourceType, ...asker === "worker" ? { initiatorOrigin: page } : asker === "nobody" ? {} : { frame } };
    const readAnswer = (): boolean => book.refuses(request, asker === "view", asker === "pop-up");

    const before = readAnswer();
    book.clear(null);

    Assert.areEqual(`${isRefused},${isRefusedAfterClear}`, `${before},${readAnswer()}`);
  }

  @TestMethod
  @TestData("https://printer.example", false)
  @TestData("https://other.example", true)
  public takesTheAskingOriginWhenTheViewsFrameIsGone(initiatorOrigin: string, isRefused: boolean): void {
    const book = new WebViewCertificateBook();
    book.accept(new WebViewCertificateRefusal("https://printer.example", "printer.example", "ERR_CERT_AUTHORITY_INVALID", "A"));

    Assert.areEqual(isRefused, book.refuses({ id: 1, url: "https://printer.example/a.svg", resourceType: "image", frame: null, initiatorOrigin }, true, false));
  }
}
