/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewSignInRequest } from "../../src/models/web-view-sign-in-request.js";

@TestClass
export class WebViewSignInRequestTests {
  private static readonly INFO: object = { isProxy: false, host: "router.example", port: 8080, scheme: "basic", realm: "Router" };
  private static readonly PROXY: object = { isProxy: true, host: "proxy.example", port: 3128, scheme: "basic", realm: "Office" };

  @TestMethod
  public readsWhoAsksAndNeverTheLoginInTheAddress(): void {
    const page = WebViewSignInRequest.read({ url: "http://person:secret@router.example:8080/panel", isMainFrame: true, isRequestForNavigation: true, firstAuthAttempt: true }, WebViewSignInRequestTests.INFO);
    const frame = WebViewSignInRequest.read({ url: "https://router.example/", isMainFrame: false, isRequestForNavigation: true, firstAuthAttempt: false }, WebViewSignInRequestTests.INFO);
    const picture = WebViewSignInRequest.read({ url: "https://router.example/a.png" }, WebViewSignInRequestTests.INFO);

    Assert.areEqual("router.example:8080 http://router.example:8080/panel http://router.example:8080", [page?.host, page?.address, page?.origin].join(" "));
    Assert.isFalse(JSON.stringify(page).includes("secret"));
    Assert.areEqual("true,false,false", [page?.isPage, page?.isProxy, page?.isRetry].join(","));
    Assert.areEqual("false,true", [frame?.isPage, frame?.isRetry].join(","));
    Assert.areEqual("false,false", [picture?.isPage, picture?.isRetry].join(","));
    Assert.areEqual("false,true,false", [page?.isSecure(true), frame?.isSecure(true), frame?.isSecure(false)].join(","));
  }

  @TestMethod
  @TestData("http://router.example/panel", true)
  @TestData("http://person:secret@router.example/panel#part", true)
  @TestData("http://router.example/other", false)
  @TestData("https://router.example/panel", false)
  @TestData("", false)
  public knowsTheLoadItAsksFor(address: string, isFor: boolean): void {
    const request = WebViewSignInRequest.read({ url: "http://router.example/panel" }, WebViewSignInRequestTests.INFO);

    Assert.areEqual(isFor, request?.isFor(address));
  }

  @TestMethod
  public namesTheProxyInsteadOfTheSite(): void {
    const first = WebViewSignInRequest.read({ url: "http://site.example/", isMainFrame: true }, WebViewSignInRequestTests.PROXY);
    const second = WebViewSignInRequest.read({ url: "http://other.example/" }, WebViewSignInRequestTests.PROXY);
    const site = WebViewSignInRequest.read({ url: "http://proxy.example:3128/" }, { ...WebViewSignInRequestTests.PROXY, isProxy: false });

    Assert.areEqual("proxy.example:3128", first?.host);
    Assert.areEqual(true, first?.isProxy);
    Assert.areEqual(false, WebViewSignInRequest.read({ url: "https://site.example/" }, WebViewSignInRequestTests.PROXY)?.isSecure(true));
    Assert.areEqual(true, !Object.isNullOrUndefined(second) && first?.isSamePlace(second));
    Assert.areEqual(false, !Object.isNullOrUndefined(site) && first?.isSamePlace(site));
  }

  @TestMethod
  @TestData("http://router.example/other", "Router", "basic", true)
  @TestData("https://router.example/", "Router", "basic", false)
  @TestData("http://other.example/", "Router", "basic", false)
  @TestData("http://router.example/", "Camera", "basic", false)
  @TestData("http://router.example/", "Router", "digest", false)
  public takesTheSameSiteAndPartForOnePlace(url: string, realm: string, scheme: string, isSame: boolean): void {
    const first = WebViewSignInRequest.read({ url: "http://router.example/" }, WebViewSignInRequestTests.INFO);
    const second = WebViewSignInRequest.read({ url }, { ...WebViewSignInRequestTests.INFO, realm, scheme });

    Assert.areEqual(isSame, !Object.isNullOrUndefined(second) && first?.isSamePlace(second));
  }

  @TestMethod
  @TestData("ws://router.example/")
  @TestData("ftp://router.example/")
  @TestData("not an address")
  public readsNothingFrom(url: string): void {
    Assert.isNull(WebViewSignInRequest.read({ url }, WebViewSignInRequestTests.INFO));
  }

  @TestMethod
  public readsNothingWithoutWhatTheEngineTellsOfThePlace(): void {
    Assert.isNull(WebViewSignInRequest.read({ url: "http://router.example/" }, null));
  }
}
