/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebAddressKind, WebViewOriginCheck } from "@noldova/desktop.electron";

@TestClass
export class WebViewOriginCheckTests {
  private static readonly ALLOWED: readonly string[] = ["https://example.com", "https://*.example.org", "http://localhost:4200", "http://192.168.1.2:8080", "https://local.test"];

  @TestMethod
  @TestData("http://192.168.1.1/a?b=1", "http://192.168.1.1")
  @TestData("https://127.0.0.1:8443/", "https://127.0.0.1:8443")
  @TestData("http://localhost:3000/", "http://localhost:3000")
  @TestData("ws://app.localhost:3000/live", "http://app.localhost:3000")
  @TestData("http://[::1]:3000/", "http://[::1]:3000")
  @TestData("http://169.254.169.254/", null)
  @TestData("http://0.0.0.0/", null)
  @TestData("http://router.local/", "http://router.local")
  @TestData("ws://nas:8080/live", "http://nas:8080")
  @TestData("https://example.com/", null)
  @TestData("file:///etc/hosts", null)
  @TestData("not an address", null)
  public findsTheOriginOfALocalAddressOnly(url: string, origin: string | null): void {
    Assert.areEqual(origin, new WebViewOriginCheck().findLocalOrigin(url));
  }

  @TestMethod
  @TestData("http://169.254.169.254/", "http://169.254.169.254")
  @TestData("http://0.0.0.0/", "http://0.0.0.0")
  @TestData("http://192.168.1.1/", "http://192.168.1.1")
  @TestData("https://example.com/", null)
  public findsTheOriginOfEveryLocalAddressInAnAppWithoutAgents(url: string, origin: string | null): void {
    Assert.areEqual(origin, new WebViewOriginCheck([], [], true, true).findLocalOrigin(url));
  }

  @TestMethod
  public publicNavigationRelaxesOnlyTheOriginMatchOfPagesAndFrames(): void {
    const check = new WebViewOriginCheck(["https://local.test"], [4200]);

    Assert.isTrue(check.allowsNavigation("https://example.com/", [], false, true));
    Assert.isTrue(check.allowsNavigation("https://example.com/", [], true, true));
    Assert.isFalse(check.allowsNavigation("https://example.com/", [], true));
    Assert.isFalse(check.allowsNavigation("https://local.test/", [], true, true));
    Assert.isFalse(check.allowsNavigation("http://192.168.1.2/", [], true, true));
    Assert.isFalse(check.allowsNavigation("data:text/html,page", [], true, true));
    Assert.isFalse(check.allowsNavigation("https://local.test/", [], false, true));
    Assert.isTrue(check.allowsNavigation("https://local.test/", ["https://local.test"], false, true));
    Assert.isFalse(check.allowsNavigation("http://localhost:4200/", ["http://localhost:4200"], false, true));
    Assert.isFalse(check.allowsNavigation("http://192.168.1.2/", [], false, true));
    Assert.isFalse(check.allowsNavigation("https://user@example.com/", [], false, true));
    Assert.isFalse(check.allowsNavigation("file:///page", [], false, true));
    Assert.isFalse(check.allowsNavigation(`https://example.com/${"a".repeat(32768)}`, [], false, true));
  }

  @TestMethod
  public refusesEverySiteWhileSitesAreClosed(): void {
    const closed = new WebViewOriginCheck([], [], false);
    const read = (check: WebViewOriginCheck): string => ["https://example.com/", "http://192.168.1.2:8080/", "wss://example.com/socket"]
      .map(t => check.allowsRequest(t, WebViewOriginCheckTests.ALLOWED, true)).join(",");

    Assert.areEqual("false,false,false", read(closed));
    Assert.areEqual("true,true,true", read(new WebViewOriginCheck()));
    Assert.isFalse(closed.allowsNavigation("https://example.com/", [], false, true));
    Assert.isTrue(closed.allowsNavigation("about:blank", [], false, true));
  }

