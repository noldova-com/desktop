/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Resources } from "../../src/resources.js";
import { WebViewFavicon } from "../../src/services/web-view-favicon.js";
import { WebViewOriginCheck } from "../../src/services/web-view-origin-check.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebViewSession } from "../fixtures/fake-web-view-session.fixture.js";

class FaviconHarness {
  public static readonly PNG: string = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  public static readonly ICON: string = "https://example.com/favicon.ico";
  public readonly session: FakeWebViewSession;
  public readonly contents: FakeWebViewContents = new FakeWebViewContents(7);
  public readonly images: (string | null)[] = [];
  public readonly waits: (() => void)[] = [];
  public readonly favicon: WebViewFavicon;
  public allowed: readonly string[] = ["https://example.com", "https://private.example.com"];

  public constructor(session: FakeWebViewSession = new FakeWebViewSession(), check: WebViewOriginCheck = new WebViewOriginCheck()) {
    this.session = session;
    this.favicon = new WebViewFavicon(this.session, check, () => this.allowed, (_milliseconds, signal) => new Promise((resolve, reject) => {
      this.waits.push(resolve);
      signal.addEventListener("abort", () => reject(new Error("The wait was aborted.")), { once: true });
    }), t => this.images.push(t));
    this.contents.show("https://example.com/");
    this.session.onBeforeRequest((request, callback) => callback({ cancel: !this.favicon.allowsRequest(request.url) }));
    this.session.addresses.set("example.com", ["93.184.215.14"]);
    this.session.addresses.set("private.example.com", ["10.0.0.5"]);
    this.session.icons.set(FaviconHarness.ICON, new Uint8Array([1, 2, 3]));
    this.decodeTo(FaviconHarness.PNG);
  }

  public static png(length: number, width: number = 1, height: number = width, type: string = "IHDR"): string {
    const png = Buffer.alloc(length);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(png);
    png.write(type, 12, "latin1");
    png.writeUInt32BE(width, 16);
    png.writeUInt32BE(height, 20);
    return png.toString("base64");
  }

  public decodeTo(value: unknown): void {
    this.contents.onIsolated = () => Promise.resolve(value);
  }

  public updateAsync(...candidates: string[]): Promise<void> {
    return this.favicon.updateAsync(this.contents, candidates);
  }

  public async expectNoRequestAsync(...candidates: string[]): Promise<void> {
    for (const candidate of candidates) {
      await this.updateAsync(candidate);
      Assert.areEqual(0, this.session.pinnedIconReads.length);
      Assert.areEqual(0, this.session.iconReads.length);
    }
  }

  public describe(): string {
    return this.images.map(t => Object.isNull(t) ? "null" : t === `data:image/png;base64,${FaviconHarness.PNG}` ? "png" : `${t.length}`).join(",");
  }
}

@TestClass
export class WebViewFaviconTests {
  @TestMethod
  public async leavesTheGlobeWhenASecondIconHostResolvesToAPrivateOrMixedAddress(): Promise<void> {
    const harness = new FaviconHarness();
    const icon = "https://assets.example.net/site.png";
    harness.contents.show("https://example.com/");
    harness.session.icons.set(icon, new Uint8Array([1, 2, 3]));

    for (const addresses of [["10.0.0.5"], ["127.0.0.1"], ["93.184.215.15", "::1"]]) {
      harness.session.addresses.set("assets.example.net", addresses);
      await harness.expectNoRequestAsync(icon);
    }

    Assert.areEqual(0, harness.images.length);
  }

  @TestMethod
  public async readsAnIconOfAnotherSiteWhereverItsNameLeadsInAnAppWithoutAgentsOnceTheAppsPortsAreKnown(): Promise<void> {
    let ports: ReadonlySet<number> | null = null;
    const known = Promise.withResolvers<void>();
    const harness = new FaviconHarness(new FakeWebViewSession(), new WebViewOriginCheck([], () => ports, true, true, () => known.promise));
    const icons = ["https://private.example.com:4600/site.png", "https://private.example.com/site.png"];
    harness.session.addresses.set("private.example.com", ["192.168.1.21"]);
    for (const icon of icons)
      harness.session.icons.set(icon, new Uint8Array([1, 2, 3]));

    const read = harness.updateAsync(...icons);
    await setImmediate();
    const early = harness.session.pinnedIconReads.length;
    ports = new Set([4600]);
    known.resolve();
    await read;

    Assert.areEqual(`0|${icons[1]} 192.168.1.21|png`, [early, harness.session.pinnedIconReads.join(","), harness.describe()].join("|"));
  }

