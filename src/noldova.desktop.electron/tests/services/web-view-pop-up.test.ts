/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewFilterDeclaration, WebViewInjection, WebViewPrivacy, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import type { IWebViewRequestAnswer } from "../../src/interfaces/i-web-view-request-answer.js";
import type { IWebViewResponseAnswer } from "../../src/interfaces/i-web-view-response-answer.js";
import { WebViewNavigationPolicy } from "../../src/models/web-view-navigation-policy.js";
import { Resources } from "../../src/resources.js";
import { WebViewFiltering } from "../../src/services/web-view-filtering.js";
import { WebViewOriginCheck } from "../../src/services/web-view-origin-check.js";
import { WebViewMute } from "../../src/services/web-view-mute.js";
import { WebViewPopUp } from "../../src/services/web-view-pop-up.js";
import { WebViewPopUpFilter } from "../../src/services/web-view-pop-up-filter.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { WebViewPrivacyGuard } from "../../src/services/web-view-privacy-guard.js";
import { WebViewSecurityKey } from "../../src/services/web-view-security-key.js";
import { WebViewSiteUse } from "../../src/services/web-view-site-use.js";
import { WebViewSmallVideo } from "../../src/services/web-view-small-video.js";
import { WebViewSmallWindow } from "../../src/services/web-view-small-window.js";
import { WebViewSound } from "../../src/services/web-view-sound.js";
import { WebViewUsedHosts } from "../../src/services/web-view-used-hosts.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakePopUpWindow } from "../fixtures/fake-pop-up-window.fixture.js";
import { FakeWebViewFilterCaller } from "../fixtures/fake-web-view-filter-caller.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";
import { FakeWebViewSession } from "../fixtures/fake-web-view-session.fixture.js";

class PopUpHarness {
  public readonly window: FakePopUpWindow = new FakePopUpWindow(21);
  public readonly session: FakeWebViewSession = new FakeWebViewSession();
  public readonly caller: FakeWebViewFilterCaller = new FakeWebViewFilterCaller();
  public readonly logs: string[] = [];
  public readonly presses: string[] = [];
  public readonly addresses: string[] = [];
  public readonly refusals: string[] = [];
  public readonly uses: string[] = [];
  public readonly answers: ((hasRun: boolean) => void)[] = [];
  public readonly shortcuts: string[] = ["F6"];
  public readonly usedHosts: WebViewUsedHosts = new WebViewUsedHosts();
  public readonly smallWindow: WebViewSmallWindow = new WebViewSmallWindow(() => 0);
  public policy: WebViewNavigationPolicy = new WebViewNavigationPolicy(["https://example.com"]);
  public privacy: WebViewPrivacy | null = null;
  public filterScript: string | null = null;
  public closings: number = 0;
  public popUp: WebViewPopUp | null = null;
  public ports: readonly number[] = [];
  private readonly offersLocal: boolean;
  private readonly isUnlimited: boolean;

  public constructor(offersLocal: boolean = false, isUnlimited: boolean = false) {
    this.offersLocal = offersLocal;
    this.isUnlimited = isUnlimited;
    this.session.addresses.set("example.com", ["93.184.215.14"]);
    this.session.addresses.set("example.net", ["93.184.215.15"]);
    this.session.addresses.set("intranet.example.org", ["10.0.0.5"]);
  }

  public get contents(): FakePopUpWindow["contents"] {
    return this.window.contents;
  }

  public start(): WebViewPopUp {
    const waitAsync = (_milliseconds: number, signal: AbortSignal): Promise<void> => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("The wait was aborted.")), { once: true });
    });
    const log = (text: string): number => this.logs.push(text);
    this.popUp = new WebViewPopUp("4", this.window, this.session, new WebViewOriginCheck([], this.ports, true, this.isUnlimited), () => this.policy, t => this.shortcuts.includes(t.key),
      (t, answer) => {
        this.presses.push(t.key);
        this.answers.push(answer);
      }, "linux", new WebViewPrivacyGuard("4's pop-up", () => this.privacy, waitAsync, log), new WebViewPrintGuard("4's pop-up", "key-4", waitAsync, log, true),
      new WebViewPopUpFilter(this.contents, new WebViewFiltering("4", new WebViewFilterDeclaration(true, true, true), this.caller, log, true), () => true, waitAsync, true),
      new WebViewSiteUse(true, t => this.uses.push(t), new WebViewSound(this.usedHosts, new WebViewMute())), () => this.filterScript, t => this.addresses.push(t), t => this.refusals.push(t), () => {
        this.closings += 1;
      }, log, new WebViewSmallVideo("pop-up 21", this.smallWindow, waitAsync, () => false, () => undefined, log), new WebViewSecurityKey("4", true, () => false, () => undefined, waitAsync, () => 0, log), this.offersLocal,
      () => undefined, t => this.presses.push(t.key));
    return this.popUp;
  }

  public static page(url: string, id: number = 1): IWebViewRequest {
    return { id, url, webContentsId: 21, resourceType: "mainFrame" };
  }
}

@TestClass
export class WebViewPopUpTests {
  @TestMethod
  public holdsItsFirstPageUntilItsOwnSettingsAndPrintRuleAreInPlace(): Promise<void> {
    return WebViewPopUpTests.holdsFirstPageAsync();
  }

