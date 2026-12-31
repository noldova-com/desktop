/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewCertificateRefusal } from "../../src/models/web-view-certificate-refusal.js";
import { WebViewCertificateBook } from "../../src/services/web-view-certificate-book.js";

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
    book.clear();

    Assert.areEqual("false,false,false,false,false", before);
    Assert.areEqual("true,false,false,false,false", first);
    Assert.areEqual("true,true,false,false,false", second);
    Assert.areEqual(before, readAll());
    Assert.areEqual("true,false", [book.wasOpened("https://printer.example"), book.wasOpened("https://printer.example:8443")].join(","));
  }
}