  @TestMethod
  @TestData("before the read starts", "proxy", 0)
  @TestData("while it is read", "read", 1)
  public async dropsAnIconWhoseAddressBecomesOneOfTheAppsOwnMeanwhile(_name: string, step: string, reads: number): Promise<void> {
    const ports = new Set<number>();
    const harness = new FaviconHarness(new FakeWebViewSession(), new WebViewOriginCheck([], () => ports, true, true));
    const icon = "https://assets.example.net:4700/site.png";
    const hold = Promise.withResolvers<void>();
    harness.session.addresses.set("assets.example.net", ["93.184.215.15"]);
    harness.session.icons.set(icon, new Uint8Array([1, 2, 3]));
    if (step === "proxy")
      harness.session.proxies.set("assets.example.net", hold.promise.then(() => "DIRECT"));
    else
      harness.session.iconHolds.push(hold.promise);

    const read = harness.updateAsync(icon);
    await setImmediate();
    ports.add(4700);
    hold.resolve();
    await read;

    Assert.areEqual(`${reads}|`, `${harness.session.pinnedIconReads.length}|${harness.describe()}`);
  }

  @TestMethod
  public async neverBorrowsALocalExceptionFromAnotherOriginOrSendsUrlCredentials(): Promise<void> {
    const harness = new FaviconHarness();
    harness.contents.show("http://192.168.1.20/page");
    harness.allowed = ["http://192.168.1.20", "http://192.168.1.21", "http://192.168.1.20:8080", "http://localhost"];
    harness.session.addresses.set("localhost", ["127.0.0.1"]);

    await harness.expectNoRequestAsync("http://192.168.1.21/icon", "http://192.168.1.20:8080/icon", "http://localhost/icon", "https://user@example.com/icon");
  }

  @TestMethod
  public async asksForAnIconWithoutTheNameAndPasswordInItsAddress(): Promise<void> {
    const harness = new FaviconHarness(new FakeWebViewSession(), new WebViewOriginCheck([], () => new Set(), true, true, undefined, true));
    const [own, other] = ["https://example.com/own.png", "https://assets.example.net/other.png"];
    harness.session.addresses.set("assets.example.net", ["93.184.215.15"]);

    await harness.updateAsync(...[own, other].map(t => t.replace("//", "//person:word@")));

    Assert.areEqual(`${own} allowed`, harness.session.iconReads.join(","));
    Assert.areEqual(`${other} 93.184.215.15`, harness.session.pinnedIconReads.join(","));
  }

  @TestMethod
  public async fetchesAnIconInTheViewsProfileUnderItsChecksAndDecodesItInThePagesIsolatedWorld(): Promise<void> {
    const harness = new FaviconHarness();

    await harness.updateAsync(FaviconHarness.ICON);

    Assert.areEqual("png", harness.describe());
    Assert.areEqual(`${FaviconHarness.ICON} allowed`, harness.session.iconReads.join(","));
    Assert.isTrue(harness.contents.isolated[0]?.startsWith("1997 (async () => {") ?? false);
    Assert.isTrue(harness.contents.isolated[0]?.includes("atob(\"AQID\")") ?? false);
    Assert.isFalse(harness.favicon.allowsRequest(FaviconHarness.ICON));
  }