  @TestMethod
  @TestData("Runtime.evaluate", 0)
  @TestData("Runtime.addBinding", 0)
  @TestData("Page.enable", 0)
  @TestData("Target.setAutoAttach", 0)
  @TestData("Page.setInterceptFileChooserDialog", 0)
  @TestData("Page.addScriptToEvaluateOnNewDocument", 2)
  @TestData("Runtime.addBinding", 1)
  @TestData("Page.addScriptToEvaluateOnNewDocument", 3)
  public async holdsItsFirstPageUntilEachCallThatSetsItUpIsAnswered(method: string, index: number): Promise<void> {
    const harness = new PopUpHarness();
    harness.filterScript = "globalThis.filtered = true;";
    const held = Promise.withResolvers<unknown>();
    let count = 0;
    harness.contents.debugger.replies.set(method, () => {
      count += 1;
      return count === index + 1 ? held.promise : Promise.resolve({});
    });
    const popUp = harness.start();
    const answers: IWebViewRequestAnswer[] = [];

    const judged = popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in")).then(t => answers.push(t));
    await setImmediate();
    const heldAnswers = answers.length;
    held.resolve({});
    await judged;

    Assert.isTrue(count > index);
    Assert.areEqual(0, heldAnswers);
    Assert.areEqual("false", answers.map(t => t.cancel).join(","));
  }

  @TestMethod
  public async loadsItsFirstPageThoughTheEngineHoldsBackWhatIsSentOnceThatPageIsOnItsWay(): Promise<void> {
    const harness = new PopUpHarness();
    const target = harness.contents.debugger;
    const popUp = harness.start();
    const early = target.methods();
    const held = Promise.withResolvers<unknown>();
    for (const method of ["Page.enable", "Page.addScriptToEvaluateOnNewDocument", "Page.setInterceptFileChooserDialog", "Runtime.addBinding", "Target.setAutoAttach"])
      target.replies.set(method, () => held.promise);

    const answers: IWebViewRequestAnswer[] = [];
    void popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in")).then(t => answers.push(t));
    await Condition.waitAsync(() => answers.length > 0 || target.methods().length > early.length);

    Assert.areEqual("false", answers.map(t => t.cancel).join(","), "A call sent after the page started holds the page.");
    Assert.areEqual(String.empty, target.methods().slice(early.length).join(","));
  }

  @TestMethod
  public async allowsOnlyTheSitesItsOpenerAllowsAsTheyAreWhenItAsks(): Promise<void> {
    const harness = new PopUpHarness();
    const popUp = harness.start();

    const answers = [
      await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in")),
      await popUp.judgeRequestAsync({ id: 3, url: "https://example.net/frame", webContentsId: 21, resourceType: "subFrame" }),
      await popUp.judgeRequestAsync({ id: 4, url: "https://example.net/image.png", webContentsId: 21, resourceType: "image" }),
      await popUp.judgeRequestAsync({ id: 5, url: "https://example.com/image.png", webContentsId: 21, resourceType: "image" }),
      await popUp.judgeRequestAsync(PopUpHarness.page("about:blank", 6)),
      await popUp.judgeRequestAsync({ id: 10, url: "data:image/png;base64,AA==", webContentsId: 21, resourceType: "image" })
    ];
    harness.policy = new WebViewNavigationPolicy(["https://example.com"], Symbol());
    const publicPage = await popUp.judgeRequestAsync(PopUpHarness.page("https://example.net/sign-in", 7));
    const publicFrame = await popUp.judgeRequestAsync({ id: 8, url: "https://example.net/frame", webContentsId: 21, resourceType: "subFrame" });
    const publicSocket = await popUp.judgeRequestAsync({ id: 11, url: "wss://example.net/socket", webContentsId: 21, resourceType: "webSocket" });
    const plainSocket = await popUp.judgeRequestAsync({ id: 12, url: "ws://example.net/socket", webContentsId: 21, resourceType: "webSocket" });
    harness.policy = new WebViewNavigationPolicy(["http://example.net"], Symbol());
    const listedPlainSocket = await popUp.judgeRequestAsync({ id: 13, url: "ws://example.net/socket", webContentsId: 21, resourceType: "webSocket" });
    harness.policy = new WebViewNavigationPolicy(["https://example.net"]);
    const changed = await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in", 9));

    Assert.areEqual("false,true,false,false,false,false", answers.map(t => t.cancel).join(","));
    Assert.areEqual("false,false,false,true", [publicPage.cancel, publicFrame.cancel, publicSocket.cancel, changed.cancel].join(","));
    Assert.areEqual("true,false", [plainSocket.cancel, listedPlainSocket.cancel].join(","));
    Assert.areEqual(1, harness.logs.filter(t => t === "Web view 4's pop-up refused a page its view's allowed sites leave out").length);
    Assert.isFalse(harness.logs.some(t => t.includes("example.")));
  }

