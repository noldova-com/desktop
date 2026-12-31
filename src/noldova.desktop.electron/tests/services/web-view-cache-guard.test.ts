/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { ProfileNotClearedException } from "../../src/exceptions/profile-not-cleared.exception.js";
import type { IWebViewHeadersAnswer } from "../../src/interfaces/i-web-view-headers-answer.js";
import type { IWebViewRedirect } from "../../src/interfaces/i-web-view-redirect.js";
import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewCacheGuard } from "../../src/services/web-view-cache-guard.js";
import { WebViewCacheSign } from "../../src/services/web-view-cache-sign.js";
import { WebViewOriginCheck } from "../../src/services/web-view-origin-check.js";
import { FakeWebViewSession } from "../fixtures/fake-web-view-session.fixture.js";

@TestClass
export class WebViewCacheGuardTests {
  private static readonly URL: string = "https://example.com/a.js";
  private static readonly PUBLIC: string = "203.0.113.7";
  private static readonly REFUSED: string = "net::ERR_CONNECTION_REFUSED";
  private static readonly ABORTED: string = "net::ERR_ABORTED";

  private readonly session: FakeWebViewSession = new FakeWebViewSession();
  private readonly logs: string[] = [];
  private readonly guard: WebViewCacheGuard = new WebViewCacheGuard(this.session, new WebViewOriginCheck(), t => this.logs.push(t), null);

  @TestMethod
  @TestData("SplitCacheByNetworkIsolationKey", "HttpCacheNoVarySearch", true)
  @TestData("", "", true)
  @TestData("", "SplitCacheByNetworkIsolationKeyMore", true)
  @TestData("", "Own,SplitCacheByNetworkIsolationKey", false)
  @TestData("", "Own, *SplitCacheByNetworkIsolationKey<Trial", false)
  @TestData("HttpCacheNoVarySearch:a/b", "", false)
  public keepsACacheOnlyWhileTheAppsOwnSwitchesLeaveItSplitBySiteAndExact(enabled: string, disabled: string, isKept: boolean): void {
    Assert.areEqual(isKept, WebViewCacheGuard.isKept(enabled, disabled));
  }

  @TestMethod
  public async leavesARequestToASiteOnTheInternetAsItIs(): Promise<void> {
    const answer: IWebViewHeadersAnswer = { cancel: false };

    Assert.isTrue(await this.guard.sendAsync(WebViewCacheGuardTests.request(1), answer) === answer);
  }

  @TestMethod
  public async letsARequestGoPastTheCacheWhileAnotherOneAsksForItsAddressUntilThatOneEnded(): Promise<void> {
    const first = await this.marksAsync(1);
    const during = [await this.marksAsync(2, `${WebViewCacheGuardTests.URL}#part`), await this.marksAsync(3, "https://example.com/b.js")];
    await this.passAsync(1);
    const answered = await this.marksAsync(4);
    for (const id of [1, 2, 4])
      await this.guard.endAsync(id, null);

    Assert.areEqual("false|true,false|true|false", [first, during.join(","), answered, await this.marksAsync(5)].join("|"));
  }

  @TestMethod
  public async countsTheOrderOfTheRequestsAndNotOfTheirLookups(): Promise<void> {
    const lookup = Promise.withResolvers<readonly string[]>();
    this.session.lookups.set("example.com", lookup.promise);
    const both = Promise.all([this.marksAsync(1), this.marksAsync(2)]);
    lookup.resolve([WebViewCacheGuardTests.PUBLIC]);

    Assert.areEqual("false,true", (await both).join(","));
  }

  @TestMethod
  public async doesNotCountARequestsOwnEarlierTry(): Promise<void> {
    await this.marksAsync(1);

    Assert.isFalse(await this.marksAsync(1));
  }

  @TestMethod
  @TestData("127.0.0.1", "DIRECT", true)
  @TestData("192.168.1.20", "DIRECT", true)
  @TestData("203.0.113.7", "PROXY proxy.example:3128", true)
  @TestData("203.0.113.7", "DIRECT", false)
  public async letsALocalAddressAndAProxiedOneGoPastTheCache(address: string, route: string, isMarked: boolean): Promise<void> {
    this.session.addresses.set("example.com", [address]);
    this.session.proxies.set("example.com", route);

    Assert.areEqual(isMarked, await this.marksAsync(1));
  }