  @TestMethod
  public async reportsAnIconOnlyWhenItChangesAndReadsOneAtAPrivateAddressTheViewAllowsByThatAddress(): Promise<void> {
    const harness = new FaviconHarness();
    harness.allowed = [...harness.allowed, "http://192.168.1.20"];
    harness.session.icons.set("http://192.168.1.20/other.png", new Uint8Array([4, 5, 6]));

    await harness.updateAsync(FaviconHarness.ICON);
    await harness.updateAsync(FaviconHarness.ICON);
    harness.decodeTo(FaviconHarness.png(24));
    harness.contents.show("http://192.168.1.20/page");
    await harness.updateAsync("http://192.168.1.20/other.png");

    Assert.areEqual(`png,${"data:image/png;base64,".length + 32}`, harness.describe());
    Assert.areEqual(`${FaviconHarness.ICON} allowed,${FaviconHarness.ICON} allowed,http://192.168.1.20/other.png allowed`, harness.session.iconReads.join(","));
  }

  @TestMethod
  public async letsAnIconsRequestThroughUntilTheLastOfItsReadsEnds(): Promise<void> {
    const harness = new FaviconHarness();
    const [first, second] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    harness.session.ignoresIconAborts = true;
    harness.session.iconHolds.push(first.promise, second.promise);
    const earlier = harness.updateAsync(FaviconHarness.ICON);
    await Condition.waitAsync(() => harness.session.iconReads.length === 1);
    const later = harness.updateAsync(FaviconHarness.ICON);
    await Condition.waitAsync(() => harness.session.iconReads.length === 2);

    first.resolve();
    await earlier;
    const afterFirst = harness.favicon.allowsRequest(FaviconHarness.ICON);
    second.resolve();
    await later;

    Assert.areEqual("true,false", [afterFirst, harness.favicon.allowsRequest(FaviconHarness.ICON)].join(","));
    Assert.areEqual("png", harness.describe());
  }

  @TestMethod
  public async dropsTheLocalIconExceptionOnNavigationEvenWhenTheReadHasNotReturned(): Promise<void> {
    const harness = new FaviconHarness();
    const origin = "http://127.0.0.1:8080";
    const icon = `${origin}/icon.png`;
    harness.allowed = [origin];
    harness.contents.show(origin);
    const held = Promise.withResolvers<void>();
    harness.session.ignoresIconAborts = true;
    harness.session.iconHolds.push(held.promise);
    const reading = harness.updateAsync(icon);
    await Condition.waitAsync(() => harness.session.iconReads.length === 1);

    harness.favicon.noteNavigation();
    Assert.isFalse(harness.favicon.allowsRequest(icon));
    held.resolve();
    await reading;
  }

  @TestMethod
  public async neverStartsAnIconReadAfterThePageChangedDuringLookup(): Promise<void> {
    const harness = new FaviconHarness();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    const reading = harness.updateAsync(FaviconHarness.ICON);
    harness.favicon.noteNavigation();
    await reading;
    lookup.resolve(["93.184.215.14"]);
    await lookup.promise;

    Assert.areEqual(0, harness.session.iconReads.length);
  }

  @TestMethod
  public async skipsAStalledLookupByTheCandidateDeadlineAndNeverSendsItsLateAnswer(): Promise<void> {
    const harness = new FaviconHarness();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("slow.example.com", lookup.promise);
    const reading = harness.updateAsync("https://slow.example.com/icon.png", FaviconHarness.ICON);

    harness.waits[0]?.();
    await reading;
    lookup.resolve(["93.184.215.14"]);
    await lookup.promise;

    Assert.areEqual(FaviconHarness.ICON, harness.session.iconDispatches.join());
    Assert.areEqual("png", harness.describe());
  }

  @TestMethod
  public async neverDispatchesALateDirectRouteAfterTheViewCloses(): Promise<void> {
    const harness = new FaviconHarness();
    const route = Promise.withResolvers<string>();
    harness.session.proxies.set("93.184.215.15", route.promise);
    const reading = harness.updateAsync("https://93.184.215.15/icon.png");
    await Condition.waitAsync(() => harness.session.proxyRequests.length === 1);
    harness.favicon.close();
    await reading;
    route.resolve("DIRECT");
    await route.promise;

    Assert.areEqual(0, harness.session.pinnedIconReads.length);
    Assert.areEqual(0, harness.session.iconDispatches.length);
  }

