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
import { WebViewSignIns } from "../../src/services/web-view-sign-ins.js";

class SignInsHarness {
  public readonly told: string[] = [];
  public readonly signIns: WebViewSignIns = new WebViewSignIns((kind, details) => this.told.push(`${kind} ${JSON.stringify(details)}`));

  public get report(): string {
    return this.told.splice(0).join("|");
  }

  public ask(name: string, part: "page" | "request" | "proxy" | "proxy's page", site: string = "http://router.example", realm: string = "Router", isRetry: boolean = false): boolean {
    const request = new WebViewSignInRequest(part.startsWith("proxy") ? "proxy.example:3128" : new URL(site).host, `${site}/`, realm, part.startsWith("proxy"), part.endsWith("page"), isRetry);
    return this.signIns.ask(request, "http://router.example/panel", true, (user, password) => this.told.push(`${name} ${user ?? "nobody"} ${password ?? "nothing"}`));
  }
}

@TestClass
export class WebViewSignInsTests {
  private static readonly OTHER: string = "https://other.example";

  @TestMethod
  public givesTheNameAndPasswordToThePageOnceAndNeverTellsThem(): void {
    const harness = new SignInsHarness();

    Assert.isTrue(harness.ask("page", "page"));
    Assert.areEqual("SignInRequested {\"id\":\"1\",\"host\":\"router.example\",\"isProxy\":false,\"isSecure\":false,\"isRetry\":false}", harness.report);
    Assert.areEqual("false,true,false,false", [harness.signIns.enter("9", "ada", "wrong"), harness.signIns.enter("1", "ada", "wrong"), harness.signIns.enter("1", "ada", "wrong"), harness.signIns.cancel("1")].join(","));
    Assert.areEqual("page ada wrong", harness.report);
    Assert.isTrue(harness.ask("page", "page", undefined, undefined, true));
    Assert.areEqual("SignInRequested {\"id\":\"2\",\"host\":\"router.example\",\"isProxy\":false,\"isSecure\":false,\"isRetry\":true}", harness.report);
  }