  @TestMethod
  public async letsTheEnginesPdfViewerInBelowAPdfButNotWhenAPageAsksOrThePopUpIsClosed(): Promise<void> {
    const harness = new PopUpHarness();
    const popUp = harness.start();
    const viewer = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai";
    const document = new FakeWebViewFrame(1, "https://example.com");
    const shown = new FakeWebViewFrame(2, viewer, document);
    const answer = (id: number): Promise<IWebViewResponseAnswer> => popUp.judgeResponseAsync({
      id, url: "https://example.com/a.pdf", resourceType: "mainFrame", frame: document, statusCode: 200, responseHeaders: { "Content-Type": ["application/pdf"] }
    });
    const page: IWebViewRequest = { id: 2, url: `${viewer}/index.html`, resourceType: "subFrame", frame: new FakeWebViewFrame(2, "https://example.com", document) };

    const early = await popUp.judgeRequestAsync(page);
    await answer(1);
    const first = await popUp.judgeRequestAsync(page);
    const got = await popUp.judgeResponseAsync(page);
    const file = await popUp.judgeRequestAsync({ ...page, id: 4, url: `${viewer}/main.js`, resourceType: "script" });
    const stopped = [
      harness.contents.navigateFrame(`${viewer}/7c0ab6e2`, false, new FakeWebViewFrame(3, "https://example.com", shown), shown),
      harness.contents.navigateFrame(page.url, false, new FakeWebViewFrame(4, "https://example.com", document), document),
      harness.contents.navigateFrame("https://example.com/next", true, document)
    ];
    await answer(3);
    popUp.close();
    const closed = await popUp.judgeRequestAsync(page);

    Assert.areEqual("true,false,false,false,true", [early, first, got, file, closed].map(t => t.cancel).join(","));
    Assert.areEqual("false,true,false", stopped.join(","));
  }

  @TestMethod
  public async refusesAPageWhoseNameLeadsToAPrivateAddressOrNowhereUnlessItsSiteIsAllowed(): Promise<void> {
    const harness = new PopUpHarness();
    harness.policy = new WebViewNavigationPolicy(["https://example.com", "https://unknown.example.com"], Symbol());
    const popUp = harness.start();

    const answers = [
      await popUp.judgeRequestAsync(PopUpHarness.page("https://intranet.example.org/")),
      await popUp.judgeRequestAsync(PopUpHarness.page("https://nowhere.example.org/", 2)),
      await popUp.judgeRequestAsync(PopUpHarness.page("https://unknown.example.com/", 3)),
      await popUp.judgeRequestAsync(PopUpHarness.page("https://93.184.215.16/", 4)),
      await popUp.judgeRequestAsync({ id: 5, url: "wss://example.com/socket", webContentsId: 21, resourceType: "webSocket" }),
      await popUp.judgeRequestAsync({ id: 6, url: "https://intranet.example.org/frame", webContentsId: 21, resourceType: "subFrame" }),
      await popUp.judgeRequestAsync({ id: 7, url: "https://nowhere.example.org/frame", webContentsId: 21, resourceType: "subFrame" }),
      await popUp.judgeRequestAsync({ id: 8, url: "wss://nowhere.example.org/socket", webContentsId: 21, resourceType: "webSocket" }),
      await popUp.judgeRequestAsync({ id: 9, url: "https://nowhere.example.org/image.png", webContentsId: 21, resourceType: "image" })
    ];

    Assert.areEqual("true,true,false,false,false,true,true,true,false", answers.map(t => t.cancel).join(","));
    Assert.areEqual("0,", `${harness.window.closes},${harness.refusals.join(",")}`);
  }

  @TestMethod
  public async refusesANameOfTheLocalNetworkWithoutLookingItUp(): Promise<void> {
    const harness = new PopUpHarness();
    harness.session.addresses.set("printer.local", ["93.184.215.16"]);
    harness.policy = new WebViewNavigationPolicy(["https://example.com"], Symbol());

    const answer = await harness.start().judgeRequestAsync({ id: 1, url: "https://printer.local/image.png", webContentsId: 21, resourceType: "image" });

    Assert.areEqual("true,", `${answer.cancel},${harness.session.lookedUp.join(",")}`);
  }

  @TestMethod
  @TestData("https://example.net/sign-in?code=secret", "https://example.net")
  @TestData("http://example.com/", "http://example.com")
  @TestData("https://10.0.0.5:8443/", "https://10.0.0.5:8443")
  public async closesWhenItsPageIsRefusedASiteItsViewDoesNotAllowAndTellsOnlyThatSitesOrigin(url: string, origin: string): Promise<void> {
    const harness = new PopUpHarness();
    const popUp = harness.start();
    await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in"));
    const before = harness.window.closes;

    const answer = await popUp.judgeRequestAsync(PopUpHarness.page(url, 2));
    await popUp.judgeRequestAsync(PopUpHarness.page(url, 3));

    Assert.isTrue(answer.cancel);
    Assert.areEqual("0,1,1", [before, harness.window.closes, harness.closings].join(","));
    Assert.areEqual(origin, harness.refusals.join(","));
    Assert.isFalse(harness.logs.some(t => t.includes("example.") || t.includes("10.0.0.5")));
  }

