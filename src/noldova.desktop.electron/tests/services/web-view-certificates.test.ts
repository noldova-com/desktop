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
import { WebViewCertificates } from "../../src/services/web-view-certificates.js";
import { FakeWebViewSession } from "../fixtures/fake-web-view-session.fixture.js";

@TestClass
export class WebViewCertificatesTests {
  @TestMethod
  @TestData("https://printer.example/panel", true)
  @TestData("https://other.example/", false)
  @TestData("", false)
  public marksOnlyThePagesOfASiteThePersonOpened(address: string, isUntrusted: boolean): void {
    const book = new WebViewCertificateBook();
    book.accept(new WebViewCertificateRefusal("https://printer.example", "printer.example", "ERR_CERT_AUTHORITY_INVALID", "A"));

    Assert.areEqual(isUntrusted, new WebViewCertificates(book, new FakeWebViewSession()).isUntrusted(address));
  }

  @TestMethod
  @TestData(true, "isStrict")
  @TestData(false, "id")
  public async countsASiteAsStrictWhenTheEngineCannotTell(isUntold: boolean, field: string): Promise<void> {
    const session = new FakeWebViewSession();
    if (isUntold)
      Reflect.set(session, "refusesUntrustedAsync", undefined);
    const certificates = new WebViewCertificates(new WebViewCertificateBook(), session);

    const isTrusted = await certificates.judgePageAsync(new WebViewCertificateRefusal("https://printer.example", "printer.example", "ERR_CERT_AUTHORITY_INVALID", "A"));

    Assert.isFalse(isTrusted);
    Assert.areEqual(`certificate,${field}`, Object.keys(certificates.describeFailure("https://printer.example/", true)).join(","));
  }
}
