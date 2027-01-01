/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewCertificateRefusal } from "../../src/models/web-view-certificate-refusal.js";

@TestClass
export class WebViewCertificateRefusalTests {
  @TestMethod
  @TestData("net::ERR_CERT_AUTHORITY_INVALID", "Untrusted", true)
  @TestData("ERR_CERT_AUTHORITY_INVALID", "Untrusted", true)
  @TestData("net::ERR_CERT_DATE_INVALID", "Expired", true)
  @TestData("net::ERR_CERT_COMMON_NAME_INVALID", "WrongName", true)
  @TestData("net::ERR_CERT_WEAK_SIGNATURE_ALGORITHM", "Other", true)
  @TestData("net::ERR_CERT_REVOKED", "Other", false)
  @TestData("net::ERR_SSL_PINNED_KEY_NOT_IN_CERT_CHAIN", "Other", false)
  @TestData("net::ERR_CERT_OF_A_LATER_ENGINE", "Other", false)
  public namesTheProblemAndWhetherThePersonMayOpenThePage(error: string, problem: string, mayOpen: boolean): void {
    const refusal = WebViewCertificateRefusal.read("https://Printer.example:8443/a?b#c", error, { fingerprint: "sha256/A" });

    Assert.areEqual(`https://printer.example:8443 printer.example sha256/A ${problem} ${mayOpen}`,
      [refusal?.site, refusal?.host, refusal?.fingerprint, refusal?.problem, refusal?.mayOpen].join(" "));
    Assert.isFalse(refusal?.asStrict().mayOpen ?? true);
  }

  @TestMethod
  @TestData("wss://printer.example/", { fingerprint: "A" })
  @TestData("http://printer.example/", { fingerprint: "A" })
  @TestData("not an address", { fingerprint: "A" })
  @TestData("https://printer.example/", {})
  @TestData("https://printer.example/", { fingerprint: "" })
  @TestData("https://printer.example/", { fingerprint: 7 })
  @TestData("https://printer.example/", null)
  public readsNoneForASocketOrACertificateThatCannotBeTold(address: string, certificate: unknown): void {
    Assert.isNull(WebViewCertificateRefusal.read(address, "net::ERR_CERT_AUTHORITY_INVALID", certificate));
  }
}
