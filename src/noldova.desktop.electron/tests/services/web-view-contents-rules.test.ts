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
      contents.prevent("certificate-error", "https://example.com/", "net::ERR_CERT_INVALID", { fingerprint: "A" }, (isTrusted: boolean) => answers.push(`certificate ${String(isTrusted)}`)),
      contents.prevent("select-client-certificate", "https://example.com/", [], () => answers.push("client certificate")),
      contents.prevent("login", { url: "https://example.com/" }, {}, () => answers.push("login"))
    ];

    Assert.areEqual("disable_non_proxied_udp", contents.rtcPolicy);
    Assert.areEqual("true,false,true,true", prevented.join(","));
    Assert.areEqual("client certificate,login", answers.join(","));
    Assert.areEqual(4, refused.length);
  }

  @TestMethod
  public leavesTheRefusalOfASocketsCertificateToElectronAndTellsOfIt(): void {
    const contents = new FakeWebViewContents(31);
    const refused: string[] = [];
    const answers: boolean[] = [];

    WebViewContentsRules.listen(contents, t => refused.push(t));
    const isPrevented = contents.prevent("certificate-error", "wss://example.com/", "net::ERR_CERT_COMMON_NAME_INVALID", {}, (isTrusted: boolean) => answers.push(isTrusted));

    Assert.isFalse(isPrevented);
    Assert.areEqual(0, answers.length);
    Assert.areEqual(1, refused.length);
  }

  @TestMethod
  public async answersForACertificateOnlyWhenItMayBeTakenAndLeavesTheOthersToElectron(): Promise<void> {
    const contents = new FakeWebViewContents(31);
    const refused: string[] = [];
    const answers: boolean[] = [];
    const later = Promise.withResolvers<boolean>();
    WebViewContentsRules.listen(contents, t => refused.push(t), (refusal, isMainFrame) => isMainFrame ? later.promise : refusal.site === "https://own.example");
    const ask = (address: string, isMainFrame: boolean): boolean =>
      contents.prevent("certificate-error", address, "net::ERR_CERT_AUTHORITY_INVALID", { fingerprint: "A" }, (isTrusted: boolean) => answers.push(isTrusted), isMainFrame);

    const isOther = ask("https://other.example/a.png", false);
    const answersToOther = answers.length;
    const isOwn = ask("https://own.example/a.png", false);
    const answersToOwn = answers.length;
    const isPage = ask("https://own.example/", true);
    later.resolve(false);
    await later.promise;

    Assert.areEqual("false,0,true,1,true", [isOther, answersToOther, isOwn, answersToOwn, isPage].join(","));
    Assert.areEqual("true,false", answers.join(","));
    Assert.areEqual(2, refused.length);
  }

  @TestMethod
  public leavesASignInToWhoeverTakesItsQuestionAndRefusesTheOthers(): void {
    const contents = new FakeWebViewContents(31);
    const refused: string[] = [];
    const answers: string[] = [];
    WebViewContentsRules.listen(contents, t => refused.push(t), undefined, (request, answer) => {
      if (request.host === "router.example")
        answer("ada", "right");
      return request.host === "router.example";
    });
    const ask = (url: string): boolean => contents.prevent("login", { url }, { realm: "Router" }, (name?: string, password?: string) => answers.push(`${name ?? "nobody"} ${password ?? "nothing"}`));

    Assert.areEqual("true,true,true", [ask("http://router.example/"), ask("http://other.example/"), ask("ws://router.example/")].join(","));
    Assert.areEqual("ada right,nobody nothing,nobody nothing", answers.join(","));
    Assert.areEqual("authentication,authentication", refused.join(","));
  }

  @TestMethod
  public attachesTheDebuggerOnce(): void {
    const contents = new FakeWebViewContents(31);

    WebViewContentsRules.attach(contents);
    WebViewContentsRules.attach(contents);

    Assert.areEqual(1, contents.debugger.versions.length);
  }
}