  @TestMethod
  public async skipsAnotherOriginWhenTheSessionCannotPinTheConnection(): Promise<void> {
    const harness = new FaviconHarness(new FakeWebViewSession(false));
    harness.session.addresses.set("assets.example.com", ["93.184.215.15"]);

    await harness.updateAsync("https://assets.example.com/image", FaviconHarness.ICON);

    Assert.areEqual(0, harness.session.proxyRequests.length);
    Assert.areEqual(FaviconHarness.ICON, harness.session.iconDispatches.join());
    Assert.areEqual("png", harness.describe());
  }

  @TestMethod
  public async skipsAnIconWhenTheProxyCannotBeDeterminedOrTheNameHasNoAddresses(): Promise<void> {
    const harness = new FaviconHarness();
    harness.session.addresses.set("assets.example.com", ["93.184.215.15"]);
    harness.session.addresses.set("empty.example.com", []);
    harness.session.proxies.set("assets.example.com", new Error("Proxy unavailable"));

    await harness.updateAsync("https://assets.example.com/image", "https://empty.example.com/image", FaviconHarness.ICON);

    Assert.areEqual(FaviconHarness.ICON, harness.session.iconDispatches.join());
    Assert.areEqual("png", harness.describe());
  }

  @TestMethod
  @TestData("printer.local")
  @TestData("nas")
  @TestData("nas.lan")
  public async looksUpNoIconsNameOfTheLocalNetwork(name: string): Promise<void> {
    const harness = new FaviconHarness();
    harness.contents.show("https://example.com/");
    harness.session.addresses.set(name, ["93.184.215.15"]);

    await harness.expectNoRequestAsync(`https://${name}/site.png`);

    Assert.isFalse(harness.session.lookedUp.includes(name));
  }

  @TestMethod
  public async refusesUnsafeSchemesPrivateAddressesAndNamesThatDontResolveAndReportsNull(): Promise<void> {
    const harness = new FaviconHarness();
    harness.allowed = [...harness.allowed, "https://unknown.example.com"];
    await harness.updateAsync(FaviconHarness.ICON);

    await harness.updateAsync("https://example.net/favicon.ico", "http://127.0.0.1:9000/favicon.ico", "https://private.example.com/favicon.ico", "data:image/png;base64,AQID");
    await harness.updateAsync("https://unknown.example.com/favicon.ico");

    Assert.areEqual("png,null", harness.describe());
    Assert.areEqual(`${FaviconHarness.ICON} allowed`, harness.session.iconReads.join(","));
  }

  @TestMethod
  public async reportsNullForAnIconTooLargeOrThatFailsToLoadOrWhosePngIsOver16Kb(): Promise<void> {
    const harness = new FaviconHarness();
    harness.session.icons.set("https://example.com/broken.ico", new Error("net::ERR_CONNECTION_RESET"));
    harness.session.icons.set("https://example.com/large.ico", new Uint8Array(1_048_577));
    harness.session.icons.set("https://example.com/largest.ico", new Uint8Array(1_048_576));

    await harness.updateAsync(FaviconHarness.ICON);
    await harness.updateAsync("https://example.com/large.ico");
    await harness.updateAsync(FaviconHarness.ICON);
    harness.decodeTo(FaviconHarness.png(16_385));
    await harness.updateAsync("https://example.com/largest.ico");
    harness.decodeTo(FaviconHarness.png(16_384));
    await harness.updateAsync("https://example.com/largest.ico");
    await harness.updateAsync("https://example.com/broken.ico");

    Assert.areEqual(`png,null,png,null,${"data:image/png;base64,".length + 21_848},null`, harness.describe());
  }