  @TestMethod
  public publicSocketsRelaxOnlyTheOriginMatch(): void {
    const check = new WebViewOriginCheck(["https://local.test"], [4200]);

    Assert.isTrue(check.allowsRequest("wss://example.com/socket", [], true));
    Assert.isFalse(check.allowsRequest("wss://example.com/socket", []));
    Assert.isFalse(check.allowsRequest("ws://example.com/", [], true));
    Assert.isTrue(check.allowsRequest("ws://example.com/", ["http://example.com"], true));
    Assert.isFalse(check.allowsRequest("ws://example.com/", ["https://example.com"], true));
    Assert.isFalse(check.allowsRequest("wss://local.test/socket", [], true));
    Assert.isTrue(check.allowsRequest("wss://local.test/socket", ["https://local.test"], true));
    Assert.isFalse(check.allowsRequest("ws://localhost:4200/", ["http://localhost:4200"], true));
    Assert.isFalse(check.allowsRequest("ws://localhost:3000/", [], true));
    Assert.isFalse(check.allowsRequest("ws://192.168.1.2/", [], true));
    Assert.isFalse(check.allowsRequest("wss://user@example.com/", [], true));
  }

  @TestMethod
  @TestData("93.184.216.34", WebAddressKind.Public)
  @TestData("127.0.0.1", WebAddressKind.Loopback)
  @TestData("127.9.9.9", WebAddressKind.Loopback)
  @TestData("::1", WebAddressKind.Loopback)
  @TestData("[::1]", WebAddressKind.Loopback)
  @TestData("10.1.2.3", WebAddressKind.Private)
  @TestData("172.16.0.1", WebAddressKind.Private)
  @TestData("172.32.0.1", WebAddressKind.Public)
  @TestData("192.168.0.1", WebAddressKind.Private)
  @TestData("100.64.0.1", WebAddressKind.Private)
  @TestData("100.128.0.1", WebAddressKind.Public)
  @TestData("fc00::1", WebAddressKind.Private)
  @TestData("fd12:3456::1", WebAddressKind.Private)
  @TestData("169.254.169.254", WebAddressKind.LinkLocal)
  @TestData("fe80::1%eth0", WebAddressKind.LinkLocal)
  @TestData("0.0.0.0", WebAddressKind.Unspecified)
  @TestData("0.1.2.3", WebAddressKind.Unspecified)
  @TestData("::", WebAddressKind.Unspecified)
  @TestData("::ffff:7f00:1", WebAddressKind.Loopback)
  @TestData("::ffff:169.254.169.254", WebAddressKind.LinkLocal)
  @TestData("::ffff:a9fe:a9fe", WebAddressKind.LinkLocal)
  @TestData("::c0a8:101", WebAddressKind.Private)
  @TestData("64:ff9b::a00:1", WebAddressKind.Private)
  @TestData("2606:4700::1111", WebAddressKind.Public)
  public classifiesEveryAddressForm(address: string, kind: WebAddressKind): void {
    Assert.areEqual(kind, WebViewOriginCheck.classify(address));
  }

  @TestMethod
  public refusesToClassifyAName(): void {
    Assert.throws(() => WebViewOriginCheck.classify("example.com"), ArgumentException);
  }

  @TestMethod
  @TestData("https://example.com", true)
  @TestData("http://localhost:4200", true)
  @TestData("https://*.example.com", true)
  @TestData("https://*.example.com:8443", true)
  @TestData("https://example.com/", false)
  @TestData("https://Example.com", false)
  @TestData("https://example.com:443", false)
  @TestData("ws://example.com", false)
  @TestData("file:///etc", false)
  @TestData("https://*.127.0.0.1", false)
  @TestData("https://user@example.com", false)
  @TestData("example.com", false)
  public readsOnlyAnOriginOrAWildcardOriginAsAnEntry(text: string, isEntry: boolean): void {
    Assert.areEqual(isEntry, WebViewOriginCheck.isEntry(text));
  }

  @TestMethod
  @TestData("https://example.com", true)
  @TestData("http://localhost:4200", true)
  @TestData("https://[::1]:8443", true)
  @TestData("https://127.0.0.1", true)
  @TestData("https://[abc]", false)
  @TestData("https://127.1", false)
  @TestData("https://0x7f.0.0.1", false)
  @TestData("https://[0:0::1]", false)
  @TestData("https://example.com:443", false)
  @TestData("ws://example.com", false)
  @TestData("example.com", false)
  public readsOnlyAnOriginAsItsUrlWritesItAsASitesOrigin(text: string, isSiteOrigin: boolean): void {
    Assert.areEqual(isSiteOrigin, WebViewOriginCheck.isSiteOrigin(text));
  }