  @TestMethod
  @TestData("request", "http://router.example", "router.example", false)
  @TestData("proxy", "https://other.example", "proxy.example:3128", true)
  public asksForAPartOfThePage(part: "request" | "proxy", site: string, host: string, isProxy: boolean): void {
    const harness = new SignInsHarness();

    Assert.isTrue(harness.ask("part", part, site));

    Assert.areEqual(`SignInRequested {"id":"1","host":"${host}","isProxy":${String(isProxy)},"isSecure":false,"isRetry":false}`, harness.report);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public saysThatAnAddressIsSecureOnlyWhenItsCertificateIsTrusted(isTrusted: boolean): void {
    const harness = new SignInsHarness();

    Assert.isTrue(harness.signIns.ask(new WebViewSignInRequest("other.example", "https://other.example/", "Router", false, true, false), "http://router.example/", isTrusted, () => undefined));

    Assert.areEqual(`SignInRequested {"id":"1","host":"other.example","isProxy":false,"isSecure":${String(isTrusted)},"isRetry":false}`, harness.report);
  }

  @TestMethod
  public refusesAnotherSitesFramesAndOtherRequests(): void {
    const harness = new SignInsHarness();

    Assert.isFalse(harness.ask("part", "request", WebViewSignInsTests.OTHER));
    Assert.areEqual(String.empty, harness.report);
  }

  @TestMethod
  public answersEveryPartOfOnePlaceAtOnceAndRefusesAnotherPlaceMeanwhile(): void {
    const harness = new SignInsHarness();

    const asked = [harness.ask("first", "request"), harness.ask("second", "request"), harness.ask("proxy", "proxy"), harness.ask("camera", "request", undefined, "Camera")];
    harness.report;
    harness.signIns.enter("1", "ada", "right");

    Assert.areEqual("true,true,false,false", asked.join(","));
    Assert.areEqual("first ada right|second ada right", harness.report);
    Assert.isTrue(harness.ask("camera", "request", undefined, "Camera"));
  }

  @TestMethod
  public keepsAPartOutOfThePagesOwnQuestion(): void {
    const harness = new SignInsHarness();
    harness.ask("page", "page");

    Assert.isFalse(harness.ask("part", "request"));
    harness.report;
    harness.signIns.enter("1", "ada", "right");

    Assert.areEqual("page ada right", harness.report);
  }

  @TestMethod
  @TestData("request")
  @TestData("proxy")
  public takesACancelForEveryQuestionOfThatSiteOrProxyUntilANewDocument(part: "request" | "proxy"): void {
    const harness = new SignInsHarness();
    harness.ask("part", part);
    harness.report;

    Assert.isTrue(harness.signIns.cancel("1"));
    Assert.areEqual("part nobody nothing", harness.report);
    Assert.areEqual("false,false", [harness.ask("part", part), harness.ask("part", part, undefined, "Another text")].join(","));
    harness.signIns.noteStart();
    Assert.isFalse(harness.ask("part", part, undefined, undefined, true));
    Assert.isTrue(harness.ask("other", part === "proxy" ? "request" : "proxy"));
    Assert.isTrue(harness.ask("page", "page"));
    harness.signIns.noteDocument();
    harness.signIns.end();
    Assert.isTrue(harness.ask("part", part));
  }

  @TestMethod
  @TestData("page")
  @TestData("proxy's page")
  public takesACancelOfThePagesQuestionForThatLoadAndThePageItShows(asker: "page" | "proxy's page"): void {
    const harness = new SignInsHarness();
    const part = asker === "page" ? "request" : "proxy";
    harness.ask("page", asker);
    harness.signIns.cancel("1");
    harness.report;

    const beforeDocument = [harness.ask("page", asker), harness.ask("page", asker, undefined, "Another text"), harness.ask("page", asker, undefined, undefined, true), harness.ask("part", part)];
    harness.signIns.noteDocument();
    const inDocument = [harness.ask("part", part), harness.ask("part", part, undefined, "Another text")];

    Assert.areEqual("false,false,false,false|false,false", [beforeDocument, inDocument].map(t => t.join(",")).join("|"));
    Assert.areEqual(String.empty, harness.report);
    harness.signIns.noteStart();
    Assert.isTrue(harness.ask("page", asker));
    harness.signIns.enter("2", "ada", "right");
    harness.signIns.noteDocument();
    Assert.isTrue(harness.ask("part", part));
  }

  @TestMethod
  @TestData("page")
  @TestData("proxy's page")
  public keepsACancelForThePagesPartsWhileALaterLoadNeverShows(asker: "page" | "proxy's page"): void {
    const harness = new SignInsHarness();
    const part = asker === "page" ? "request" : "proxy";
    harness.ask("page", asker);
    harness.signIns.cancel("1");

    harness.signIns.noteStart();
    harness.signIns.noteStop();
    Assert.isFalse(harness.ask("part", part));
    Assert.isTrue(harness.ask("page", asker));
    harness.signIns.noteStop();
    Assert.isFalse(harness.ask("part", part));
    harness.signIns.noteStart();
    harness.signIns.noteDocument();

    Assert.isTrue(harness.ask("part", part));
  }

  @TestMethod
  @TestData("a page's own question", true)
  @TestData("the end", true)
  @TestData("a new load", true)
  @TestData("its page's load coming to rest", false)
  public endsAPartsQuestionWith(way: string, isEnded: boolean): void {
    const harness = new SignInsHarness();
    harness.ask("part", "request");
    harness.report;

    if (way === "a page's own question")
      harness.ask("page", "page");
    if (way === "the end")
      harness.signIns.end();
    if (way === "a new load")
      harness.signIns.noteStart();
    if (way === "its page's load coming to rest")
      harness.signIns.noteStop();

    Assert.areEqual(isEnded, harness.report.startsWith("part nobody nothing|SignInSettled {\"id\":\"1\"}"));
    Assert.areEqual(!isEnded, harness.signIns.enter("1", "ada", "right"));
  }

  @TestMethod
  public endsThePagesQuestionOnceItsLoadStopped(): void {
    const harness = new SignInsHarness();
    harness.signIns.noteStop();
    harness.ask("page", "page");
    harness.report;

    harness.signIns.noteStop();
    harness.signIns.end();

    Assert.areEqual("page nobody nothing|SignInSettled {\"id\":\"1\"}", harness.report);
  }
}