  @TestMethod
  public async reportsNullForAnIconThatFailsToDecodeOrWhoseDecodingDoesntEnd(): Promise<void> {
    const harness = new FaviconHarness();
    const failures: (() => Promise<unknown>)[] = [
      () => Promise.resolve(null),
      () => Promise.reject(new Error("The page is gone.")),
      () => Promise.resolve("AQID"),
      () => Promise.resolve("not base64!"),
      () => Promise.resolve(42)
    ];

    for (const failure of failures) {
      harness.decodeTo(FaviconHarness.PNG);
      await harness.updateAsync(FaviconHarness.ICON);
      harness.contents.onIsolated = failure;
      await harness.updateAsync(FaviconHarness.ICON);
    }
    harness.decodeTo(FaviconHarness.PNG);
    await harness.updateAsync(FaviconHarness.ICON);
    harness.contents.onIsolated = () => new Promise(() => undefined);
    const started = harness.waits.length;
    const endless = harness.updateAsync(FaviconHarness.ICON);
    await Condition.waitAsync(() => harness.waits.length === started + 2);
    harness.waits[started + 1]?.();
    await endless;

    Assert.areEqual("png,null,png,null,png,null,png,null,png,null,png,null", harness.describe());
  }

  @TestMethod
  public async takesThePagesNextIconWhenOneCantBeReadAndLooksAtNoMoreThanFour(): Promise<void> {
    const harness = new FaviconHarness();
    harness.session.icons.set("https://example.com/icon.svg", new Uint8Array([7]));
    harness.contents.onIsolated = () => Promise.resolve(harness.contents.isolated.length === 1 ? null : FaviconHarness.PNG);

    await harness.updateAsync("https://example.com/icon.svg", FaviconHarness.ICON);
    harness.images.length = 0;
    await harness.updateAsync("https://example.net/1.ico", "https://example.net/2.ico", "https://example.net/3.ico", "https://example.net/4.ico", FaviconHarness.ICON);

    Assert.areEqual("null", harness.describe());
    Assert.areEqual(`https://example.com/icon.svg allowed,${FaviconHarness.ICON} allowed`, harness.session.iconReads.join(","));
  }

  @TestMethod
  public async remembersChromiumsDefaultIconAcrossAnErrorPageAndABlankPageUntilTheGuestCloses(): Promise<void> {
    const harness = new FaviconHarness();
    await harness.updateAsync(FaviconHarness.ICON);
    harness.favicon.noteFailedNavigation();
    for (const address of ["https://example.com/", "about:blank", "https://example.com/next"]) {
      harness.contents.show(address);
      harness.favicon.noteNavigation();
      harness.decodeTo([]);
      const pending = harness.favicon.noteStopAsync(harness.contents);
      harness.decodeTo(FaviconHarness.PNG);
      await pending;
    }
    harness.favicon.close();
    harness.favicon.noteNavigation();
    harness.decodeTo([]);
    await harness.favicon.noteStopAsync(harness.contents);

    Assert.areEqual("png,null,png,null,png,null", harness.describe());
    Assert.areEqual(3, harness.session.iconReads.length);
  }

  @TestMethod
  public async checksTheKnownDefaultIconAgainOnlyOnItsOwnOrigin(): Promise<void> {
    const harness = new FaviconHarness();
    await harness.updateAsync(FaviconHarness.ICON);
    harness.contents.show("https://example.com/next");
    harness.favicon.noteNavigation();
    harness.decodeTo([]);
    const pending = harness.favicon.noteStopAsync(harness.contents);
    harness.decodeTo(FaviconHarness.PNG);
    await pending;
    harness.contents.show("https://example.com:8080/");
    harness.favicon.noteNavigation();
    harness.decodeTo([]);
    await harness.favicon.noteStopAsync(harness.contents);
    harness.contents.show("about:blank");
    harness.favicon.noteNavigation();
    await harness.favicon.noteStopAsync(harness.contents);

    Assert.areEqual("png,png,null,null", harness.describe());
    Assert.areEqual(2, harness.session.iconReads.length);
  }

  @TestMethod
  public async reportsNoIconWhenTheDocumentNeverAnswersTheLinkLookup(): Promise<void> {
    const harness = new FaviconHarness();
    harness.favicon.noteNavigation();
    harness.contents.onIsolated = () => new Promise(() => undefined);
    const pending = harness.favicon.noteStopAsync(harness.contents);
    Assert.areEqual(1, harness.waits.length);
    harness.waits[0]?.();
    await pending;

    Assert.areEqual("null", harness.describe());
    Assert.areEqual(0, harness.session.iconReads.length);
  }

