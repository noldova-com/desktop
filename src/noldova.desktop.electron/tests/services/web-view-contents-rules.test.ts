/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewContentsRules } from "../../src/services/web-view-contents-rules.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewContentsRulesTests {
  @TestMethod
  public keepsWebRtcBehindTheProxyAndRefusesNestedViewsCertificatesAndSignInPrompts(): void {
    const contents = new FakeWebViewContents(31);
    const refused: string[] = [];
    const answers: string[] = [];

    WebViewContentsRules.listen(contents, t => refused.push(t));
    const prevented = [
      contents.prevent("will-attach-webview"),
      contents.prevent("certificate-error", "https://example.com/", "net::ERR_CERT_INVALID", {}, (isTrusted: boolean) => answers.push(`certificate ${String(isTrusted)}`)),
      contents.prevent("select-client-certificate", "https://example.com/", [], () => answers.push("client certificate")),
      contents.prevent("login", { url: "https://example.com/" }, {}, () => answers.push("login"))
    ];

    Assert.areEqual("disable_non_proxied_udp", contents.rtcPolicy);
    Assert.areEqual("true,true,true,true", prevented.join(","));
    Assert.areEqual("certificate false,client certificate,login", answers.join(","));
    Assert.areEqual(4, refused.length);
  }

  @TestMethod
  public refusesASocketsCertificateErrorAsAPages(): void {
    const contents = new FakeWebViewContents(31);
    const refused: string[] = [];
    const answers: boolean[] = [];

    WebViewContentsRules.listen(contents, t => refused.push(t));
    const isPrevented = contents.prevent("certificate-error", "wss://example.com/", "net::ERR_CERT_COMMON_NAME_INVALID", {}, (isTrusted: boolean) => answers.push(isTrusted));

    Assert.isTrue(isPrevented);
    Assert.areEqual("false", answers.join(","));
    Assert.areEqual(1, refused.length);
  }

  @TestMethod
  public attachesTheDebuggerOnce(): void {
    const contents = new FakeWebViewContents(31);

    WebViewContentsRules.attach(contents);
    WebViewContentsRules.attach(contents);

    Assert.areEqual(1, contents.debugger.versions.length);
  }
}