  @TestMethod
  @TestData("https://example.com/a.png", true)
  @TestData("https://cdn.example.net/a.js", true)
  @TestData("data:image/png;base64,AA==", true)
  @TestData("blob:https://example.com/1", true)
  @TestData("http://localhost:4200/api", true)
  @TestData("http://localhost:4201/api", false)
  @TestData("http://127.0.0.1:4200/", false)
  @TestData("http://app.localhost:4200/", false)
  @TestData("http://localhost.:4200/", false)
  @TestData("http://[::ffff:127.0.0.1]/", false)
  @TestData("http://192.168.1.2:8080/a", true)
  @TestData("http://192.168.1.1/a.png", false)
  @TestData("http://169.254.169.254/latest", false)
  @TestData("http://nas/a.png", false)
  @TestData("https://router.lan/a.png", false)
  @TestData("wss://printer.local/live", false)
  @TestData("http://[fe80::1]/", false)
  @TestData("http://0.0.0.0:4200/", false)
  @TestData("http://[::]:4200/", false)
  @TestData("https://user:secret@example.com/", false)
  @TestData("file:///etc/hosts", false)
  @TestData("devtools://devtools/bundled/inspector.html", false)
  @TestData("chrome://settings", false)
  @TestData("noldova-desktop://open", false)
  @TestData("wss://example.com/socket", true)
  @TestData("wss://a.example.org/socket", true)
  @TestData("wss://cdn.example.net/socket", false)
  @TestData("ws://localhost:4200/hmr", true)
  @TestData("ws://localhost:4300/hmr", false)
  @TestData("not a url", false)
  public runsTheAddressChecksOnEveryRequest(url: string, isAllowed: boolean): void {
    Assert.areEqual(isAllowed, new WebViewOriginCheck().allowsRequest(url, WebViewOriginCheckTests.ALLOWED));
  }

  @TestMethod
  public refusesAnOverlongAddressAndTheAppsOwnEndpointsEvenWhenAllowed(): void {
    const check = new WebViewOriginCheck([], [4600]);
    const allowed = ["http://127.0.0.1:4600", "http://localhost:4600", "https://example.com"];

    Assert.isFalse(check.allowsRequest("http://127.0.0.1:4600/", allowed));
    Assert.isFalse(check.allowsRequest("ws://localhost:4600/", allowed));
    Assert.isFalse(check.allowsNavigation("http://127.0.0.1:4600/", allowed, false));
    Assert.isTrue(check.allowsRequest(`https://example.com/${"a".repeat(32768 - 20)}`, allowed));
    Assert.isFalse(check.allowsRequest(`https://example.com/${"a".repeat(32768 - 19)}`, allowed));
    Assert.areEqual("http://127.0.0.1:3000", check.findLocalOrigin(`http://127.0.0.1:3000/${"a".repeat(32768 - 22)}`));
    Assert.isNull(check.findLocalOrigin(`http://127.0.0.1:3000/${"a".repeat(32768 - 21)}`));
    Assert.isTrue(WebViewOriginCheck.isEntry(`https://${"ab.".repeat(10919)}com`));
    Assert.isFalse(WebViewOriginCheck.isEntry(`https://${"ab.".repeat(10919)}coms`));
    Assert.isTrue(WebViewOriginCheck.isSiteOrigin(`https://${"ab.".repeat(10919)}com`));
    Assert.isFalse(WebViewOriginCheck.isSiteOrigin(`https://${"ab.".repeat(10919)}coms`));
  }