  @TestMethod
  public async letsARequestWhoseRouteIsNotKnownGoPastTheCacheButNotOneWhoseNameIsNotFound(): Promise<void> {
    this.session.proxies.set("example.com", new Error("The route isn't known."));
    this.session.lookups.set("gone.example", Promise.reject(new Error("net::ERR_NAME_NOT_RESOLVED")));

    Assert.areEqual("true,false", [await this.marksAsync(1), await this.marksAsync(2, "https://gone.example/")].join(","));
  }

  @TestMethod
  public async letsARequestWhoseNameIsNotFoundOrHasNoAddressGoPastTheCacheInAnAppWithoutAgents(): Promise<void> {
    const guard = this.guardWithoutAgents();
    this.session.lookups.set("gone.example", Promise.reject(new Error("net::ERR_NAME_NOT_RESOLVED")));
    this.session.addresses.set("empty.example", []);
    const marks: boolean[] = [];

    for (const [id, host] of ["example.com", "gone.example", "empty.example"].entries())
      marks.push(WebViewCacheGuardTests.isMarked(await guard.sendAsync(WebViewCacheGuardTests.request(id, `https://${host}/`), { cancel: false })));

    Assert.areEqual("false,true,true", marks.join(","));
  }

  @TestMethod
  @TestData("a new answer without an address", {}, true)
  @TestData("a new answer with an empty address", { ip: "" }, true)
  @TestData("a new answer that isn't a stored one", { ip: "", fromCache: false }, true)
  @TestData("a stored answer without an address", { fromCache: true }, false)
  @TestData("a new answer from the site", { ip: "203.0.113.7", fromCache: false }, false)
  public async clearsInAnAppWithoutAgentsTheOriginOfAnAnswerThatStartsWithoutShowingItCameFromTheInternet(_name: string, answer: { readonly ip?: string; readonly fromCache?: boolean },
    isCleared: boolean): Promise<void> {
    const guard = this.guardWithoutAgents();
    await guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });

    guard.noteStarted({ ...WebViewCacheGuardTests.request(1), ...answer });

    Assert.areEqual(isCleared ? "https://example.com" : "", this.session.clearedAnswers.join(","));
  }

  @TestMethod
  @TestData("a new redirect without an address", {}, {}, "https://example.com")
  @TestData("a new redirect with an empty address", {}, { ip: "", fromCache: false }, "https://example.com")
  @TestData("a stored redirect", {}, { fromCache: true }, "")
  @TestData("a new redirect from the site", {}, { ip: "203.0.113.7", fromCache: false }, "")
  @TestData("a new redirect of a request that went past the cache", { Range: "bytes=0-1" }, {}, "")
  public async clearsInAnAppWithoutAgentsTheOriginThatRedirectsWithoutShowingItIsOnTheInternet(_name: string, requestHeaders: Readonly<Record<string, string>>,
    answer: { readonly ip?: string; readonly fromCache?: boolean }, cleared: string): Promise<void> {
    const guard = this.guardWithoutAgents();
    await guard.sendAsync({ ...WebViewCacheGuardTests.request(1), requestHeaders }, { cancel: false });

    guard.noteRedirect({ ...WebViewCacheGuardTests.redirect(1), ...answer });

    Assert.areEqual(cleared, this.session.clearedAnswers.join(","));
  }

  @TestMethod
  @TestData("203.0.113.7", "")
  @TestData("192.168.1.20", "https://example.com")
  public async clearsTheOriginOfAnAnswerFromTheLocalNetworkInAnAppWithoutAgents(ip: string, cleared: string): Promise<void> {
    const guard = this.guardWithoutAgents();
    await guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });

    await guard.judgeAsync({ ...WebViewCacheGuardTests.request(1), ip }, true);

    Assert.areEqual(cleared, this.session.clearedAnswers.join(","));
  }

  @TestMethod
  public async keepsAStoredAnswerThatNamesItsPlaceOnlyOnceItStarts(): Promise<void> {
    const guard = this.guardWithoutAgents();
    await guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });

    await guard.judgeAsync({ ...WebViewCacheGuardTests.request(1), fromCache: false }, true);
    guard.noteStarted({ ...WebViewCacheGuardTests.request(1), fromCache: true });

    Assert.areEqual("", this.session.clearedAnswers.join(","));
  }

  @TestMethod
  public async keepsTheOtherAnswersWhenOneWithoutAnAddressWentPastTheCacheOrIsNoSites(): Promise<void> {
    const guard = this.guardWithoutAgents();
    await guard.sendAsync({ ...WebViewCacheGuardTests.request(1), requestHeaders: { Range: "bytes=0-1" } }, { cancel: false });

    guard.noteStarted(WebViewCacheGuardTests.request(1));
    guard.noteStarted(WebViewCacheGuardTests.request(2, "data:,"));
    this.guard.noteStarted(WebViewCacheGuardTests.request(3));

    Assert.areEqual("", this.session.clearedAnswers.join(","));
  }

  @TestMethod
  public async judgesAnAddressOfNumbersWithoutALookup(): Promise<void> {
    const marks = [await this.marksAsync(1, "http://127.0.0.1:4000/"), await this.marksAsync(2, "http://[::1]:4000/"), await this.marksAsync(3, "http://203.0.113.7/")];

    Assert.areEqual("true,true,false|0", `${marks.join(",")}|${this.session.lookedUp.length}`);
  }

  @TestMethod
  @TestData("Range", null, true)
  @TestData("Cookie", "Accept", true)
  @TestData("Cookie", "cookie", false)
  @TestData("Cookie", null, false)
  @TestData("Accept", "Accept", false)
  public async letsAPartOfAFileAndARequestThatLosesItsCookiesGoPastTheCache(asked: string, kept: string | null, isMarked: boolean): Promise<void> {
    const request: IWebViewRequest = { ...WebViewCacheGuardTests.request(1), requestHeaders: { [asked]: "a" } };

    const answer = await this.guard.sendAsync(request, { cancel: false, ...Object.isNull(kept) ? {} : { requestHeaders: { [kept]: "a" } } });

    Assert.areEqual(isMarked, WebViewCacheGuardTests.isMarked(answer));
  }

  @TestMethod
  public async asksTheSiteAnewInPlaceOfThePagesOwnWordAndMarksARequestThatGoesPastTheCacheAsAnyOther(): Promise<void> {
    const request: IWebViewRequest = { ...WebViewCacheGuardTests.request(1), requestHeaders: { "Accept": "a", "Cache-Control": "max-age=0" } };
    const anew = await this.guard.sendAsync(request, { cancel: false }, true);
    const judged = await this.guard.sendAsync(WebViewCacheGuardTests.request(2, "https://example.com/b.js"), { cancel: false, requestHeaders: { Accept: "b" } }, true);
    const past = await this.guard.sendAsync(WebViewCacheGuardTests.request(3), { cancel: false }, true);

    Assert.areEqual(JSON.stringify({ cancel: false, requestHeaders: { "Accept": "a", "Cache-Control": "no-cache" } }), JSON.stringify(anew));
    Assert.areEqual(JSON.stringify({ cancel: false, requestHeaders: { "Accept": "b", "Cache-Control": "no-cache" } }), JSON.stringify(judged));
    Assert.areEqual("if-unmodified-since", Object.keys(past.requestHeaders ?? {}).join(","));
  }

  @TestMethod
  public async marksWithADateAheadBesideTheOtherHeadersAndKeepsThePagesOwnDate(): Promise<void> {
    await this.marksAsync(1);
    const headers = (await this.guard.sendAsync({ ...WebViewCacheGuardTests.request(2), requestHeaders: { Accept: "a" } }, { cancel: false })).requestHeaders ?? {};
    const own = (await this.guard.sendAsync({ ...WebViewCacheGuardTests.request(3), requestHeaders: { "If-Unmodified-Since": "own" } }, { cancel: false })).requestHeaders ?? {};

    Assert.areEqual("Accept,if-unmodified-since", Object.keys(headers).join(","));
    Assert.isTrue(Date.parse(headers["if-unmodified-since"] ?? String.empty) > Date.now());
    Assert.areEqual(JSON.stringify({ "If-Unmodified-Since": "own" }), JSON.stringify(own));
  }

  @TestMethod
  public async leavesACancelledRequestAndOneThatIsNoWebAddressAlone(): Promise<void> {
    const cancelled = await this.guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: true });
    const socket = await this.marksAsync(2, "wss://example.com/live");
    const broken = await this.marksAsync(3, "no address");
    await this.guard.judgeAsync(WebViewCacheGuardTests.request(2, "wss://example.com/live"), false);
    for (const id of [1, 2, 3])
      await this.guard.endAsync(id, WebViewCacheGuardTests.ABORTED);

    Assert.areEqual("true,false,false|", `${[cancelled.cancel, socket, broken].join(",")}|${this.session.clearedAnswers.join(",")}`);
  }

  @TestMethod
  public async clearsTheOriginBeforeARefusalIsAnsweredAlsoForARequestItDoesNotKnow(): Promise<void> {
    await this.marksAsync(1);
    await this.guard.judgeAsync(WebViewCacheGuardTests.request(1), false);
    await this.guard.judgeAsync(WebViewCacheGuardTests.request(9, "https://other.example/b.js"), false);

    Assert.areEqual("https://example.com,https://other.example", this.session.clearedAnswers.join(","));
  }

  @TestMethod
  @TestData("203.0.113.7", "DIRECT", false)
  @TestData("", "PROXY proxy.example:3128", false)
  @TestData("127.0.0.1", "DIRECT", true)
  @TestData("203.0.113.7", "PROXY proxy.example:3128", true)
  public async clearsTheOriginOfAnAllowedAnswerThatCameFromElsewhereAfterAll(ip: string, route: string, isCleared: boolean): Promise<void> {
    await this.marksAsync(1);
    this.session.proxies.set("example.com", route);

    await this.guard.judgeAsync({ ...WebViewCacheGuardTests.request(1), ip }, true);

    Assert.areEqual(isCleared ? 1 : 0, this.session.clearedAnswers.length);
  }

  @TestMethod
  public async clearsNothingForAnAllowedLocalAnswerThatWentPastTheCache(): Promise<void> {
    this.session.addresses.set("example.com", ["127.0.0.1"]);
    await this.marksAsync(1);

    await this.guard.judgeAsync({ ...WebViewCacheGuardTests.request(1), ip: "127.0.0.1" }, true);

    Assert.areEqual(0, this.session.clearedAnswers.length);
  }

  @TestMethod
  @TestData("net::ERR_ABORTED", true)
  @TestData("net::ERR_NETWORK_CHANGED", true)
  @TestData("net::ERR_NAME_NOT_RESOLVED", false)
  @TestData("net::ERR_INTERNET_DISCONNECTED", false)
  @TestData("net::ERR_CONNECTION_REFUSED", false)
  @TestData("net::ERR_ADDRESS_UNREACHABLE", false)
  @TestData("net::ERR_CONNECTION_TIMED_OUT", false)
  @TestData("net::ERR_CACHE_MISS", false)
  public async clearsTheOriginOfARequestThatEndsWithoutAnAnswerUnlessItReachedNoSite(error: string, isCleared: boolean): Promise<void> {
    await this.marksAsync(1);

    await this.guard.endAsync(1, error);

    Assert.areEqual(isCleared ? 1 : 0, this.session.clearedAnswers.length);
  }

  @TestMethod
  public async clearsTheOriginOfARequestThatEndsWhileItsAnswerIsJudgedWhateverTheError(): Promise<void> {
    await this.marksAsync(1);
    const route = Promise.withResolvers<string>();
    this.session.proxies.set("example.com", route.promise);
    const judged = this.guard.judgeAsync({ ...WebViewCacheGuardTests.request(1), ip: WebViewCacheGuardTests.PUBLIC }, true);

    await this.guard.endAsync(1, WebViewCacheGuardTests.REFUSED);
    route.resolve("DIRECT");
    await judged;

    Assert.areEqual("https://example.com", this.session.clearedAnswers.join(","));
  }

  @TestMethod
  public async clearsNothingForARequestThatEndsBeforeItWasSent(): Promise<void> {
    const lookup = Promise.withResolvers<readonly string[]>();
    this.session.lookups.set("example.com", lookup.promise);
    const sent = this.marksAsync(1);

    await this.guard.endAsync(1, WebViewCacheGuardTests.ABORTED);
    lookup.resolve([WebViewCacheGuardTests.PUBLIC]);
    await sent;

    Assert.areEqual(0, this.session.clearedAnswers.length);
  }

  @TestMethod
  @TestData("net::ERR_ABORTED")
  @TestData("net::ERR_ADDRESS_UNREACHABLE")
  public async letsAnAddressWhoseDownloadWasCutOffGoPastTheCacheUntilItsOriginIsCleared(error: string): Promise<void> {
    await this.marksAsync(1);
    await this.passAsync(1);
    await this.guard.endAsync(1, error);
    const marks = [this.session.clearedAnswers.length === 0, await this.marksAsync(2), await this.marksAsync(3, "https://example.com/b.js")];
    await this.guard.endAsync(2, null);

    await this.guard.judgeAsync(WebViewCacheGuardTests.request(3, "https://example.com/b.js"), false);

    Assert.areEqual("true,true,false|false", `${marks.join(",")}|${await this.marksAsync(4)}`);
  }

  @TestMethod
  public async keepsAnAddressCutOffWhenAnotherOriginIsClearedOrItsOwnRequestWentPastTheCache(): Promise<void> {
    await this.marksAsync(1);
    await this.marksAsync(2, "https://other.example/b.js");
    await this.passAsync(1);
    await this.guard.endAsync(1, WebViewCacheGuardTests.ABORTED);
    await this.guard.judgeAsync(WebViewCacheGuardTests.request(2, "https://other.example/b.js"), false);
    const isMarked = await this.marksAsync(3);
    await this.passAsync(3);
    await this.guard.endAsync(3, WebViewCacheGuardTests.ABORTED);

    Assert.areEqual("true,true", [isMarked, await this.marksAsync(4)].join(","));
  }

  @TestMethod
  @TestData("https://example.com/a.js", true, "127.0.0.1", true)
  @TestData("https://example.com/a.js", true, "192.168.1.20", true)
  @TestData("http://192.168.1.20/a.js", true, "192.168.1.20", true)
  @TestData("", true, "192.168.1.20", true)
  @TestData("https://example.com/a.js", true, "203.0.113.7", false)
  @TestData("https://example.com/a.js", true, "", false)
  @TestData("https://example.com/a.js", true, undefined, false)
  @TestData("https://example.com/a.js", false, "192.168.1.20", false)
  public refusesAStoredAnswerThatCameFromElsewhereAndClearsTheWholeCache(url: string, fromCache: boolean, ip: string | undefined, isRefused: boolean): void {
    const refuses = this.guard.refusesStored({ ...WebViewCacheGuardTests.request(1, url), fromCache, ...Object.isUndefined(ip) ? {} : { ip } });

    Assert.areEqual([isRefused, isRefused ? "every site" : String.empty, isRefused ? 1 : 0].join("|"),
      [refuses, this.session.clearedAnswers.join(","), this.logs.length].join("|"));
  }

  @TestMethod
  public async forgetsARedirectOnceItLedOn(): Promise<void> {
    await this.marksAsync(1);
    await this.passAsync(1);
    this.guard.noteRedirect(WebViewCacheGuardTests.redirect(1));
    await this.guard.endAsync(1, WebViewCacheGuardTests.ABORTED);

    Assert.isFalse(await this.marksAsync(2));
  }

  @TestMethod
  public async letsEveryRequestGoPastTheCacheOnceAnOriginCanNotBeCleared(): Promise<void> {
    this.session.clearFailure = new ProfileNotClearedException();
    await this.guard.judgeAsync(WebViewCacheGuardTests.request(1), false);

    Assert.isTrue(await this.marksAsync(2, "https://other.example/"));
    Assert.areEqual("The stored answers of https://example.com could not be cleared, so the profile's requests go past the cache from now on.", this.logs.join(","));
  }

  @TestMethod
  public async saysThatTheWholeCacheCanNotBeCleared(): Promise<void> {
    this.session.clearFailure = new ProfileNotClearedException();
    await this.guard.clearAsync(null);

    Assert.areEqual("The stored answers of every site could not be cleared, so the profile's requests go past the cache from now on.", this.logs.join(","));
  }

  @TestMethod
  public async letsEveryRequestGoPastTheCacheWhileAnOriginIsBeingCleared(): Promise<void> {
    const hold = Promise.withResolvers<void>();
    this.session.clearHold = hold.promise;
    await this.marksAsync(1);
    const ended = this.guard.endAsync(1, WebViewCacheGuardTests.ABORTED);
    const during = await this.marksAsync(2);
    await this.guard.endAsync(2, null);
    hold.resolve();
    await ended;

    Assert.areEqual("true,false", [during, await this.marksAsync(3)].join(","));
  }

  @TestMethod
  @TestData(null)
  @TestData("https://example.com")
  public async endsOnlyOnceWhatThePersonClearedIsGone(origin: string | null): Promise<void> {
    const hold = Promise.withResolvers<void>();
    this.session.clearHold = hold.promise;
    let isStopped = false;
    const cleared = Object.isNull(origin) ? this.guard.clearDataAsync() : this.guard.clearSiteAsync(origin);
    const stopped = this.guard.stopAsync().then(() => {
      isStopped = true;
    });
    await stat(tmpdir());
    const before = isStopped;
    hold.resolve();
    await Promise.all([cleared, stopped]);

    Assert.areEqual("false,true", [before, isStopped].join(","));
  }

  @TestMethod
  public async passesOnAFailureThatIsNoAnswerOfTheEngine(): Promise<void> {
    this.session.clearFailure = new RangeError("Broken.");

    await Assert.throwsAsync(() => this.guard.judgeAsync(WebViewCacheGuardTests.request(1), false), RangeError);
  }

  @TestMethod
  public async clearsEveryStoredAnswerBeforeTheFirstRequestUnlessTheLastRunEndedCleanly(): Promise<void> {
    await WebViewCacheGuardTests.runAsync(async folder => {
      const clears: string[] = [];
      for (const ends of [true, false, true]) {
        const session = new FakeWebViewSession();
        const guard = this.guardOf(session, folder);
        await guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });
        clears.push(session.clearedAnswers.join(","));
        await guard.endAsync(1, null);
        if (ends)
          await guard.stopAsync();
      }

      Assert.areEqual("every site||every site", clears.join("|"));
      Assert.areEqual(String.empty, this.logs.join("|"));
    });
  }

  @TestMethod
  public async letsEveryRequestGoPastTheCacheWhenItsSignCanNotBeKept(): Promise<void> {
    await WebViewCacheGuardTests.runAsync(async folder => {
      const file = join(folder, "file");
      await writeFile(file, String.empty);
      const guard = this.guardOf(this.session, file);

      const answer = await guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });
      await guard.endAsync(1, null);
      await guard.stopAsync();

      Assert.isTrue(WebViewCacheGuardTests.isMarked(answer));
      Assert.areEqual(1, this.logs.length);
      Assert.isTrue(this.logs.join().startsWith("Whether a profile's cache ended cleanly could not be kept: "));
    });
  }

  @TestMethod
  public async logsASignThatCanNotBeWrittenAtTheEnd(): Promise<void> {
    await WebViewCacheGuardTests.runAsync(async folder => {
      const profile = join(folder, "profile");
      const guard = this.guardOf(this.session, profile);
      await guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });
      await guard.endAsync(1, null);
      await rm(profile, { recursive: true });

      await guard.stopAsync();

      Assert.areEqual(1, this.logs.length);
    });
  }

  @TestMethod
  public async endsOnlyOnceItsRequestsEndedAndTheCutOffOnesAreCleared(): Promise<void> {
    await this.marksAsync(1);
    await this.passAsync(1);
    let isStopped = false;
    const stopped = this.guard.stopAsync().then(() => {
      isStopped = true;
    });
    const late = await this.guard.sendAsync(WebViewCacheGuardTests.request(2), { cancel: false });
    const before = [isStopped, late.cancel, this.session.clearedAnswers.length].join(",");

    await this.guard.endAsync(1, WebViewCacheGuardTests.ABORTED);
    await stopped;

    Assert.areEqual("false,true,0|https://example.com", `${before}|${this.session.clearedAnswers.join(",")}`);
  }

  @TestMethod
  public async cancelsARequestThatStillWaitsForItsLookupWhenTheAppQuits(): Promise<void> {
    const lookup = Promise.withResolvers<readonly string[]>();
    this.session.lookups.set("example.com", lookup.promise);
    const sent = this.guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });
    const stopped = this.guard.stopAsync();

    lookup.resolve([WebViewCacheGuardTests.PUBLIC]);
    const answer = await sent;
    await this.guard.endAsync(1, WebViewCacheGuardTests.ABORTED);
    await stopped;

    Assert.areEqual("true,0", [answer.cancel, this.session.clearedAnswers.length].join(","));
  }

  @TestMethod
  public async givesNoSignOfACleanEndWhenAnAnswerCanNotBeCleared(): Promise<void> {
    await WebViewCacheGuardTests.runAsync(async folder => {
      const session = new FakeWebViewSession();
      const guard = this.guardOf(session, folder);
      await guard.sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });
      session.clearFailure = new ProfileNotClearedException();
      await guard.endAsync(1, WebViewCacheGuardTests.ABORTED);
      await guard.stopAsync();

      await this.guardOf(this.session, folder).sendAsync(WebViewCacheGuardTests.request(1), { cancel: false });

      Assert.areEqual("every site", this.session.clearedAnswers.join(","));
    });
  }

  @TestMethod
  @TestData(false, "1,")
  @TestData(true, "0,every site")
  public async forgetsTheCutOffAddressesOnceTheProfileOrItsFilesAreCleared(isFilesAlone: boolean, expected: string): Promise<void> {
    await this.marksAsync(1);
    await this.passAsync(1);
    await this.guard.endAsync(1, WebViewCacheGuardTests.ABORTED);

    await (isFilesAlone ? this.guard.clearFilesAsync() : this.guard.clearDataAsync());

    Assert.areEqual(`${expected},false`, [this.session.clears, this.session.clearedAnswers.join(","), await this.marksAsync(2)].join(","));
  }

  private guardWithoutAgents(): WebViewCacheGuard {
    this.session.addresses.set("example.com", ["203.0.113.7"]);
    return new WebViewCacheGuard(this.session, new WebViewOriginCheck([], [], true, true), t => this.logs.push(t), null);
  }

  private guardOf(session: FakeWebViewSession, folder: string): WebViewCacheGuard {
    return new WebViewCacheGuard(session, new WebViewOriginCheck(), t => this.logs.push(t), new WebViewCacheSign(folder));
  }

  private async marksAsync(id: number, url: string = WebViewCacheGuardTests.URL): Promise<boolean> {
    return WebViewCacheGuardTests.isMarked(await this.guard.sendAsync(WebViewCacheGuardTests.request(id, url), { cancel: false }));
  }

  private passAsync(id: number): Promise<void> {
    return this.guard.judgeAsync({ ...WebViewCacheGuardTests.request(id), ip: WebViewCacheGuardTests.PUBLIC }, true);
  }

  private static async runAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  private static request(id: number, url: string = WebViewCacheGuardTests.URL): IWebViewRequest {
    return { id, url, resourceType: "script" };
  }

  private static redirect(id: number): IWebViewRedirect {
    return { id, url: WebViewCacheGuardTests.URL, redirectURL: "https://other.example/b.js" };
  }

  private static isMarked(answer: IWebViewHeadersAnswer): boolean {
    return Object.keys(answer.requestHeaders ?? {}).some(t => t.toLowerCase() === "if-unmodified-since");
  }
}