  @TestMethod
  public async followsASignInBackToALocalAddressAndGivesItsPageThatOriginAlone(): Promise<void> {
    const harness = new PopUpHarness(true);
    harness.policy = new WebViewNavigationPolicy([], Symbol());
    const popUp = harness.start();
    const back = "http://127.0.0.1:1455/callback?code=1";
    const part = (id: number, url: string, initiatorOrigin: string, ip: string = String.empty): IWebViewRequest =>
      ({ id, url, webContentsId: 21, resourceType: "image", initiatorOrigin, ip });
    const judgeAsync = async (request: IWebViewRequest): Promise<boolean> => !(await popUp.judgeRequestAsync(request)).cancel;
    const own = new FakeWebViewFrame(1, "http://127.0.0.1:1455");
    const frame = new FakeWebViewFrame(2, "null", own);

    await judgeAsync(PopUpHarness.page("https://example.com/sign-in"));
    popUp.noteRedirect({ id: 1, webContentsId: 21, url: "https://example.com/sign-in", redirectURL: back });
    const page = [await judgeAsync(PopUpHarness.page(back)), !(await popUp.judgeResponseAsync({ ...PopUpHarness.page(back), ip: "127.0.0.1" })).cancel];
    harness.contents.show(back);
    harness.contents.emit("did-stop-loading");
    const image = part(2, "http://127.0.0.1:1455/a.png", "http://127.0.0.1:1455", "127.0.0.1");
    const parts = [await judgeAsync(image), !(await popUp.judgeResponseAsync(image)).cancel, await judgeAsync(part(3, "http://127.0.0.1:1455/a.png", "https://example.com")),
      await judgeAsync(part(4, "http://127.0.0.1:1456/a.png", "http://127.0.0.1:1455"))];
    const isFramePrevented = harness.contents.navigateFrame("http://127.0.0.1:1455/menu", false, frame, own);
    const menu = await judgeAsync({ id: 5, url: "http://127.0.0.1:1455/menu", webContentsId: 21, resourceType: "subFrame", frame });
    harness.policy = new WebViewNavigationPolicy([]);
    const listed = [await judgeAsync({ ...image, id: 6 }), await judgeAsync(PopUpHarness.page(back, 7))];

    Assert.areEqual("true,true", page.join(","));
    Assert.areEqual("true,true,false,false", parts.join(","));
    Assert.areEqual("false,true", [isFramePrevented, menu].join(","));
    Assert.areEqual("false,false,1", [...listed, harness.window.closes].join(","));
  }

  @TestMethod
  public async opensEveryAddressInAnAppWithoutAgentsButTheAppsOwnEndpointsAndStaysOpenAtThose(): Promise<void> {
    const harness = new PopUpHarness(true, true);
    harness.policy = new WebViewNavigationPolicy([], Symbol());
    harness.ports = [4600];
    const popUp = harness.start();
    const opensAsync = async (url: string, id: number, resourceType: string, ip: string = "127.0.0.1"): Promise<boolean> => {
      const request: IWebViewRequest = { ...PopUpHarness.page(url, id), resourceType };
      return !(await popUp.judgeRequestAsync(request)).cancel && !(await popUp.judgeResponseAsync({ ...request, ip })).cancel;
    };

    const opened = [
      await opensAsync("http://intranet.example.org/", 1, "mainFrame", "192.168.1.21"), await opensAsync("http://here.example.org/", 2, "mainFrame"), await opensAsync("http://192.168.1.1/a.png", 3, "image", "192.168.1.1"),
      await opensAsync("ws://nas/", 4, "webSocket", String.empty), await opensAsync("http://missing.example.org/", 5, "subFrame", "192.168.1.26"),
      await opensAsync("http://192.168.1.1:4600/", 12, "mainFrame", "192.168.1.1")
    ];
    const closed = [
      await opensAsync("http://127.0.0.1:4600/", 6, "mainFrame"), await opensAsync("http://here.example.org:4600/", 7, "mainFrame"), await opensAsync("http://here.example.org:4600/", 8, "subFrame"),
      await opensAsync("ws://here.example.org:4600/", 9, "webSocket"), await opensAsync("http://missing.example.org:4600/", 10, "image"), await opensAsync("http://example.com:4600/", 11, "xhr")
    ];
    const late = [];
    for (const ip of ["127.0.0.1", "93.184.216.34", String.empty])
      late.push((await popUp.judgeResponseAsync({ ...PopUpHarness.page("http://example.com:4600/", 13), ip })).cancel);

    Assert.areEqual("true,true,true,true,true,true", opened.join(","));
    Assert.areEqual("false,false,false,false,false,false", closed.join(","));
    Assert.areEqual("true,true,true", late.join(","));
    Assert.areEqual(0, harness.session.lookedUp.length);
    Assert.areEqual("0,0", [harness.window.closes, harness.refusals.length].join(","));
  }

  @TestMethod
  public async closesInAnAppWithoutAgentsAtASiteItsViewsOwnListLeavesOut(): Promise<void> {
    const harness = new PopUpHarness(true, true);
    const popUp = harness.start();

    const answer = await popUp.judgeRequestAsync(PopUpHarness.page("http://192.168.1.1/"));

    Assert.areEqual("true,1", [answer.cancel, harness.window.closes].join(","));
  }

  @TestMethod
  @TestData("another app", "http://127.0.0.1:1455/", false)
  @TestData("a name of the local network", "http://nas/", true)
  @TestData("a link-local address", "http://169.254.1.1/", true)
  public async closesWhenItsPageLeadsToALocalAddressItMayNotOpen(_name: string, url: string, isBrowser: boolean): Promise<void> {
    const harness = new PopUpHarness(isBrowser);
    harness.policy = new WebViewNavigationPolicy([], Symbol());

    const answer = await harness.start().judgeRequestAsync(PopUpHarness.page(url));

    Assert.isTrue(answer.cancel);
    Assert.areEqual(String([1, new URL(url).origin]), String([harness.window.closes, harness.refusals.join(",")]));
    Assert.areEqual(0, harness.session.lookedUp.length);
  }

  @TestMethod
  public async refusesAPublicNameThatLeadsToThisComputerAlsoAfterARedirect(): Promise<void> {
    const harness = new PopUpHarness(true);
    harness.policy = new WebViewNavigationPolicy([], Symbol());
    harness.session.addresses.set("example.org", ["127.0.0.1"]);
    const popUp = harness.start();
    const url = "http://example.org:1455/";
    const opensAsync = async (id: number): Promise<boolean> =>
      !(await popUp.judgeRequestAsync(PopUpHarness.page(url, id))).cancel && !(await popUp.judgeResponseAsync({ ...PopUpHarness.page(url, id), ip: "127.0.0.1" })).cancel;

    const opened = [await opensAsync(2)];
    await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in"));
    popUp.noteRedirect({ id: 1, webContentsId: 21, url: "https://example.com/sign-in", redirectURL: url });
    opened.push(await opensAsync(1));

    Assert.areEqual("false,false", opened.join(","));
  }