  @TestMethod
  @TestData("https://example.com/page", false, true)
  @TestData("https://example.com:443/page", false, true)
  @TestData("http://example.com/page", false, false)
  @TestData("https://example.com:8443/page", false, false)
  @TestData("https://www.example.com/", false, false)
  @TestData("https://a.example.org/", false, true)
  @TestData("https://a.b.example.org/", false, true)
  @TestData("https://example.org/", false, false)
  @TestData("https://badexample.org/", false, false)
  @TestData("https://a.example.org./", false, false)
  @TestData("http://localhost:4200/", false, true)
  @TestData("about:blank", false, true)
  @TestData("about:srcdoc", false, false)
  @TestData("about:srcdoc", true, true)
  @TestData("data:text/html,<p>hi</p>", true, false)
  @TestData("blob:https://example.com/1", true, false)
  @TestData("javascript:alert(1)", false, false)
  @TestData("view-source:https://example.com/", false, false)
  @TestData("https://example.net/", true, false)
  public runsTheNavigationChecksOnEveryPageAndFrame(url: string, isFrame: boolean, isAllowed: boolean): void {
    Assert.areEqual(isAllowed, new WebViewOriginCheck().allowsNavigation(url, WebViewOriginCheckTests.ALLOWED, isFrame));
  }

  @TestMethod
  @TestData("https://example.com/", "93.184.216.34", true)
  @TestData("https://example.com/", "127.0.0.1", false)
  @TestData("https://example.com/", "192.168.1.5", false)
  @TestData("https://example.com/", "::ffff:7f00:1", false)
  @TestData("https://example.com/", "169.254.169.254", false)
  @TestData("https://example.com/", "not an address", false)
  @TestData("http://localhost:4200/", "127.0.0.1", true)
  @TestData("http://localhost:4200/", "::1", true)
  @TestData("http://192.168.1.2:8080/", "192.168.1.2", true)
  @TestData("http://192.168.1.2:8080/", "169.254.1.1", false)
  @TestData("https://local.test/", "10.0.0.5", true)
  @TestData("https://a.example.org/", "10.0.0.5", false)
  @TestData("wss://local.test/socket", "10.0.0.5", true)
  @TestData("ws://localhost:4200/socket", "127.0.0.1", true)
  @TestData("wss://example.com/socket", "127.0.0.1", false)
  @TestData("wss://example.com/socket", "93.184.216.34", true)
  public judgesTheAddressARequestConnectedTo(url: string, address: string, isAllowed: boolean): void {
    Assert.areEqual(isAllowed, new WebViewOriginCheck(["https://local.test"]).allowsConnection(url, WebViewOriginCheckTests.ALLOWED, address));
  }

  @TestMethod
  public readsTheBlockedPortsAtEachCheckAndRefusesEveryLoopbackPortWhileTheyAreUnknown(): void {
    let ports: ReadonlySet<number> | null = null;
    const check = new WebViewOriginCheck(["https://local.test:4600"], () => ports);
    const allowed = ["http://127.0.0.1:4600", "http://127.0.0.1:4700", "https://local.test:4600", "https://example.com"];
    const judge = (): string => [
      check.allowsRequest("http://127.0.0.1:4600/", allowed),
      check.allowsRequest("http://127.0.0.1:4700/", allowed),
      check.allowsConnection("https://local.test:4600/", allowed, "127.0.0.1"),
      check.allowsConnection("http://127.0.0.1:4700/", allowed, "127.0.0.1"),
      check.allowsRequest("https://example.com/", allowed)
    ].join(",");

    const unknown = judge();
    ports = new Set([4600]);
    const known = judge();
    ports = new Set();

    Assert.areEqual("false,false,false,false,true|false,true,false,true,true|true,true,true,true,true", [unknown, known, judge()].join("|"));
  }

  @TestMethod
  @TestData("https://printer.local/", false)
  @TestData("https://PRINTER.local./", false)
  @TestData("wss://printer.local/socket", false)
  @TestData("https://box.local/", true)
  @TestData("wss://box.local/socket", true)
  @TestData("https://box.local:8443/", false)
  @TestData("https://local/", false)
  @TestData("https://nas/", false)
  @TestData("https://nas.home.arpa/", false)
  @TestData("https://example.com/", true)
  @TestData("https://127.0.0.1/", true)
  @TestData("nowhere", false)
  public looksUpANameOfTheLocalNetworkOnlyWhereTheAllowedOriginsHoldIt(url: string, isAllowed: boolean): void {
    Assert.areEqual(isAllowed, new WebViewOriginCheck().allowsLookup(url, ["https://box.local"]));
  }