  @TestMethod
  public async reportsTheFirstIconOfEveryDocumentEvenWhenItMatchesOrIsAbsent(): Promise<void> {
    const harness = new FaviconHarness();
    harness.favicon.noteNavigation();
    harness.decodeTo([]);
    await harness.favicon.noteStopAsync(harness.contents);
    await harness.favicon.noteStopAsync(harness.contents);
    harness.decodeTo(FaviconHarness.PNG);
    await harness.updateAsync(FaviconHarness.ICON);
    harness.favicon.noteNavigation();
    await harness.updateAsync(FaviconHarness.ICON);
    await harness.updateAsync(FaviconHarness.ICON);

    Assert.areEqual("null,png,png", harness.describe());
  }

  @TestMethod
  public async skipsTheDocumentLookupWhenChromiumReportsAnIconBeforeLoadingStops(): Promise<void> {
    const harness = new FaviconHarness();
    harness.favicon.noteNavigation();
    const reading = harness.updateAsync(FaviconHarness.ICON);
    await harness.favicon.noteStopAsync(harness.contents);
    await reading;

    Assert.areEqual("png", harness.describe());
    Assert.areEqual(1, harness.session.iconReads.length);
    Assert.areEqual(1, harness.contents.isolated.length);
  }

  @TestMethod
  public async ignoresDocumentLinksAfterNavigationClosureOrANewerIconReport(): Promise<void> {
    const harness = new FaviconHarness();
    for (const change of [() => harness.favicon.noteNavigation(), () => harness.updateAsync(FaviconHarness.ICON), () => harness.favicon.close()]) {
      const links = Promise.withResolvers<unknown>();
      harness.contents.onIsolated = () => links.promise;
      harness.favicon.noteNavigation();
      const pending = harness.favicon.noteStopAsync(harness.contents);
      harness.decodeTo(FaviconHarness.PNG);
      await change();
      links.resolve([FaviconHarness.ICON]);
      await pending;
    }

    Assert.areEqual(1, harness.session.iconReads.length);
    Assert.areEqual("png", harness.describe());
  }

  @TestMethod
  public async ignoresMissingMalformedOrUnreadableIconLinksWithoutReadingAgain(): Promise<void> {
    const harness = new FaviconHarness();
    const replies = [[], [FaviconHarness.ICON, 1], Array(5).fill(FaviconHarness.ICON), new Error("Document gone")];
    for (const reply of replies) {
      harness.favicon.noteNavigation();
      harness.contents.onIsolated = () => reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
      await harness.favicon.noteStopAsync(harness.contents);
      await harness.favicon.noteStopAsync(harness.contents);
    }

    Assert.areEqual("null,null,null,null", harness.describe());
    Assert.areEqual(replies.length, harness.contents.isolated.length);
    Assert.areEqual(0, harness.session.iconReads.length);
  }

  @TestMethod
  public async reportsNullOnceForAPageThatNamesNoIconByTheTimeItStopsLoading(): Promise<void> {
    const harness = new FaviconHarness();
    await harness.updateAsync(FaviconHarness.ICON);

    harness.favicon.noteNavigation();
    await harness.favicon.noteStopAsync(harness.contents);
    await harness.favicon.noteStopAsync(harness.contents);
    harness.favicon.noteNavigation();
    await harness.updateAsync(FaviconHarness.ICON);
    await harness.favicon.noteStopAsync(harness.contents);

    Assert.areEqual("png,null,png", harness.describe());
  }

  @TestMethod
  public async keepsOnlyTheIconThePageNamedLastWhenItChangesItDuringARead(): Promise<void> {
    const harness = new FaviconHarness();
    const first = Promise.withResolvers<unknown>();
    harness.contents.onIsolated = () => first.promise;
    const earlier = harness.updateAsync(FaviconHarness.ICON);
    await Condition.waitAsync(() => harness.contents.isolated.length === 1);

    harness.decodeTo(FaviconHarness.png(24));
    await harness.updateAsync(FaviconHarness.ICON);
    first.resolve(FaviconHarness.PNG);
    await earlier;

    Assert.areEqual(`${"data:image/png;base64,".length + 32}`, harness.describe());
  }