  @TestMethod
  @TestData("its number", "http://127.0.0.1:4600/")
  @TestData("another loopback number", "http://127.0.0.2:4600/")
  @TestData("its number in the newer form", "http://[::1]:4600/")
  @TestData("its number within the newer form", "http://[::ffff:127.0.0.1]:4600/")
  @TestData("localhost", "http://localhost:4600/")
  @TestData("localhost with a dot", "http://localhost.:4600/")
  @TestData("a name under localhost", "http://x.localhost:4600/")
  public async staysOpenAtAPortOfTheAppAsAtOneWhereNothingListens(_name: string, url: string): Promise<void> {
    const harness = new PopUpHarness(true);
    harness.ports = [4600];
    harness.policy = new WebViewNavigationPolicy([], Symbol());

    const answer = await harness.start().judgeRequestAsync(PopUpHarness.page(url));

    Assert.isTrue(answer.cancel);
    Assert.areEqual("0,", [harness.window.closes, harness.refusals.join(",")].join(","));
  }

  @TestMethod
  public async closesWhenItsViewStopsAllowingThePagesSiteWhileThePageIsJudged(): Promise<void> {
    const harness = new PopUpHarness();
    const answered = Promise.withResolvers<void>();
    harness.caller.answered = answered.promise;
    const popUp = harness.start();
    const page = popUp.judgeRequestAsync({ ...PopUpHarness.page("https://example.com/next"), method: "GET" });
    await Condition.waitAsync(() => harness.caller.requests.length === 1);
    harness.policy = new WebViewNavigationPolicy(["https://example.net"]);
    answered.resolve();

    Assert.isTrue((await page).cancel);
    Assert.areEqual("1,https://example.com", `${harness.window.closes},${harness.refusals.join(",")}`);
  }

  @TestMethod
  @TestData("ftp://example.net/file")
  @TestData("https://person:secret@example.com/")
  public async staysOpenWhenItsPageIsRefusedForItsAddressAlone(url: string): Promise<void> {
    const harness = new PopUpHarness();

    const answer = await harness.start().judgeRequestAsync(PopUpHarness.page(url));

    Assert.isTrue(answer.cancel);
    Assert.areEqual("0,", `${harness.window.closes},${harness.refusals.join(",")}`);
  }

  @TestMethod
  public async refusesAnAnswerFromAPrivateAddressUnlessAProxyCarriedIt(): Promise<void> {
    const harness = new PopUpHarness();
    harness.session.proxies.set("example.com", "PROXY proxy.example.org:8080");
    harness.session.proxies.set("example.org", new Error("The proxy could not be resolved."));
    const popUp = harness.start();
    const answer = (url: string, ip?: string): Promise<boolean> =>
      popUp.judgeResponseAsync({ id: 1, url, webContentsId: 21, resourceType: "image", ...Object.isUndefined(ip) ? {} : { ip } }).then(t => t.cancel);

    const answers = [
      await answer("https://example.net/a.png"),
      await answer("https://example.net/a.png", "93.184.215.15"),
      await answer("https://example.net/a.png", "10.0.0.5"),
      await answer("https://example.com/a.png", "10.0.0.5"),
      await answer("https://example.org/a.png", "10.0.0.5")
    ];

    Assert.areEqual("false,false,true,false,true", answers.join(","));
  }

  @TestMethod
  public async opensAPageWithoutDialogsWhenItsPrintRuleIsNotInPlace(): Promise<void> {
    const harness = new PopUpHarness();
    harness.contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", params => Reflect.get(params, "source") === Resources.absentInPageScript
      ? Promise.resolve({ identifier: "1" }) : Promise.reject(new Error("The engine refused the script.")));
    const popUp = harness.start();

    const answer = await popUp.judgeResponseAsync({ ...PopUpHarness.page("https://example.com/"), responseHeaders: { "Content-Type": ["text/html"] } });
    const bare = await popUp.judgeResponseAsync(PopUpHarness.page("https://example.com/", 2));
    const document = await popUp.judgeResponseAsync({
      ...PopUpHarness.page("https://example.com/a.pdf", 3), responseHeaders: { "Content-Type": ["application/pdf"] }
    });