  @TestMethod
  public opensANameOfTheLocalNetworkOnlyWhereItIsAllowedAndNeverAtAPortOfTheApp(): void {
    const check = new WebViewOriginCheck([], [4600]);
    const allowed = ["http://nas", "http://nas:4600", "http://*.lan"];

    const requests = ["http://nas/a", "ws://nas/live", "http://nas:4600/a", "ws://nas:4600/live", "http://router.lan/", "http://nas:81/"].map(t => check.allowsRequest(t, allowed));
    const pages = ["http://nas/", "http://nas:4600/", "http://printer.local/"].map(t => check.allowsNavigation(t, allowed, false, true));

    Assert.areEqual("true,true,false,false,true,false|true,false,false", `${requests.join(",")}|${pages.join(",")}`);
  }

  @TestMethod
  @TestData("http://192.168.1.1/a", true)
  @TestData("http://169.254.169.254/latest", true)
  @TestData("http://[fe80::1]/", true)
  @TestData("http://nas:8080/", true)
  @TestData("wss://printer.local/live", true)
  @TestData("ws://example.com:8080/live", true)
  @TestData("https://example.com/", true)
  @TestData("http://localhost:4700/", true)
  @TestData("http://0.0.0.0:4700/", true)
  @TestData("http://192.168.1.1:4600/", true)
  @TestData("https://93.184.216.34:4600/", true)
  @TestData("https://[2606:4700::1111]:4600/", true)
  @TestData("https://example.com:4600/", false)
  @TestData("https://EXAMPLE.com.:4600/", false)
  @TestData("wss://example.com:4600/", false)
  @TestData("http://nas:4600/", false)
  @TestData("http://localhost:4600/", false)
  @TestData("http://app.localhost:4600/", false)
  @TestData("http://LOCALHOST.:4600/", false)
  @TestData("http://127.0.0.1:4600/", false)
  @TestData("http://127.1:4600/", false)
  @TestData("http://2130706433:4600/", false)
  @TestData("http://[::1]:4600/", false)
  @TestData("http://[::ffff:127.0.0.1]:4600/", false)
  @TestData("http://0.0.0.0:4600/", false)
  @TestData("http://[::]:4600/", false)
  @TestData("ws://127.0.0.1:4600/", false)
  @TestData("http://localhost/", false)
  @TestData("http://example.com/", false)
  @TestData("http://192.168.1.1/", true)
  public async refusesInAnAppWithoutAgentsOnlyItsOwnEndpointsAndEveryNameOnTheirPorts(url: string, isAllowed: boolean): Promise<void> {
    const check = WebViewOriginCheckTests.unlimited([80, 4600]);
    const isPage = !url.startsWith("ws");
    const allowed = [new URL(url).origin, "http://127.0.0.1:4600"];

    const requests = [check.allowsRequest(url, [], true), check.allowsRequest(url, allowed, true), await check.isPastEndpointsAsync(url), !check.isOwnEndpoint(url), !check.usesPort(url)];
    const connections = ["93.184.216.34", "127.0.0.1", "192.168.1.21", null].map(t => check.allowsConnection(url, [], t));
    const pages = [check.allowsNavigation(url, [], false, true), check.allowsNavigation(url, [], true, true)];

    Assert.isTrue([...requests, ...connections].every(t => t === isAllowed), `${requests.join(",")} ${connections.join(",")}`);
    Assert.areEqual(`${isPage && isAllowed},${isPage && isAllowed}`, pages.join(","));
  }