  @TestMethod
  public async stopsTheReadUnderWayWhenThePageNavigatesNamesAnotherIconStopsLoadingUnnamedOrTheViewCloses(): Promise<void> {
    const harness = new FaviconHarness();
    const stops: (() => Promise<void> | void)[] = [
      () => harness.favicon.noteNavigation(),
      () => harness.updateAsync("https://example.com/other.ico"),
      async () => {
        harness.favicon.noteNavigation();
        await harness.favicon.noteStopAsync(harness.contents);
      },
      () => harness.favicon.close()
    ];

    for (const stop of stops) {
      harness.session.iconHolds.push(new Promise(() => undefined));
      const started = harness.session.iconSignals.length;
      const read = harness.updateAsync(FaviconHarness.ICON);
      await Condition.waitAsync(() => harness.session.iconSignals.length === started + 1);
      await stop();
      await read;
    }

    Assert.areEqual("true,true,true,true", [0, 1, 3, 4].map(t => harness.session.iconSignals[t]?.aborted).join(","));
    Assert.areEqual(1, harness.contents.isolated.length);
    Assert.areEqual("null,null", harness.describe());
  }

  @TestMethod
  public async dropsAnIconReadForAPageItHasLeftThoughTheReadEndsBeforeTheNextPageNamesItsIcon(): Promise<void> {
    const harness = new FaviconHarness();
    const held = Promise.withResolvers<void>();
    harness.session.ignoresIconAborts = true;
    harness.session.iconHolds.push(held.promise);
    const read = harness.updateAsync(FaviconHarness.ICON);
    await Condition.waitAsync(() => harness.session.iconReads.length === 1);

    harness.favicon.noteNavigation();
    held.resolve();
    await read;

    Assert.areEqual(0, harness.contents.isolated.length);
    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  public async stopsAnIconReadThatDoesntEndByItsDeadlineAndTakesThePagesNextIcon(): Promise<void> {
    const harness = new FaviconHarness();
    harness.session.icons.set("https://example.com/slow.ico", new Uint8Array([9]));
    harness.session.iconHolds.push(new Promise(() => undefined));
    const read = harness.updateAsync("https://example.com/slow.ico", FaviconHarness.ICON);
    await Condition.waitAsync(() => harness.waits.length === 1 && harness.session.iconReads.length === 1);

    harness.waits[0]?.();
    await read;

    Assert.areEqual("true,false", harness.session.iconSignals.map(t => t.aborted).join(","));
    Assert.areEqual("png", harness.describe());
  }

  @TestMethod
  public async refusesADecodedPngThatIsntAPngOfOneTo64PixelsASideBeforeReadingItsHeader(): Promise<void> {
    const harness = new FaviconHarness();
    const values = [FaviconHarness.png(24, 65), FaviconHarness.png(24, 64, 65), FaviconHarness.png(24, 0, 1), FaviconHarness.png(24, 1, 0),
      FaviconHarness.png(24, 1, 1, "IDAT"), FaviconHarness.png(24).slice(0, 28), Buffer.alloc(24).toString("base64"), "A".repeat(21_849)];
    const testing = mock.method(Resources.faviconBase64Pattern, "test");
    try {
      for (const value of values) {
        harness.decodeTo(FaviconHarness.png(24, 64));
        await harness.updateAsync(FaviconHarness.ICON);
        harness.decodeTo(value);
        await harness.updateAsync(FaviconHarness.ICON);
      }
    }
    finally {
      testing.mock.restore();
    }
    const tested = testing.mock.calls.map(t => t.arguments[0]);

    Assert.areEqual(Array(values.length).fill(`${"data:image/png;base64,".length + 32},null`).join(","), harness.describe());
    Assert.isFalse(tested.includes(values[values.length - 1] ?? String.empty));
    Assert.areEqual(values.length * 2 - 1, tested.length);
  }
}