    Assert.areEqual("{\"cancel\":false}", JSON.stringify(document));
    Assert.isFalse(answer.cancel);
    Assert.areEqual(JSON.stringify(WebViewPrintGuard.withoutDialogs({})), JSON.stringify(bare.responseHeaders));
    Assert.areEqual(JSON.stringify(WebViewPrintGuard.withoutDialogs({ "Content-Type": ["text/html"] })), JSON.stringify(answer.responseHeaders));
    Assert.isTrue(harness.logs.includes("Web view 4's pop-up loads a page that opens no dialogs until it is loaded again: the engine has not confirmed the print rule"));
    Assert.isTrue(harness.logs.includes("Web view 4's pop-up has a page or a frame that takes dropped files, or tells of none it refuses: Error: The engine refused the script."));
  }

  @TestMethod
  public async blocksThirdPartyCookiesBeforeItsFirstPageWhenItsOpenersProfileDoes(): Promise<void> {
    const harness = new PopUpHarness();
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);
    const popUp = harness.start();

    const answer = await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/"));
    const sentBefore = harness.contents.debugger.methods();
    harness.contents.url = "https://example.com/";
    harness.contents.emit("did-navigate");
    harness.contents.emit("did-stop-loading");
    harness.contents.debugger.receive("Target.attachedToTarget", { sessionId: "frame-1", targetInfo: { type: "iframe" }, waitingForDebugger: true });
    await Condition.waitAsync(() => harness.contents.debugger.framed.includes("frame-1 Runtime.runIfWaitingForDebugger"));

    Assert.isFalse(answer.cancel);
    Assert.isTrue(sentBefore.includes("Network.setCookieControls"));
    Assert.isTrue(harness.contents.debugger.framed.includes("frame-1 Network.setCookieControls"));
  }

  @TestMethod
  public async refusesEveryWindowWebviewCertificateAndSignInPromptOfItsOwn(): Promise<void> {
    const harness = new PopUpHarness();
    harness.start();
    const answers: string[] = [];

    const window = harness.contents.openWindow("https://example.com/third", "https://example.com/", "new-window", "popup");
    const prevented = [
      harness.contents.prevent("will-attach-webview"),
      harness.contents.prevent("certificate-error", "https://example.com/", "net::ERR_CERT_INVALID", {}, (isTrusted: boolean) => answers.push(`certificate ${isTrusted}`)),
      harness.contents.prevent("select-client-certificate", "https://example.com/", [], () => answers.push("client certificate")),
      harness.contents.prevent("login", { url: "https://example.com/" }, {}, () => answers.push("login"))
    ];
    await Promise.resolve();

    Assert.areEqual(false, window?.isAllowed);
    Assert.areEqual("true,false,true,true", prevented.join(","));
    Assert.areEqual("client certificate,login", answers.join(","));
  }

  @TestMethod
  public async showsItsDocumentsOriginFromTheStartAndOnEveryNavigation(): Promise<void> {
    const harness = new PopUpHarness();
    harness.start();
    const shownAtStart = harness.window.shownOrigins;

    harness.contents.emit("did-navigate");
    harness.contents.emit("did-navigate-in-page", {}, "https://example.com/#done", true, 7, 1);
    await Promise.resolve();

    Assert.areEqual(1, shownAtStart);
    Assert.areEqual(3, harness.window.shownOrigins);
  }

  @TestMethod
  public keepsTheAppsShortcutsFromItsPageAndGivesThemBackWhenTheAppDoesNotRunThem(): void {
    const harness = new PopUpHarness();
    harness.start();
    const key = (key: string, type: string = "keyDown", isAutoRepeat: boolean = false): boolean =>
      harness.contents.prevent("before-input-event", { type, key, code: String.empty, isAutoRepeat, control: false, alt: false, shift: false, meta: false });

    const plain = key("a");
    const released = key("F6", "keyUp");
    const shortcut = key("F6");
    const repeated = key("F6", "keyDown", true);
    harness.answers[0]?.(true);
    const declined = key("F6");
    harness.answers[1]?.(false);
    const replayed = harness.contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(",");
    const replayPassed = key("F6");
    const late = key("F6");
    harness.window.close();
    harness.answers[2]?.(false);

    Assert.areEqual("false,false,true,true,true,false,true", [plain, released, shortcut, repeated, declined, replayPassed, late].join(","));
    Assert.areEqual("F6,F6,F6", harness.presses.join(","));
    Assert.areEqual("keyDown F6", replayed);
    Assert.areEqual(1, harness.contents.inputs.length);
  }

  @TestMethod
  @TestData("mouseDown", "", "")
  @TestData("touchStart", "", "touchEnd")
  @TestData("rawKeyDown", "a", "")
  public tellsThePersonsFirstInputInEachOfItsPagesOnce(type: string, key: string, end: string): void {
    const harness = new PopUpHarness();
    harness.start();
    const press = (): void => {
      harness.contents.inputInPage(type, key);
      if (end.length > 0)
        harness.contents.inputInPage(end);
    };

    press();
    const empty = harness.uses.join(",");
    harness.contents.show("https://example.com/sign-in?secret=1");
    const loaded = harness.uses.join(",");
    const silent = harness.contents.isMuted;
    press();
    const heard = !harness.contents.isMuted;
    press();
    harness.contents.url = "https://example.net/";
    harness.contents.emit("did-navigate");
    press();

    Assert.areEqual(String.empty, `${empty}${loaded}`);
    Assert.areEqual("https://example.com,https://example.net", harness.uses.join(","));
    Assert.isTrue(silent && heard);
  }

  @TestMethod
  public letsAPageBeHeardAtOnceOnlyOnASiteThePersonAlreadyUsedInItsView(): void {
    const harness = new PopUpHarness();
    harness.usedHosts.add("www.example.com");
    harness.start();

    harness.contents.show("https://example.com/player");
    const isSameSilent = harness.contents.isMuted;
    harness.contents.show("https://example.net/player");

    Assert.areEqual("false,true", [isSameSilent, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public tellsNoUseForAKeyTheAppTakesAHeldKeyAKeyThatDoesNothingAScrollOrAPageThatFailedOrIsGone(): void {
    const harness = new PopUpHarness();
    harness.start();
    const key = (key: string, isAutoRepeat: boolean = false): boolean =>
      harness.contents.prevent("before-input-event", { type: "keyDown", key, code: String.empty, isAutoRepeat, control: false, alt: false, shift: false, meta: false });
    harness.contents.show("https://example.com/sign-in");

    key("F6");
    key("a", true);
    key("Escape");
    harness.contents.inputInPage("mouseMove");
    harness.contents.inputInPage("mouseUp");
    harness.contents.inputInPage("touchStart");
    harness.contents.inputInPage("gestureScrollBegin");
    harness.contents.inputInPage("touchEnd");
    const none = harness.uses.join(",");
    harness.answers[0]?.(false);
    key("F6");
    const declined = harness.uses.join(",");
    harness.contents.show("https://example.net/a");
    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.net/a", false);
    harness.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://example.net/other", true);
    harness.contents.inputInPage("mouseDown");
    const kept = harness.uses.join(",");
    harness.contents.show("https://example.org/a");
    harness.contents.showError("https://example.org/failed");
    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.org/failed", true);
    harness.contents.inputInPage("mouseDown");
    harness.contents.show("https://example.org/b");
    harness.popUp?.close();
    harness.contents.inputInPage("mouseDown");

    Assert.areEqual(String.empty, none);
    Assert.areEqual("https://example.com", declined);
    Assert.areEqual("https://example.com,https://example.net", kept);
    Assert.areEqual(kept, harness.uses.join(","));
  }

  @TestMethod
  public letsAPageWhoseConnectionBrokeOffBeHeardAtThePersonsPressWithoutTellingIt(): void {
    const harness = new PopUpHarness();
    harness.start();
    harness.contents.show("https://example.com/player");
    harness.contents.emit("did-fail-load", {}, -354, "ERR_CONTENT_LENGTH_MISMATCH", "https://example.com/player", true);
    const isSilent = harness.contents.isMuted;

    harness.contents.inputInPage("mouseDown");

    Assert.areEqual("true,false", [isSilent, harness.contents.isMuted].join(","));
    Assert.areEqual(String.empty, harness.uses.join(","));
  }

  @TestMethod
  public tellsThePersonsUseOfAPageThatStoppedItsOwnLoad(): void {
    const harness = new PopUpHarness();
    harness.start();
    harness.contents.show("https://example.com/sign-in");
    harness.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://example.com/sign-in", true);

    harness.contents.inputInPage("mouseDown");

    Assert.areEqual("https://example.com", harness.uses.join(","));
  }

  @TestMethod
  public async closesOnceWhenItsPageIsGoneOrItsDebuggerLetsGo(): Promise<void> {
    const crashed = new PopUpHarness();
    crashed.start();
    const detached = new PopUpHarness();
    detached.start();
    const destroyed = new PopUpHarness();
    destroyed.start();

    crashed.contents.emit("render-process-gone", {}, { reason: "crashed" });
    detached.contents.debugger.lose();
    Assert.areEqual("0,0", [crashed.window.closes, detached.window.closes].join(","));
    Assert.areEqual("1,1", [crashed.closings, detached.closings].join(","));
    destroyed.contents.emit("destroyed");
    destroyed.popUp?.close();
    crashed.popUp?.close();
    const afterClose = await crashed.popUp?.judgeRequestAsync(PopUpHarness.page("https://example.com/"));
    const answerAfterClose = await crashed.popUp?.judgeResponseAsync(PopUpHarness.page("https://example.com/"));
    crashed.contents.debugger.receive("Target.attachedToTarget", { sessionId: "frame-1", targetInfo: { type: "iframe" }, waitingForDebugger: true });
    await setImmediate();

    Assert.areEqual("1,1,1", [crashed.closings, detached.closings, destroyed.closings].join(","));
    Assert.areEqual("1,1,1", [crashed.window.closes, detached.window.closes, destroyed.window.closes].join(","));
    Assert.areEqual("true,true", [afterClose?.cancel, answerAfterClose?.cancel].join(","));
    Assert.areEqual(0, crashed.contents.debugger.framed.length);
    Assert.isFalse(crashed.logs.some(t => t.includes("refused a page")));
  }

  @TestMethod
  public async closesWithoutLoadingAnythingWhenItsSettingsCannotBeSet(): Promise<void> {
    const harness = new PopUpHarness();
    harness.contents.debugger.isRefusingAttach = true;
    const popUp = harness.start();

    const answer = await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/"));

    Assert.isTrue(answer.cancel);
    Assert.areEqual(1, harness.closings);
    Assert.areEqual(1, harness.window.closes);
    Assert.isTrue(harness.logs.includes("Web view 4's pop-up closed before loading anything: its settings could not be set: Error: Another debugger is attached."));
  }

  @TestMethod
  public async keepsAnAttachedDebuggerAndJudgesARedirectedPageAsARedirect(): Promise<void> {
    const harness = new PopUpHarness();
    harness.contents.debugger.attach("1.3");
    const popUp = harness.start();

    popUp.noteRedirect({ id: 1, url: "https://example.com/", redirectURL: "https://example.com/next", webContentsId: 21 });
    const redirected = await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/next"));
    popUp.noteRedirect({ id: 2, url: "https://example.com/", redirectURL: "https://example.net/next", webContentsId: 21 });
    const refused = await popUp.judgeRequestAsync(PopUpHarness.page("https://example.net/next", 2));

    Assert.isFalse(redirected.cancel);
    Assert.isTrue(refused.cancel);
    Assert.areEqual("1.3", harness.contents.debugger.versions.join(","));
  }

  @TestMethod
  public async asksTheModulesFilterOnlyAboutWhatItsOwnChecksAllow(): Promise<void> {
    const harness = new PopUpHarness();
    const answered = Promise.withResolvers<void>();
    harness.caller.blocked.add("https://example.com/ad.js");
    const popUp = harness.start();
    const script = (id: number, url: string): IWebViewRequest => ({ id, url, webContentsId: 21, resourceType: "script", method: "GET" });

    const blocked = await popUp.judgeRequestAsync(script(1, "https://example.com/ad.js"));
    const refused = await popUp.judgeRequestAsync({ ...PopUpHarness.page("https://example.net/", 2), resourceType: "subFrame" });
    const asked = harness.caller.requests.length;
    harness.caller.answered = answered.promise;
    const changing = popUp.judgeRequestAsync(script(3, "https://example.com/app.js"));
    await Condition.waitAsync(() => harness.caller.requests.length === asked + 1);
    harness.policy = new WebViewNavigationPolicy(["https://example.net"]);
    answered.resolve();

    Assert.areEqual("true,true", [blocked.cancel, refused.cancel].join(","));
    Assert.areEqual(1, asked);
    Assert.isFalse((await changing).cancel);
  }

  @TestMethod
  public runsItsOpenersScriptsOnceInItsEmptyDocumentBeforeAnythingElse(): void {
    const harness = new PopUpHarness();
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Allow, undefined, undefined, true, [], "globalThis.guarded = 1;");
    harness.filterScript = "globalThis.fixed = 1;";

    harness.start();
    const first = harness.contents.debugger.sent.slice(0, 3).map(t => `${t.method} ${JSON.stringify(t.params)}`);

    Assert.isTrue(first.every(t => t.startsWith("Runtime.evaluate ") && t.includes("\"silent\":true")));
    Assert.isTrue(first[0]?.includes("globalPrivacyControl") === true);
    Assert.isTrue(first[1]?.includes("globalThis.guarded = 1;") === true);
    Assert.isTrue(first[2]?.includes("globalThis.fixed = 1;") === true);
    Assert.areEqual(3, harness.contents.debugger.methods().filter(t => t === "Runtime.evaluate").length);
  }

  @TestMethod
  public runsOnlyTheFiltersScriptWhenItsEmptyDocumentHasNoOriginOfItsOwn(): void {
    const harness = new PopUpHarness();
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Allow, undefined, undefined, true, [], "globalThis.guarded = 1;");
    harness.filterScript = "globalThis.fixed = 1;";
    harness.window.openerOrigin = null;

    harness.start();

    Assert.areEqual("globalThis.fixed = 1;", harness.contents.debugger.sent.filter(t => t.method === "Runtime.evaluate")
      .map(t => ("expression" in t.params ? String(t.params.expression) : String.empty)).join("|"));
  }

  @TestMethod
  public async tellsItsViewEveryAddressItsPagesAndFramesTakeButNoOther(): Promise<void> {
    const harness = new PopUpHarness();
    const popUp = harness.start();

    await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in?code=1"));
    await popUp.judgeRequestAsync({ id: 2, url: "https://example.com/frame", webContentsId: 21, resourceType: "subFrame" });
    await popUp.judgeRequestAsync({ id: 3, url: "https://example.com/image.png", webContentsId: 21, resourceType: "image" });
    harness.contents.emit("did-navigate-in-page", {}, "https://example.com/sign-in#done");

    Assert.areEqual("https://example.com/sign-in?code=1,https://example.com/frame,https://example.com/sign-in#done", harness.addresses.join(","));
  }

  @TestMethod
  public tellsItsViewTheAddressOfAPageThatCameWithoutARequestAndWhereARedirectLeads(): void {
    const harness = new PopUpHarness();
    const popUp = harness.start();

    harness.contents.emit("did-frame-navigate", {}, "https://example.com/from-a-worker?code=1", 200, "OK", true, 7, 1);
    harness.contents.emit("did-frame-navigate", {}, "https://example.com/frame-from-a-worker", 200, "OK", false, 7, 2);
    popUp.noteRedirect({ id: 1, url: "https://example.com/", redirectURL: "https://example.com/next?code=2", webContentsId: 21 });

    Assert.areEqual("https://example.com/from-a-worker?code=1,https://example.com/frame-from-a-worker,https://example.com/next?code=2", harness.addresses.join(","));
  }

  @TestMethod
  public async refusesAnAnswerThatComesWhileItCloses(): Promise<void> {
    const harness = new PopUpHarness();
    const injection = Promise.withResolvers<WebViewInjection | null>();
    harness.caller.injection = () => injection.promise;
    const popUp = harness.start();
    await popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/"));

    const answer = popUp.judgeResponseAsync({ ...PopUpHarness.page("https://example.com/"), statusCode: 200 });
    await setImmediate();
    popUp.close();
    injection.resolve(null);

    Assert.isTrue((await answer).cancel);
  }

  private static async holdsFirstPageAsync(): Promise<void> {
    const harness = new PopUpHarness();
    const enabled = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Page.enable", () => enabled.promise);
    const popUp = harness.start();
    const answers: IWebViewRequestAnswer[] = [];

    const judged = popUp.judgeRequestAsync(PopUpHarness.page("https://example.com/sign-in")).then(t => answers.push(t));
    await setImmediate();
    const heldAnswers = answers.length;
    enabled.resolve({});
    await judged;
    const sent = harness.contents.debugger.methods();

    Assert.areEqual(0, heldAnswers);
    Assert.areEqual("false", answers.map(t => t.cancel).join(","));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.enable,Target.setAutoAttach,Page.setInterceptFileChooserDialog",
      sent.slice(0, 6).join(","));
  }
}