  @TestMethod
  public async holdsANameAndThisComputersAddressesUntilTheAppsPortsAreKnownAndRefusesThemWhenTheyAreNotRead(): Promise<void> {
    const urls = ["https://example.com/", "https://example.com:4600/", "http://nas/", "http://127.0.0.1:4700/", "http://192.168.1.1:4600/"];
    let ports: ReadonlySet<number> | null = null;
    const read = Promise.withResolvers<void>();
    const check = new WebViewOriginCheck([], () => ports, true, true, () => read.promise);
    const answers: string[] = [];

    const early = urls.map(t => check.allowsRequest(t, [], true));
    const strict = urls.map(t => !check.isOwnEndpoint(t));
    const reasons = urls.map(t => check.usesPort(t));
    const judged = Promise.all(urls.map(async t => answers.push(`${t} ${await check.isPastEndpointsAsync(t)}`)));
    await setImmediate();
    const before = answers.splice(0).join(",");
    ports = new Set([4600]);
    read.resolve();
    await judged;
    const unread = await Promise.all(urls.map(t => WebViewOriginCheckTests.unlimited(null).isPastEndpointsAsync(t)));

    Assert.areEqual("true,true,true,true,true|false,false,false,false,true|false,false,false,false,false|http://192.168.1.1:4600/ true", [early, strict, reasons, before].join("|"));
    Assert.areEqual(urls.slice(0, 4).map((t, index) => `${t} ${index !== 1}`).join(","), answers.join(","));
    Assert.areEqual("false,false,false,false,true", unread.join(","));
  }

  @TestMethod
  public leavesAnAppWithoutAgentsTheRulesThatLookAtNoAddress(): void {
    const check = WebViewOriginCheckTests.unlimited([]);

    const asked = ["https://user:secret@example.com/", "file:///etc/hosts", "chrome://settings", "ws://192.168.1.2/"].map(t => check.allowsRequest(t, []));
    const listed = ["http://192.168.1.2/", "http://nas/"].map(t => check.allowsNavigation(t, ["http://nas"], false));
    const socket = check.allowsRequest("ws://192.168.1.2/", ["http://192.168.1.2"]);
    const others = ["not an address", "about:blank", "data:text/html,page"].map(t => check.isOwnEndpoint(t));

    Assert.areEqual("false,false,false,false|false,true|true|false,false,false", [asked, listed, socket, others].join("|"));
    Assert.isFalse(new WebViewOriginCheck([], [], false, true).allowsRequest("http://192.168.1.2/", [], true));
  }

  @TestMethod
  @TestData(true, true, "true true")
  @TestData(true, undefined, "false false")
  @TestData(false, true, "false false")
  public allowsAnAddressWithALoginOnlyInAnAppWithoutAgentsWhoseEngineTakesOne(isUnlimited: boolean, takesLogins: boolean | undefined, expected: string): void {
    const check = new WebViewOriginCheck([], [], true, isUnlimited, undefined, takesLogins);

    Assert.areEqual(expected, `${check.allowsRequest("https://user:secret@example.com/", [], true)} ${check.takesLogins}`);
    Assert.isTrue(check.allowsRequest("https://example.com/", [], true));
    Assert.isFalse(check.limited().allowsRequest("https://user:secret@example.com/", [], true));
  }

  @TestMethod
  public givesTheCheckWithEveryRuleForWhatAsksAboutTheAddress(): void {
    const limited = new WebViewOriginCheck(["https://local.test"], [4600], false, true).limited();
    const plain = new WebViewOriginCheck();

    Assert.areEqual("false,false,false", [limited.isUnlimited, limited.allowsConnection("https://example.com/", [], "192.168.1.21"), limited.isOwnEndpoint("http://127.0.0.1:4600/")].join(","));
    Assert.areEqual("true,false", ["192.168.1.21", "127.0.0.1"].map((t, index) => limited.allowsConnection(index === 0 ? "https://local.test/" : "https://local.test:4600/", ["https://local.test"], t)).join(","));
    Assert.isFalse(limited.allowsRequest("https://example.com/", []));
    Assert.isTrue(plain.limited() === plain);
  }

  @TestMethod
  public refusesARequestWhoseAddressIsUnknown(): void {
    Assert.isFalse(new WebViewOriginCheck().allowsConnection("https://example.com/", WebViewOriginCheckTests.ALLOWED, null));
  }

  private static unlimited(ports: readonly number[] | null): WebViewOriginCheck {
    return new WebViewOriginCheck([], () => Object.isNull(ports) ? null : new Set(ports), true, true);
  }
}
