/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  WebViewAction, type WebViewAnswered, WebViewCutAddress, WebViewDeclaration, WebViewDownloadRules, WebViewDownloads, type WebViewEvent,
  WebViewEventKind, WebViewInfo, WebViewInjection, WebViewPane, WebViewPermission, WebViewPermissionAnswer, WebViewPermissionSetting, WebViewPrivacy,
  WebViewSitePermission, WebViewSleepAnswer, WebViewThirdPartyCookies, WebViewZooms
} from "@noldova/desktop.protocol";

import { ScrollPosition } from "../../src/models/scroll-position.js";
import { WebViewApp } from "../../src/models/web-view-app.js";
import type { WebViewFileRequest } from "../../src/models/web-view-file-request.js";
import { WebViewCertificateRefusal } from "../../src/models/web-view-certificate-refusal.js";
import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewPageLead } from "../../src/models/web-view-page-lead.js";
import { WebViewPoint } from "../../src/models/web-view-point.js";
import { WebViewRefusedPage } from "../../src/models/web-view-refused-page.js";
import { WebViewSavedSession } from "../../src/models/web-view-saved-session.js";
import { WebViewSentForm } from "../../src/models/web-view-sent-form.js";
import { WebViewSessionRemoval } from "../../src/models/web-view-session-removal.js";
import { WindowAppearance } from "../../src/models/window-appearance.js";
import { WebViewBoxOutcome } from "../../src/enums/web-view-box-outcome.js";
import { WebViewDownloadVerdict } from "../../src/enums/web-view-download-verdict.js";
import { ElectronWebViewDebugger } from "../../src/services/electron-web-view-debugger.js";
import { OpenWebView } from "../../src/services/open-web-view.js";
import { SiteGate } from "../../src/services/site-gate.js";
import { WebViewCertificateBook } from "../../src/services/web-view-certificate-book.js";
import { WebViewFiltering } from "../../src/services/web-view-filtering.js";
import { WebViewOriginCheck } from "../../src/services/web-view-origin-check.js";
import type { WindowOpenAnswer } from "../../src/models/window-open-answer.js";
import { WebViewPermissionBook } from "../../src/services/web-view-permission-book.js";
import { WebViewPressOrder } from "../../src/services/web-view-press-order.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { WebViewPrivacyGuard } from "../../src/services/web-view-privacy-guard.js";
import { WebViewSessionKeeper } from "../../src/services/web-view-session-keeper.js";
import { WebViewSmallWindow } from "../../src/services/web-view-small-window.js";
import { Condition } from "../fixtures/condition.fixture.js";
import type { IPopUpWindow } from "../../src/interfaces/i-pop-up-window.js";
import type { IWebViewMouseEvent } from "../../src/interfaces/i-web-view-mouse-event.js";
import type { IWebViewPermissionRequest } from "../../src/interfaces/i-web-view-permission-request.js";
import type { IWebViewPointerEvent } from "../../src/interfaces/i-web-view-pointer-event.js";
import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import type { IWebViewResponseAnswer } from "../../src/interfaces/i-web-view-response-answer.js";
import { CrashedWebViewFrame } from "../fixtures/crashed-web-view-frame.fixture.js";
import { FakeFormPage } from "../fixtures/fake-form-page.fixture.js";
import { FakePopUpWindow } from "../fixtures/fake-pop-up-window.fixture.js";
import { FakeLinkPage } from "../fixtures/fake-link-page.fixture.js";
import { FakePreventableEvent } from "../fixtures/fake-preventable-event.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebView } from "../fixtures/fake-web-view.fixture.js";
import { FakeWebViewFilterCaller } from "../fixtures/fake-web-view-filter-caller.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";
import { FakeWebViewMenuFrame } from "../fixtures/fake-web-view-menu-frame.fixture.js";
import { FakeWebViewSession } from "../fixtures/fake-web-view-session.fixture.js";
import { FocusPathFixture } from "../fixtures/focus-path.fixture.js";
import { HeldPage } from "../fixtures/held-page.fixture.js";
import { SentDebuggerCommand } from "../fixtures/sent-debugger-command.fixture.js";
import { WebViewBoxRequestFixture } from "../fixtures/web-view-box-request.fixture.js";
import { WebViewMenuParamsFixture } from "../fixtures/web-view-menu-params.fixture.js";
import { WebViewSessionRecordFixture } from "../fixtures/web-view-session-record.fixture.js";

class FakeWaits {
  private readonly waits: Map<number, Set<() => void>> = new Map();

  public waitAsync(milliseconds: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const waits = this.waits.get(milliseconds) ?? new Set<() => void>();
      this.waits.set(milliseconds, waits);
      waits.add(resolve);
      signal.addEventListener("abort", () => {
        waits.delete(resolve);
        reject(new Error("The wait was aborted."));
      }, { once: true });
    });
  }

  public count(milliseconds: number): number {
    return this.waits.get(milliseconds)?.size ?? 0;
  }

  public elapse(milliseconds: number): void {
    const waits = this.waits.get(milliseconds) ?? new Set<() => void>();
    for (const resolve of [...waits]) {
      waits.delete(resolve);
      resolve();
    }
  }
}

class OpenWebViewHarness {
  public static readonly PARTITION: string = "persist:browser.workspace-1";

  public readonly view: FakeWebView = new FakeWebView(7, 3, OpenWebViewHarness.PARTITION);
  public readonly session: FakeWebViewSession;
  public readonly waits: FakeWaits = new FakeWaits();
  public readonly pressOrder: WebViewPressOrder = new WebViewPressOrder((t, signal) => this.waits.waitAsync(t, signal));
  public readonly filterCaller: FakeWebViewFilterCaller = new FakeWebViewFilterCaller();
  public readonly events: WebViewEvent[] = [];
  public readonly presses: string[] = [];
  public readonly shortcuts: string[] = [];
  public readonly inputs: string[] = [];
  public readonly dismissals: string[] = [];
  public readonly links: string[] = [];
  public readonly boxes: string[] = [];
  public readonly swipes: string[] = [];
  public readonly logs: string[] = [];
  public readonly answers: ((hasRun: boolean) => void)[] = [];
  public readonly popUps: IPopUpWindow[] = [];
  public readonly lost: Promise<void>;
  public readonly record: WebViewSessionRecordFixture = new WebViewSessionRecordFixture();
  public readonly open: OpenWebView;
  public readonly answersToBoxes: string[] = [];
  public onBoxAnswer: () => unknown = () => undefined;
  public time: number = 0;
  public ports: readonly number[] = [];
  public arePortsKnown: boolean = true;
  public windowTop: number | undefined = undefined;
  public privacy: WebViewPrivacy | null = null;
  public isLost: boolean = false;
  public isAnswerHeld: boolean = false;
  public isSwiping: boolean = true;
  public failsSwiping: boolean = false;
  public appearance: WindowAppearance | null = new WindowAppearance("#202020", "#303030", "#F0F0F0", 32);
  public askForFilesAsync: (request: WebViewFileRequest) => Promise<readonly string[]> = () => Promise.resolve([]);
  public readonly permissions: WebViewPermissionBook = new WebViewPermissionBook(null, "browser", t => this.logs.push(t), (origin, permissions) => this.open.endDevicesAsync(origin, permissions, () => this.sharing));
  public askSystemAsync: (permission: WebViewPermission) => Promise<boolean> = () => Promise.resolve(true);
  public sharing: readonly OpenWebView[] = [];
  public onInput: () => void = () => undefined;
  public onReport: (event: WebViewEvent) => void = () => undefined;

  public readonly smallWindow: WebViewSmallWindow = new WebViewSmallWindow(() => this.time);
  public onFindApp: () => Promise<void> = () => Promise.resolve();
  public readonly openedApps: string[] = [];
  public app: string | null = "Example Meetings";

  private markLost: () => void = () => undefined;

  public constructor(declaration: WebViewDeclaration, platform: string = "linux", saved: WebViewSavedSession | null = null, reportsRequestEnds: boolean = true,
    isKept: boolean = !Object.isNull(saved), sites: SiteGate = new SiteGate(), offersLocal: boolean = false, waitForPortsAsync: (() => Promise<void>) | null = null,
    takesLogins: boolean = !Object.isNull(waitForPortsAsync), certificateBook: WebViewCertificateBook | null = null) {
    this.session = new FakeWebViewSession(true, reportsRequestEnds);
    this.lost = new Promise(resolve => {
      this.markLost = () => {
        this.isLost = true;
        resolve();
      };
    });
    this.open = new OpenWebView(new WebViewInfo("1", "browser", WebViewPane.fromJson({ name: "browser.pane" }), "workspace-1"), 3, OpenWebViewHarness.PARTITION, this.session,
      new WebViewOriginCheck([], () => this.arePortsKnown ? new Set(this.ports) : null, true, !Object.isNull(waitForPortsAsync), waitForPortsAsync ?? undefined, takesLogins), declaration, t => this.report(t), t => this.shortcuts.includes(t.key), (t, answer) => this.press(t.key, answer), platform,
      (t, signal) => this.waits.waitAsync(t, signal), () => this.time, () => this.markLost(), (t, details) => {
        this.inputs.push(t);
        if (t === "Box" || t === "BoxEnded")
          this.boxes.push(`${t} ${JSON.stringify(details)}`);
        else if (t === "Swipe")
          this.swipes.push(String(details?.["action"]));
        else if (t === "Link")
          this.links.push(OpenWebViewHarness.describeLink(details?.["link"]));
        else if (!Object.isUndefined(details))
          this.dismissals.push(JSON.stringify(details["dismissal"]));
        this.onInput();
      }, new WebViewRefusedPage("Browser", () => this.appearance), t => this.logs.push(t), () => Object.isUndefined(this.windowTop) ? undefined : new WebViewPoint(20, this.windowTop),
      new WebViewFiltering("1", declaration.filter, this.filterCaller, t => this.logs.push(t)), null,
      new WebViewSessionKeeper(isKept ? this.record : null, saved, (t, signal) => this.waits.waitAsync(t, signal), isKept),
      new WebViewPrivacyGuard("1", () => this.privacy, (t, signal) => this.waits.waitAsync(t, signal), t => this.logs.push(t)),
      new WebViewPrintGuard("1", "key-1", (t, signal) => this.waits.waitAsync(t, signal), t => this.logs.push(t), true), t => this.popUps.push(t), this.pressOrder,
      t => this.askForFilesAsync(t), sites, this.permissions, t => this.askSystemAsync(t), offersLocal, () => this.readSwiping(), this.smallWindow, {
        findAppAsync: async () => {
          await this.onFindApp();
          return Object.isNull(this.app) ? null : new WebViewApp(this.app, "/Applications/Example.app");
        },
        openAsync: t => {
          this.openedApps.push(t);
          return Promise.resolve(true);
        }
      }, certificateBook, () => undefined);
  }

  public get contents(): FakeWebView["contents"] {
    return this.view.contents;
  }

  public askBox(): void {
    this.contents.askBox(new WebViewBoxRequestFixture(), (isAccepted, text) => {
      this.answersToBoxes.push(`${isAccepted} ${text}`);
      this.onBoxAnswer();
    });
  }

  public async startAsync(): Promise<OpenWebViewHarness> {
    Assert.isTrue(await this.open.bindAsync(this.view.contents));
    this.events.length = 0;
    return this;
  }

  private static describeLink(link: unknown): string {
    if (Object.isNull(link))
      return "none";
    const read = JsonReader.fromValue(link);
    const pointer = read.readNullableObject("pointer");
    const place = Object.isNull(pointer) ? String.empty : ` ${pointer.readNumber("x")} ${pointer.readNumber("y")}`;
    return `${read.readString("address").replace("https://example.com/", String.empty)}${place}`;
  }

  public describe(): string {
    return this.events.map(t => `${t.kind} ${JSON.stringify(t.details)}`).join("|");
  }

  private readSwiping(): boolean {
    if (this.failsSwiping)
      throw new Error("Only a Mac has this setting.");
    return this.isSwiping;
  }

  private report(event: WebViewEvent): void {
    this.events.push(event);
    this.onReport(event);
  }

  private press(key: string, answer: (hasRun: boolean) => void): void {
    this.presses.push(key);
    if (this.isAnswerHeld)
      this.answers.push(answer);
    else
      answer(true);
  }
}

class MouseCrossing {
  private static readonly METHOD: string = "Input.dispatchMouseEvent";
  private static readonly COMMANDS: Readonly<Record<IWebViewMouseEvent["type"], string>> = { mouseDown: "mousePressed", mouseUp: "mouseReleased", mouseMove: "mouseMoved" };

  private readonly harness: OpenWebViewHarness;
  private readonly type: IWebViewMouseEvent["type"];
  private readonly viewX: number;
  private readonly frameX: number;
  private readonly shift: number;

  public constructor(harness: OpenWebViewHarness, type: IWebViewMouseEvent["type"], hasMoved: boolean, frameX: number, shift: number) {
    this.harness = harness;
    this.type = type;
    this.viewX = hasMoved ? 230 : 200;
    this.frameX = frameX;
    this.shift = shift;
  }

  public async sendAsync(kinds: readonly string[]): Promise<void> {
    const { contents, pressOrder, open } = this.harness;
    if (kinds.includes("held")) {
      const answer = Promise.withResolvers<unknown>();
      pressOrder.noteWindow({ type: "mouseUp", button: "right", clickCount: 1, x: 5, y: 5 }, () => answer.promise);
      Assert.isTrue(contents.prevent("before-mouse-event", this.input(200, 70, 80)));
      answer.resolve([{ id: contents.id, x: this.viewX, y: 100 }]);
      await this.settleAsync();
    }
    if (kinds.includes("windows")) {
      pressOrder.noteWindow({ type: this.type, button: "left", clickCount: 1, x: 250, y: 160 }, () => Promise.withResolvers<unknown>().promise);
      open.deliverPress({ type: this.type, x: 50, y: 60, button: "left", clickCount: 1, modifiers: [] });
      await this.settleAsync();
    }
    if (kinds.includes("agents")) {
      contents.debugger.replies.set(MouseCrossing.METHOD, () => Promise.withResolvers<unknown>().promise);
      void open.sendAsync(1, MouseCrossing.METHOD, { type: MouseCrossing.COMMANDS[this.type], x: 1, y: 2, button: "left" }, 1000);
      await Condition.waitAsync(() => contents.debugger.methods().includes(MouseCrossing.METHOD));
    }
  }

  public isDropped(kind: string): boolean {
    const { contents } = this.harness;
    switch (kind) {
      case "held":
        return contents.prevent("before-mouse-event", this.input(this.viewX, 270 - this.viewX, 80, this.shift));
      case "windows":
        return contents.prevent("before-mouse-event", this.input(200, 50, 60, this.shift));
      case "agents":
        return contents.prevent("before-mouse-event", this.input(200, 1, 2));
      default:
        return contents.prevent("before-mouse-event", this.input(200, 10, 20));
    }
  }

  private input(viewX: number, x: number, y: number, shift: number = 0): IWebViewPointerEvent {
    return { type: this.type, button: "left", clickCount: 1, x: x - this.frameX, y, globalX: viewX + x + shift, globalY: 100 + y };
  }

  private settleAsync(): Promise<void> {
    return new Promise(resolve => {
      setImmediate(resolve);
    });
  }
}

@TestClass
export class OpenWebViewTests {
  private static readonly LOCAL_ADDRESSES: ReadonlyMap<string, readonly string[]> = new Map([
    ["example.com", ["93.184.216.34"]], ["intranet.example.com", ["192.168.1.21"]], ["here.example.com", ["127.0.0.1"]], ["link.example.com", ["169.254.1.1"]],
    ["both.example.com", ["93.184.216.34", "127.0.0.1"]], ["nas", ["192.168.1.20"]], ["printer.local", ["93.184.216.35"]], ["desk.local", ["::1"]]
  ]);
  private static readonly ROUTER: string = "http://192.168.1.1/";
  private static readonly CUT_PAGE: IWebViewRequest = { id: 1, url: "https://example.com/?a=1", resourceType: "mainFrame", method: "GET" };
  private static readonly FILE: string = "https://example.com/report.pdf";
  private static readonly PAGE: IWebViewPermissionRequest = { requestingUrl: "https://example.com/", isMainFrame: true };
  private static readonly FRAME: IWebViewPermissionRequest = { requestingUrl: "https://frame.test/", isMainFrame: false };
  private static readonly NOT_MOVED: string = "Web view 1 of browser stays in its window, since what it holds could not be read, or would be lost without a question.";
  private static readonly DECLARATION: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Page.captureScreenshot", parameters: { format: { values: ["png"] } } },
      { name: "Input.dispatchKeyEvent", parameters: { type: { required: true }, key: {}, code: {}, modifiers: {} } }
    ],
    events: ["Page.loadEventFired"]
  });
  private static readonly RUNTIME: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [{ name: "Runtime.enable", parameters: { maxScriptCacheSize: {} } }, { name: "Runtime.disable" }],
    events: ["Page.loadEventFired", "Runtime.executionContextCreated", "Runtime.consoleAPICalled"]
  });
  private static readonly NEW_WINDOWS: WebViewDeclaration = new WebViewDeclaration(OpenWebViewTests.DECLARATION.methods, OpenWebViewTests.DECLARATION.events, [], true);
  private static readonly KEYS: WebViewDeclaration = WebViewDeclaration.fromJson({
    ...OpenWebViewTests.DECLARATION.toJson(),
    keys: [{ name: "reload", keys: ["Mod+R"] }]
  });
  private static readonly HISTORY: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Input.dispatchMouseEvent", parameters: { type: { required: true }, x: {}, y: {}, button: {}, deltaX: {}, deltaY: {}, modifiers: {} } },
      { name: "Input.dispatchKeyEvent", parameters: { type: { required: true }, key: {}, code: {}, modifiers: {} } }
    ],
    history: true
  });
  private static readonly WATCHED: WebViewDeclaration = WebViewDeclaration.fromJson({
    ...OpenWebViewTests.DECLARATION.toJson(),
    watchedKeys: [{ name: "pan", keys: ["Space"] }]
  });
  private static readonly SITE_USE: WebViewDeclaration = WebViewDeclaration.fromJson({ ...OpenWebViewTests.DECLARATION.toJson(), privacy: { siteUse: true } });
  private static readonly TEXT: WebViewDeclaration = WebViewDeclaration.fromJson({ methods: [{ name: "Input.insertText", parameters: { text: { required: true } } }] });
  private static readonly TYPED_AND_CLICKED: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: ["Input.insertText", "Input.dispatchKeyEvent", "Input.dispatchMouseEvent"].map(name => ({
      name, parameters: Object.fromEntries(["text", "type", "key", "code", "x", "y", "button", "clickCount"].map(t => [t, {}]))
    }))
  });
  private static readonly FRAME_KEYS: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Input.dispatchKeyEvent", parameters: { type: {}, key: {}, code: {}, modifiers: {}, windowsVirtualKeyCode: {}, nativeVirtualKeyCode: {} } },
      { name: "Input.insertText", parameters: { text: { required: true } } }
    ]
  });
  private static readonly SCREENSHOT: string = "Page.captureScreenshot";
  private static readonly MOUSE: string = "Input.dispatchMouseEvent";
  private static readonly FOCUS_EMULATION: string = "Emulation.setFocusEmulationEnabled";
  private static readonly PAGE_CALLS: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Input.dispatchMouseEvent", parameters: { type: { required: true }, x: {}, y: {}, button: {} } },
      { name: "DOM.focus", parameters: { backendNodeId: {} } },
      { name: "Emulation.setFocusEmulationEnabled", parameters: { enabled: { required: true } } },
      { name: "Input.dispatchKeyEvent", parameters: { type: { required: true }, key: {}, code: {}, modifiers: {} } },
      { name: "Input.insertText", parameters: { text: { required: true } } },
      { name: "Input.dispatchTouchEvent", parameters: { type: { required: true }, touchPoints: {} } },
      { name: "Input.synthesizeTapGesture", parameters: { x: { required: true }, y: { required: true } } }
    ]
  });

  private static readonly PAGE_CALLS_AND_WINDOWS: WebViewDeclaration = new WebViewDeclaration(OpenWebViewTests.PAGE_CALLS.methods, OpenWebViewTests.PAGE_CALLS.events, [], true);
  private static readonly FILES: WebViewDeclaration = new WebViewDeclaration(OpenWebViewTests.PAGE_CALLS.methods, OpenWebViewTests.PAGE_CALLS.events, [], false, [], [], null, null, false, null, true);
  private static readonly CHOOSER: object = { frameId: "main", mode: "selectSingle", backendNodeId: 9 };
  private static readonly FILE_REFUSED: string = "RequestRefused {\"request\":\"fileChooser\",\"origin\":\"https://example.com\"}";
  private static readonly NAVIGATIONS: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Input.dispatchMouseEvent", parameters: { type: { required: true }, x: {}, y: {} } },
      { name: "Page.getFrameTree", parameters: {} }
    ],
    events: ["Page.frameNavigated", "Page.frameRequestedNavigation", "Page.frameStartedNavigating"]
  });
  private static readonly HELD_KEYS: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Input.dispatchMouseEvent", parameters: { type: { required: true }, x: {}, y: {} } },
      { name: "Input.dispatchKeyEvent", parameters: { type: { required: true }, key: {}, code: {}, text: {} } }
    ],
    events: ["Page.frameNavigated", "Page.frameRequestedNavigation", "Page.frameStartedNavigating"]
  });
  private static readonly POP_UPS: WebViewDeclaration = new WebViewDeclaration(OpenWebViewTests.PAGE_CALLS.methods, OpenWebViewTests.PAGE_CALLS.events, [], true, [], [], null, null, true);
  private static readonly LOADS: ReadonlyMap<string, (open: OpenWebView) => Promise<JsonObject | null>> = new Map([
    ["address", (t: OpenWebView) => t.navigateAsync("https://example.com/next")],
    ["back", (t: OpenWebView) => t.actAsync(WebViewAction.Back)],
    ["forward", (t: OpenWebView) => t.actAsync(WebViewAction.Forward)],
    ["reload", (t: OpenWebView) => t.actAsync(WebViewAction.Reload)]
  ]);
  private static readonly REQUESTED: string = "Page.frameRequestedNavigation";
  private static readonly STARTED: string = "Page.frameStartedNavigating";
  private static readonly NAVIGATED: string = "Page.frameNavigated";

  @TestMethod
  public async bindsItsPageWithoutLoadingItAndAttachesToTheProtocolWithItsDefaults(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const before = harness.open.contents;

    const isBound = await harness.open.bindAsync(harness.contents);

    Assert.isNull(before);
    Assert.isTrue(isBound);
    Assert.areEqual(String.empty, harness.contents.calls.join(","));
    Assert.areEqual("disable_non_proxied_udp", harness.contents.rtcPolicy);
    Assert.areEqual("1.3", harness.contents.debugger.versions.join(","));
    Assert.areEqual(JSON.stringify([
      { method: "Runtime.addBinding", params: { name: "noldovaNoteVideo", executionContextName: "noldova.prints" } },
      { method: "Page.enable", params: {} },
      { method: "Target.setAutoAttach", params: { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: "iframe" }, { type: "worker" }, { type: "service_worker" }] } },
      { method: "Page.setInterceptFileChooserDialog", params: { enabled: true } },
      { method: "Runtime.addBinding", params: { name: "noldovaNoteFile", executionContextName: "noldova.files" } }
    ]), JSON.stringify(harness.contents.debugger.sent.filter(t => t.method !== "Page.addScriptToEvaluateOnNewDocument")));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.enable", harness.contents.debugger.methods().slice(0, 4).join(","));
    Assert.areEqual(7, harness.open.contents?.id);
    Assert.areEqual(OpenWebViewHarness.PARTITION, harness.open.partition);
    Assert.areEqual(1, harness.open.zoom);
  }

  @TestMethod
  public async reportsARefusedPrintWithTheFrameThatAskedAndNoOtherLineOfTheConsole(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const message = "The print dialog stays closed: an agent controls this page, the page is out of sight, or this frame is from another site and nobody has pressed anything in it.";
    contents.url = "https://example.com/page";

    contents.emit("console-message", { message: "printed", frame: { origin: "https://example.com" } });
    contents.emit("console-message", { message, frame: { origin: "https://ads.example" } });
    contents.emit("console-message", { message, frame: null });
    await open.bindAsync(new FakeWebViewContents(8));
    contents.emit("console-message", { message, frame: { origin: "https://late.example" } });

    Assert.areEqual("https://ads.example,https://example.com", harness.events.filter(t => t.kind === WebViewEventKind.RequestRefused && t.details["request"] === "print")
      .map(t => String(t.details["origin"])).join(","));
  }

  @TestMethod
  public async asksForNoPageRightAfterAnAgentsInputAndSaysThatAVideoLeftWithACrash(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const note = (payload: string): void => harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteVideo", executionContextId: 1, payload });
    const heard = (): string => harness.events.filter(t => t.kind === WebViewEventKind.PictureInPicture).map(t => `${t.details["isOpen"]} ${t.details["isAskedBack"]}`).join("|");

    harness.time = 5000;
    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyUp", key: "a" }, 1000);
    harness.time = 5999;
    note("Entered");
    note("PlaysOn");
    const agents = heard();
    harness.time = 6000;
    note("Entered");
    note("PlaysOn");
    const waits = harness.waits.count(150);
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });

    Assert.areEqual("true false|false false", agents);
    Assert.areEqual(1, waits);
    Assert.areEqual("true false|false false|true false|false false", heard());
  }

  @TestMethod
  public async reportsARefusedPrintOfACrashedFrameWithThePagesOrigin(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents } = harness;
    contents.url = "https://example.com/page";

    contents.emit("console-message", {
      message: "The print dialog stays closed: an agent controls this page, the page is out of sight, or this frame is from another site and nobody has pressed anything in it.",
      frame: new CrashedWebViewFrame()
    });

    Assert.areEqual("https://example.com", harness.events.filter(t => t.kind === WebViewEventKind.RequestRefused && t.details["request"] === "print")
      .map(t => String(t.details["origin"])).join(","));
  }

  @TestMethod
  public async keepsTheNetworkDomainItsPrivacyGuardUsesFromTheModuleUntilTheModuleEnablesIt(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ methods: [{ name: "Network.enable" }, { name: "Network.disable" }], events: ["Network.requestWillBeSent"] });
    const harness = await new OpenWebViewHarness(declaration).startAsync();
    const { contents, open } = harness;
    const hear = (id: string): void => contents.debugger.receive("Network.requestWillBeSent", { id });
    harness.session.addresses.set("example.com", ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);

    const allows = await OpenWebViewTests.allowsAsync(open, { id: 1, url: "https://example.com/", webContentsId: 7, resourceType: "mainFrame" });
    hear("guard");
    const disabled = await open.sendAsync(1, "Network.disable", {}, 1000);
    const sentAfterDisable = contents.debugger.methods().filter(t => t === "Network.disable").length;
    await open.sendAsync(2, "Network.enable", {}, 1000);
    hear("module");
    await open.sendAsync(3, "Network.disable", {}, 1000);
    hear("guard again");
    contents.debugger.receive("Target.attachedToTarget", { sessionId: "frame-1" });
    await Condition.waitAsync(() => contents.debugger.framed.includes("frame-1 Runtime.runIfWaitingForDebugger"));
    contents.debugger.lose();
    harness.privacy = null;
    await OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.com/", webContentsId: 7, resourceType: "mainFrame" });
    await open.sendAsync(4, "Network.disable", {}, 1000);

    Assert.isTrue(allows);
    Assert.isNull(disabled.failure);
    Assert.areEqual(0, sentAfterDisable);
    Assert.areEqual("module", harness.events.filter(t => t.kind === WebViewEventKind.Protocol).map(t => JsonReader.fromValue(t.details).readObject("params").readString("id")).join(","));
    Assert.areEqual(1, contents.debugger.methods().filter(t => t === "Network.disable").length);
  }

  @TestMethod
  public async refusesAPublicPageWhenItsPermissionEndsWhilePrivacySettingsAreApplied(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const controls = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Network.setCookieControls", () => controls.promise);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);
    harness.open.setAllowedOrigins([], true);

    const request = OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://example.com/", resourceType: "mainFrame" });
    await Condition.waitAsync(() => harness.contents.debugger.methods().includes("Network.setCookieControls"));
    harness.open.setAllowedOrigins([]);
    harness.open.setAllowedOrigins([], true);
    controls.resolve({});

    Assert.isFalse(await request);
  }

  @TestMethod
  @TestData("mainFrame")
  @TestData("subFrame")
  @TestData("image")
  public async refusesANameOfTheLocalNetworkWithoutLookingItUp(resourceType: "mainFrame" | "subFrame" | "image"): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.session.addresses.set("printer.local", ["93.184.215.14"]);
    harness.open.setAllowedOrigins([], true);

    const allows = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://printer.local/", webContentsId: 7, resourceType });

    Assert.areEqual("false,", `${allows},${harness.session.lookedUp.join(",")}`);
    Assert.areEqual(resourceType === "mainFrame" ? "NavigationRefused {\"address\":\"https://printer.local/\",\"origin\":\"https://printer.local\",\"isRedirect\":false,\"fromPress\":false}" : String.empty,
      harness.describe().split("|").filter(t => t.startsWith("NavigationRefused ")).join("|"));
  }

  @TestMethod
  public async answersNoLoadReloadOrStepBackToANameItDoesNotLookUpAsUnreachable(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.contents.url = "https://printer.local/b";
    harness.contents.history = ["https://printer.local/a", "https://printer.local/b"];
    harness.contents.index = 1;

    const answers = [
      await harness.open.navigateAsync("https://printer.local/"),
      await harness.open.actAsync(WebViewAction.Reload),
      await harness.open.actAsync(WebViewAction.Back)
    ];

    const refused = { kind: "Refused", origin: "https://printer.local" };
    Assert.areEqual(JSON.stringify([refused, refused, refused]), JSON.stringify(answers));
    Assert.areEqual(String.empty, harness.session.lookedUp.join(","));
  }

  @TestMethod
  public async appliesThePrivacySettingsAgainToTheOpenPageWhenTheProtocolAttachesAgain(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const cookieControls = (): string => contents.debugger.sent.filter(t => t.method === "Network.setCookieControls")
      .map(t => String(Reflect.get(t.params, "enableThirdPartyCookieRestriction"))).join(",");
    harness.session.addresses.set("example.com", ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);
    await OpenWebViewTests.allowsAsync(open, { id: 1, url: "https://example.com/", webContentsId: 7, resourceType: "mainFrame" });
    contents.url = "https://example.com/";
    const before = cookieControls();

    contents.debugger.lose();
    await Condition.waitAsync(() => cookieControls() === "true,true");

    Assert.areEqual("true", before);
    Assert.areEqual("1.3,1.3", contents.debugger.versions.join(","));
    Assert.areEqual(2, contents.debugger.methods().filter(t => t === "Target.setAutoAttach").length);
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  public async givesThePageThatStaysItsPrivacySettingsBackWhenTheLoadStopsBeforeOrAfterItsRequestIsJudged(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const controls = (): string => contents.debugger.sent.filter(t => t.method === "Network.setCookieControls").map(t => String(Reflect.get(t.params, "enableThirdPartyCookieRestriction"))).join(",");
    const page = (id: number, name: string): IWebViewRequest => ({ id, url: `https://${name}/`, webContentsId: 7, resourceType: "mainFrame" });
    for (const name of ["example.com", "exempt.org"])
      harness.session.addresses.set(name, ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com", "https://exempt.org"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, ["exempt.org"]);
    await OpenWebViewTests.allowsAsync(open, page(1, "example.com"));
    contents.show("https://example.com/");

    await OpenWebViewTests.allowsAsync(open, page(2, "exempt.org"));
    const during = controls();
    contents.emit("did-stop-loading");
    const after = controls();
    const late = OpenWebViewTests.allowsAsync(open, page(3, "exempt.org"));
    contents.emit("did-stop-loading");
    await late;

    Assert.areEqual("true,false", during);
    Assert.areEqual("true,false,true", after);
    Assert.areEqual("true,false,true", controls());
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async keepsTheSettingsOfTheNewestPageWhenTheHostOfAnEarlierOneIsFoundLast(isStopped: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const lookup = Promise.withResolvers<string[]>();
    const page = (id: number, name: string): IWebViewRequest => ({ id, url: `https://${name}/`, webContentsId: 7, resourceType: "mainFrame" });
    harness.session.addresses.set("example.com", ["93.184.215.14"]);
    harness.session.lookups.set("exempt.org", lookup.promise);
    open.setAllowedOrigins(["https://example.com", "https://exempt.org"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, ["exempt.org"]);

    const earlier = OpenWebViewTests.allowsAsync(open, page(1, "exempt.org"));
    if (isStopped)
      contents.emit("did-stop-loading");
    contents.loading = true;
    await OpenWebViewTests.allowsAsync(open, page(2, "example.com"));
    const sent = contents.debugger.sent.length;
    lookup.resolve(["93.184.215.14"]);
    await earlier;

    Assert.areEqual(sent, contents.debugger.sent.length);
    Assert.isTrue(contents.debugger.methods().includes("Network.setCookieControls"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async runsNoOldScriptOnTheSameAddressOnceItsSettingsChangeThoughTheEngineNamesItLateOrRefusedToRemoveIt(isLate: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ methods: [{ name: "Network.enable" }] })).startAsync();
    const { contents, open } = harness;
    const { replies, sent } = contents.debugger;
    const page = { id: 1, url: "https://example.com/", webContentsId: 7, resourceType: "mainFrame" };
    const set = (script: string, sites: readonly string[]): void => {
      harness.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, sites, script);
    };
    const scripts = (from: number): string => sent.slice(from).filter(t => t.method === "Page.addScriptToEvaluateOnNewDocument")
      .map(t => /old;|new;/.exec(String(Reflect.get(t.params, "source")))?.[0] ?? "host").join(",");
    const renewals = (): number => harness.logs.filter(t => t.includes("starts its debugger session again")).length;
    let begun = 0;
    const detach = contents.debugger.detach.bind(contents.debugger);
    contents.debugger.detach = () => {
      begun = sent.length;
      detach();
    };
    replies.set("Page.addScriptToEvaluateOnNewDocument", params => String(Reflect.get(params, "source")).includes("old;") && isLate
      ? new Promise(() => undefined) : Promise.resolve({ identifier: "1" }));
    replies.set("Page.removeScriptToEvaluateOnNewDocument", () => Promise.reject(new Error("refused")));
    harness.session.addresses.set("example.com", ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com"]);
    const showAsync = async (id: number): Promise<number> => {
      const allowed = OpenWebViewTests.allowsAsync(open, { ...page, id });
      await OpenWebViewTests.drainAsync();
      harness.waits.elapse(500);
      await allowed;
      contents.show(page.url);
      await OpenWebViewTests.drainAsync();
      return renewals();
    };

    set("old;", []);
    const same = [await showAsync(1), await showAsync(2)].join(",");
    set("old;", ["example.com"]);
    const first = await showAsync(3);
    const second = await showAsync(4);
    const exempt = scripts(begun);
    set("new;", []);
    await showAsync(5);

    Assert.areEqual("0,0", same);
    Assert.areEqual(isLate ? "1,1" : "0,1", [first, second].join(","));
    Assert.areEqual("host,host,host,host,host|host,host,host,host,host,new;", [exempt, scripts(begun)].join("|"));
  }

  @TestMethod
  @TestData("named")
  @TestData("stopped")
  @TestData("replaced")
  public async waitsForTheNameOfAnOldScriptAndRemovesItWithoutStartingTheSessionAgain(end: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const { replies, sent } = contents.debugger;
    const named = Promise.withResolvers<unknown>();
    const set = (sites: readonly string[]): void => {
      harness.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, sites, "old;");
    };
    const page = (id: number, name: string): IWebViewRequest => ({ id, url: `https://${name}/`, webContentsId: 7, resourceType: "mainFrame" });
    const removed = (): string => sent.filter(t => t.method === "Page.removeScriptToEvaluateOnNewDocument").map(t => String(Reflect.get(t.params, "identifier"))).join(",");
    for (const name of ["example.com", "example.net"])
      harness.session.addresses.set(name, ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com", "https://example.net"]);
    set([]);
    replies.set("Page.addScriptToEvaluateOnNewDocument", () => named.promise);
    await OpenWebViewTests.allowsAsync(open, page(1, "example.com"));

    set(["example.com"]);
    const answers: boolean[] = [];
    const asked = OpenWebViewTests.allowsAsync(open, page(2, "example.com")).then(t => answers.push(t));
    await OpenWebViewTests.drainAsync();
    const waiting = `${answers.length},${harness.waits.count(500)}`;
    if (end === "stopped")
      contents.emit("did-stop-loading");
    if (end === "replaced")
      await OpenWebViewTests.allowsAsync(open, page(3, "example.net"));
    named.resolve({ identifier: "7" });
    await asked;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("0,1", waiting);
    Assert.areEqual("true", answers.join(","));
    Assert.areEqual(0, harness.waits.count(500));
    Assert.areEqual("7", removed());
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async keepsTheLoadsOwnSettingsWhenItStartsTheSessionAgainWhileAnotherSiteIsShown(isShownExempt: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const { replies, sent } = contents.debugger;
    const set = (exempt: string): void => {
      harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, [exempt], "marked;");
    };
    let begun = 0;
    contents.debugger.on("detach", () => {
      begun = sent.length;
    });
    replies.set("Page.addScriptToEvaluateOnNewDocument", () => Promise.resolve({ identifier: "1" }));
    replies.set("Page.removeScriptToEvaluateOnNewDocument", () => Promise.reject(new Error("refused")));
    for (const name of ["example.com", "example.net"])
      harness.session.addresses.set(name, ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com", "https://example.net"]);
    const askAsync = async (id: number, name: string): Promise<void> => {
      await OpenWebViewTests.allowsAsync(open, { id, url: `https://${name}/`, webContentsId: 7, resourceType: "mainFrame" });
      await OpenWebViewTests.drainAsync();
    };

    set("example.net");
    await askAsync(1, "example.com");
    contents.show("https://example.com/");
    await askAsync(2, "example.net");
    contents.show("https://example.net/");
    if (!isShownExempt)
      set("example.com");
    const before = begun;
    await askAsync(3, "example.com");
    contents.show("https://example.com/");
    await OpenWebViewTests.drainAsync();

    const renewed = sent.slice(begun);
    const cookies = renewed.filter(t => t.method === "Network.setCookieControls").map(t => String(Reflect.get(t.params, "enableThirdPartyCookieRestriction"))).join(",");
    const scripts = renewed.filter(t => String(Reflect.get(t.params, "source")).includes("marked;")).length;
    Assert.areEqual(0, before);
    Assert.isTrue(begun > 0);
    Assert.areEqual(isShownExempt ? "true 1" : " 0", `${cookies} ${scripts}`);
  }

  @TestMethod
  @TestData("aborted")
  @TestData("downloaded")
  @TestData("empty")
  public async givesThePageThatStaysItsPrivacySettingsBackAsSoonAsALoadEndsWithoutAPageThoughItStillLoadsItself(end: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const controls = (): string => contents.debugger.sent.filter(t => t.method === "Network.setCookieControls").map(t => String(Reflect.get(t.params, "enableThirdPartyCookieRestriction"))).join(",");
    const page = (id: number, name: string): IWebViewRequest => ({ id, url: `https://${name}/`, webContentsId: 7, resourceType: "mainFrame" });
    for (const name of ["example.com", "exempt.org"])
      harness.session.addresses.set(name, ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com", "https://exempt.org"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, ["exempt.org"]);
    await OpenWebViewTests.allowsAsync(open, page(1, "example.com"));
    contents.show("https://example.com/");
    contents.loading = true;
    const exempt = page(3, "exempt.org");
    const endLoad = async (request: IWebViewRequest): Promise<void> => {
      if (end === "aborted")
        open.noteRequestEnd(request.id, true);
      if (end === "downloaded")
        open.noteDownload(request.url);
      if (end === "empty")
        await open.allowsResponseAsync({ ...request, statusCode: 204 });
    };

    await OpenWebViewTests.allowsAsync(open, exempt);
    if (end === "downloaded")
      await open.allowsResponseAsync({ ...exempt, statusCode: 200 });
    open.noteRequestEnd(exempt.id, false);
    await endLoad(page(2, "example.com"));
    const during = controls();
    await endLoad(exempt);
    const after = controls();

    Assert.areEqual("true,false", during);
    Assert.areEqual("true,false,true", after);
  }

  @TestMethod
  public async keepsThePrivacySettingsOfAnAnsweredLoadThatIsGivenUpUntilTheEngineStopsLoading(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    for (const name of ["example.com", "exempt.org"])
      harness.session.addresses.set(name, ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com", "https://exempt.org"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, ["exempt.org"]);
    await OpenWebViewTests.allowsAsync(open, { id: 1, url: "https://example.com/", webContentsId: 7, resourceType: "mainFrame" });
    contents.show("https://example.com/");
    contents.loading = true;
    const exempt: IWebViewRequest = { id: 2, url: "https://exempt.org/", webContentsId: 7, resourceType: "mainFrame" };

    await OpenWebViewTests.allowsAsync(open, exempt);
    await open.allowsResponseAsync({ ...exempt, statusCode: 200 });
    open.noteRequestEnd(exempt.id, true);
    await OpenWebViewTests.drainAsync();
    const during = OpenWebViewTests.readCookieControls(contents);
    contents.emit("did-stop-loading");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("true,false|true,false,true", [during, OpenWebViewTests.readCookieControls(contents)].join("|"));
  }

  @TestMethod
  public async givesAPageThatNeedsNoRequestItsOwnPrivacySettingsOnceItStopsLoading(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    for (const name of ["example.com", "exempt.org"])
      harness.session.addresses.set(name, ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com", "https://exempt.org"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, ["exempt.org"]);
    for (const [index, name] of ["example.com", "exempt.org"].entries()) {
      await OpenWebViewTests.allowsAsync(open, { id: index + 1, url: `https://${name}/`, webContentsId: 7, resourceType: "mainFrame" });
      contents.show(`https://${name}/`);
      contents.emit("did-stop-loading");
      await OpenWebViewTests.drainAsync();
    }
    const before = OpenWebViewTests.readCookieControls(contents);

    contents.show("about:blank");
    contents.emit("did-stop-loading");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("true,false|true,false,true", [before, OpenWebViewTests.readCookieControls(contents)].join("|"));
  }

  @TestMethod
  public async attachesAgainBeforeTheFirstPageHasAnAddressThoughItsProfileHasAScript(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const adds = (): number => contents.debugger.sent.filter(t => String(Reflect.get(t.params, "source")).includes("void 0;")).length;
    contents.url = String.empty;
    contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => Promise.resolve({ identifier: "script-1" }));
    harness.session.addresses.set("example.com", ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com"]);
    harness.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, [], "void 0;");

    contents.debugger.lose();
    await Condition.waitAsync(() => contents.debugger.methods().filter(t => t === "Page.setInterceptFileChooserDialog").length === 2);
    await new Promise<void>(resolve => setImmediate(resolve));
    const before = adds();
    await OpenWebViewTests.allowsAsync(open, { id: 1, url: "https://example.com/", webContentsId: 7, resourceType: "mainFrame" });

    Assert.areEqual(0, before);
    Assert.areEqual(1, adds());
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  public async appliesNoPrivacySettingsWhenItsViewClosesBeforeTheProtocolHasAttachedAgain(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    const enabled = Promise.withResolvers<unknown>();
    harness.session.addresses.set("example.com", ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);
    await OpenWebViewTests.allowsAsync(open, { id: 1, url: "https://example.com/", webContentsId: 7, resourceType: "mainFrame" });
    contents.url = "https://example.com/";
    contents.debugger.replies.set("Page.enable", () => enabled.promise);

    contents.debugger.lose();
    open.close();
    enabled.resolve({});
    await Condition.waitAsync(() => contents.debugger.methods().filter(t => t === "Page.setInterceptFileChooserDialog").length === 2);
    await new Promise<void>(resolve => setImmediate(resolve));

    Assert.areEqual(1, contents.debugger.methods().filter(t => t === "Network.setCookieControls").length);
    Assert.isFalse(harness.isLost);
    Assert.isNull(open.contents);
  }

  @TestMethod
  public async reportsTheViewLostWhenItsPageCantTakeTheProtocol(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.contents.debugger.isRefusingAttach = true;

    const isBound = await harness.open.bindAsync(harness.contents);

    Assert.isFalse(isBound);
    await harness.lost;
  }

  @TestMethod
  public async bindsTheSamePageOnceAndNothingAfterItCloses(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const later = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);

    const again = await harness.open.bindAsync(harness.contents);
    harness.open.close();
    const afterClose = await harness.open.bindAsync(later.contents);

    Assert.areEqual("true,false", [again, afterClose].join(","));
    Assert.areEqual("1.3", harness.contents.debugger.versions.join(","));
    Assert.areEqual(0, later.contents.debugger.versions.length);
    Assert.isNull(harness.open.contents);
  }

  @TestMethod
  @TestData("about:blank", "https://example.com/1", "https://example.com/1", false)
  @TestData("about:blank,https://example.com/1", "https://example.com/2", "https://example.com/1,https://example.com/2", true)
  @TestData("https://example.com/1,about:blank", "https://example.com/2", "https://example.com/1,about:blank,https://example.com/2", true)
  @TestData("https://example.com/1", "https://example.com/2", "https://example.com/1,https://example.com/2", true)
  public async takesTheEmptyPageAViewStartsAtOutOfItsHistoryOnceAPageShows(before: string, url: string, after: string, canGoBack: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents } = harness;
    contents.history = before.split(",");
    contents.index = contents.history.length - 1;
    contents.emit("did-stop-loading");

    contents.show(url);

    Assert.areEqual(after, contents.history.join(","));
    Assert.areEqual(1, harness.describe().split("|").filter(t => t.startsWith("State ") && t.includes(url) && t.includes(`"canGoBack":${canGoBack}`)).length);
  }

  @TestMethod
  @TestData("about:blank,https://example.com/1", "https://example.com/1", false)
  @TestData("about:blank,https://example.com/1,https://example.com/2", "https://example.com/1,https://example.com/2", true)
  public async takesTheEmptyStartOutOfTheHistoryOfAGuestThatAlreadyShowsItsFirstPageBeforeItsFirstState(before: string, after: string, canGoForward: boolean): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const { contents } = harness;
    contents.show("https://example.com/1", "One");
    contents.history = before.split(",");
    contents.index = 1;

    await harness.open.bindAsync(contents);

    Assert.areEqual(after, contents.history.join(","));
    Assert.areEqual(0, contents.index);
    Assert.areEqual(
      `State {"address":"https://example.com/1","title":"One","isLoading":false,"canGoBack":false,"canGoForward":${canGoForward}}`,
      harness.describe().split("|").filter(t => t.startsWith("State ")).join("|"));
  }

  @TestMethod
  public async reportsTheStateOfAGuestItBindsOnlyWhenItIsAlreadyAtAPageOnceAndThenOnlyItsChangesWithoutALogLine(): Promise<void> {
    const blank = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const empty = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const shown = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    empty.contents.show("about:blank");
    shown.contents.show("https://example.com/one", "One");

    await blank.open.bindAsync(blank.contents);
    await empty.open.bindAsync(empty.contents);
    await shown.open.bindAsync(shown.contents);
    shown.contents.emit("did-stop-loading");
    shown.contents.show("https://example.com/two", "Two");

    Assert.areEqual(String.empty, blank.describe() + empty.describe());
    Assert.areEqual(JSON.stringify([
      "State {\"address\":\"https://example.com/one\",\"title\":\"One\",\"isLoading\":false,\"canGoBack\":false,\"canGoForward\":false}",
      "State {\"address\":\"https://example.com/two\",\"title\":\"Two\",\"isLoading\":false,\"canGoBack\":true,\"canGoForward\":false}"
    ]), JSON.stringify(shown.describe().split("|").filter(t => t.startsWith("State "))));
    Assert.areEqual(0, blank.logs.length + empty.logs.length + shown.logs.length);
  }

  @TestMethod
  @TestData(false, "about:blank true")
  @TestData(true, "about:blank false,about:blank true")
  public async saysThatItsFirstAddressLoadsAlsoWhenTheViewWasBoundWhileItsEmptyPageStillLoaded(isEmptyPageLoaded: boolean, expected: string): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const { contents, open } = harness;
    const start = (url: string): void => contents.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
    open.setAllowedOrigins(["https://example.com"]);
    contents.url = "about:blank";
    contents.loading = true;

    await open.bindAsync(contents);
    start("about:blank");
    if (isEmptyPageLoaded) {
      contents.loading = false;
      contents.emit("did-stop-loading");
    }
    await open.navigateAsync("https://example.com/slow");
    contents.loading = true;
    if (isEmptyPageLoaded)
      contents.emit("did-start-loading");
    start("https://example.com/slow");
    start("https://example.com/slow");

    Assert.areEqual(expected, harness.events.filter(t => t.kind === WebViewEventKind.State).map(t => `${t.details["address"]} ${t.details["isLoading"]}`).join(","));
  }

  @TestMethod
  public async answersADeclaredCommandWithTheEnginesReply(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.debugger.replies.set(OpenWebViewTests.SCREENSHOT, () => Promise.resolve({ data: "AA==", size: { width: 2 } }));

    const answer = await harness.open.sendAsync(4, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);

    Assert.areEqual("4 {\"data\":\"AA==\",\"size\":{\"width\":2}} none", OpenWebViewTests.describe(answer));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async refusesAReplyThatIsNotAJsonObjectAllTheWayDown(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const replies: unknown[] = [[1, 2], "text", { size: { width: Number.NaN } }, { taken: new Date(0) }];

    const answers: string[] = [];
    for (const reply of replies) {
      harness.contents.debugger.replies.set(OpenWebViewTests.SCREENSHOT, () => Promise.resolve(reply));
      const answer = await harness.open.sendAsync(5, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);
      answers.push(`${OpenWebViewTests.describe(answer)} ${answer.failure?.message ?? String.empty}`);
    }

    Assert.areEqual(Array.from({ length: 4 }, () => "5 null Protocol The engine's reply is not an object.").join("|"), answers.join("|"));
  }

  @TestMethod
  public async refusesACommandTheDeclarationDoesntAllowWithoutSendingIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const answers = [
      await harness.open.sendAsync(1, "Runtime.evaluate", { expression: "1" }, 1000),
      await harness.open.sendAsync(2, OpenWebViewTests.SCREENSHOT, { format: "jpeg" }, 1000)
    ];

    Assert.areEqual("1 null NotAllowed|2 null NotAllowed", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.enable,Target.setAutoAttach,Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument", harness.contents.debugger.methods().join(","));
  }

  @TestMethod
  public async sendsARelayedKeyStraightToItsPageAndNotThroughTheProtocol(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const answers = [
      await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", modifiers: 9 }, 1000),
      await harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", modifiers: 9 }, 1000)
    ];

    Assert.areEqual("1 {} none|2 {} none", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual(JSON.stringify([{ type: "keyDown", keyCode: "Left", modifiers: ["alt", "shift"] }, { type: "keyUp", keyCode: "Left", modifiers: ["alt", "shift"] }]),
      JSON.stringify(harness.contents.inputs));
    Assert.isFalse(harness.contents.debugger.methods().includes("Input.dispatchKeyEvent"));
  }

  @TestMethod
  @TestData({ type: "keyDown", key: "Enter", code: "Enter", text: "\r" }, "keyDown,char")
  @TestData({ type: "keyUp", key: "Enter", code: "Enter" }, "keyUp")
  public async answersARelayedKeyOnlyOnceThePageThatKeepsItsFocusHandledIt(params: JsonObject, inputs: string): Promise<void> {
    const harness = await OpenWebViewTests.startHeldAsync();
    const handled = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Input.dispatchKeyEvent", () => handled.promise);
    let isAnswered = false;

    const answering = harness.open.sendAsync(2, "Input.dispatchKeyEvent", params, 1000).finally(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    const beforeThePageHandledIt = isAnswered;
    handled.resolve({});
    const answer = await answering;

    Assert.isFalse(beforeThePageHandledIt);
    Assert.areEqual("2 {} none", OpenWebViewTests.describe(answer));
    Assert.areEqual(inputs, harness.contents.inputs.map(t => t.type).join(","));
    Assert.areEqual(JSON.stringify([{ type: "char", isSystemKey: true }]), OpenWebViewTests.silentKeys(harness));
  }

  @TestMethod
  public async asksThePageNothingAfterAPressWithoutTextOrWhileTheHostDoesntHoldItsFocus(): Promise<void> {
    const harness = await OpenWebViewTests.startHeldAsync();
    const press = { type: "rawKeyDown", key: "a", code: "KeyA" };
    const release = { type: "keyUp", key: "a", code: "KeyA" };

    const pressed = await harness.open.sendAsync(2, "Input.dispatchKeyEvent", press, 1000);
    harness.open.releaseFocus();
    const released = await harness.open.sendAsync(3, "Input.dispatchKeyEvent", release, 1000);

    Assert.areEqual("2 {} none|3 {} none", [pressed, released].map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual("keyDown,keyUp", harness.contents.inputs.map(t => t.type).join(","));
    Assert.areEqual("[]", OpenWebViewTests.silentKeys(harness));
  }

  @TestMethod
  public async answersARelayedKeyWhenItsPageAsksForItsNextDocumentOrCantSayThatItHandledIt(): Promise<void> {
    const harness = await OpenWebViewTests.startHeldAsync();
    const release = { type: "keyUp", key: "Enter", code: "Enter" };
    harness.contents.debugger.replies.set("Input.dispatchKeyEvent", () => Promise.reject(new Error("Internal error")));
    const failed = await harness.open.sendAsync(2, "Input.dispatchKeyEvent", release, 1000);
    harness.contents.debugger.replies.set("Input.dispatchKeyEvent", () => new Promise(() => undefined));

    const leaving = harness.open.sendAsync(3, "Input.dispatchKeyEvent", release, 1000);
    harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "formSubmissionGet", url: "https://example.com/next", disposition: "currentTab" });
    const left = await leaving;

    Assert.areEqual("2 {} none|3 {} none", [failed, left].map(t => OpenWebViewTests.describe(t)).join("|"));
  }

  @TestMethod
  public async endsARelayedKeyThatItsPageNeverHandlesAtTheCallsOwnLimit(): Promise<void> {
    const harness = await OpenWebViewTests.startHeldAsync();
    harness.contents.debugger.replies.set("Input.dispatchKeyEvent", () => new Promise(() => undefined));

    const answering = harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" }, 2500);
    await OpenWebViewTests.drainAsync();
    harness.waits.elapse(2500);

    Assert.areEqual("2 null TimedOut", OpenWebViewTests.describe(await answering));
  }

  @TestMethod
  public async typesRelayedTextStraightIntoItsPageAndRefusesAValueThatIsNoText(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.TEXT).startAsync();

    const answer = await harness.open.sendAsync(3, "Input.insertText", { text: "héllo" }, 1000);
    const refused = await harness.open.sendAsync(4, "Input.insertText", { text: 7 }, 1000);

    Assert.areEqual("3 {} none", OpenWebViewTests.describe(answer));
    Assert.areEqual("4 null Protocol The text input names no text.", `${OpenWebViewTests.describe(refused)} ${refused.failure?.message ?? String.empty}`);
    Assert.areEqual("héllo", harness.contents.texts.join("|"));
    Assert.isFalse(harness.contents.debugger.methods().includes("Input.insertText"));
  }

  @TestMethod
  public async refusesAKeyWhoseNumberPastesWhateverItsName(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.FRAME_KEYS).startAsync();

    const answer = await harness.open.sendAsync(8, "Input.dispatchKeyEvent", { type: "keyDown", key: "z", windowsVirtualKeyCode: 86, modifiers: 2 }, 1000);

    Assert.areEqual("8 null ClipboardRefused", OpenWebViewTests.describe(answer));
    Assert.areEqual(0, harness.contents.inputs.length);
  }

  @TestMethod
  public async sendsARelayedKeyAndTextInTurnToTheFrameOfAnotherSiteThatHoldsThePagesFocus(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.FRAME_KEYS).startAsync();
    const { debugger: target } = harness.contents;
    target.receive("Target.attachedToTarget", { sessionId: "frame-1", targetInfo: { type: "iframe", targetId: "a" } });
    FocusPathFixture.install(target, [{ nodeName: "IFRAME", frameId: "a" }]);

    const answers = await Promise.all([
      harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "k", code: "KeyK", nativeVirtualKeyCode: 40 }, 1000),
      harness.open.sendAsync(2, "Input.insertText", { text: 7 }, 1000),
      harness.open.sendAsync(3, "Input.dispatchKeyEvent", { type: "keyUp", code: "KeyK" }, 1000),
      harness.open.sendAsync(4, "Input.insertText", { text: "héllo" }, 1000)
    ]);

    Assert.areEqual("1 {} none|2 null Protocol|3 null Protocol|4 {} none", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual("frame-1 Input.dispatchKeyEvent,frame-1 Input.insertText", target.framed.filter(t => t.includes(" Input.")).join(","));
    Assert.areEqual(JSON.stringify([{ type: "rawKeyDown", key: "k", code: "KeyK" }, { text: "héllo" }]),
      JSON.stringify(target.sent.filter(t => t.method.startsWith("Input.")).map(t => t.params)));
    Assert.areEqual("0 0", `${harness.contents.inputs.length} ${harness.contents.texts.length}`);
  }

  @TestMethod
  public async sendsARelayedKeyAndTextToThePageItselfWhileItsFocusIsInNoFrameOfAnotherSiteAndAfterThatFrameIsGone(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.FRAME_KEYS).startAsync();
    const { debugger: target } = harness.contents;
    target.receive("Target.attachedToTarget", { sessionId: "frame-1", targetInfo: { type: "iframe", targetId: "a" } });
    FocusPathFixture.install(target, []);

    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "k", code: "KeyK" }, 1000);
    await harness.open.sendAsync(2, "Input.insertText", { text: "a" }, 1000);
    target.receive("Target.detachedFromTarget", { sessionId: "frame-1" });
    target.sent.splice(0);
    await harness.open.sendAsync(3, "Input.insertText", { text: "b" }, 1000);

    Assert.areEqual("1 a,b", `${harness.contents.inputs.length} ${harness.contents.texts.join(",")}`);
    Assert.isFalse(target.methods().includes("Page.getFrameTree"));
    Assert.isFalse(target.framed.some(t => t.includes(" Input.")));
  }

  @TestMethod
  public async failsARelayedKeyItsPageCantTakeWithoutSendingAnything(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const answers = [
      await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", code: "KeyA" }, 1000),
      await harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "mouseMoved", key: "a" }, 1000)
    ];

    Assert.areEqual(Array.from({ length: 2 }, (_, t) => `${t + 1} null Protocol The key event names no key, or a type the page's input doesn't take.`).join("|"),
      answers.map(t => `${OpenWebViewTests.describe(t)} ${t.failure?.message ?? String.empty}`).join("|"));
    Assert.areEqual(0, harness.contents.inputs.length);
  }

  @TestMethod
  public async endsACommandTheEngineDoesntAnswerInTime(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.debugger.replies.set(OpenWebViewTests.SCREENSHOT, () => new Promise(() => undefined));

    const answering = harness.open.sendAsync(6, OpenWebViewTests.SCREENSHOT, { format: "png" }, 2500);
    harness.waits.elapse(2500);

    Assert.areEqual("6 null TimedOut", OpenWebViewTests.describe(await answering));
  }

  @TestMethod
  public async refusesTheRelaysInputAtOnceWhileThePersonHasPausedThePageAndSendsNoneOfItLater(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.FRAME_KEYS);
    const { debugger: target } = harness.contents;
    harness.open.watchPause(true);
    target.replies.set("Debugger.enable", () => Promise.resolve().then(() => target.receive("Debugger.paused", {})));

    const refused = await harness.open.sendAsync(1, "Input.insertText", { text: "a" }, 1000);
    const key = await harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "k", code: "KeyK" }, 1000);
    target.replies.delete("Debugger.enable");
    await OpenWebViewTests.drainAsync();
    const inputs = harness.contents.texts.length + harness.contents.inputs.length;
    const taken = await harness.open.sendAsync(3, "Input.insertText", { text: "b" }, 1000);

    Assert.areEqual("1 null PagePaused|2 null PagePaused|3 {} none", [refused, key, taken].map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual("The person has paused the page in the developer tools, so nothing was sent. Try again once they let it go on.", refused.failure?.message);
    Assert.areEqual("0 b", `${inputs} ${harness.contents.texts.join(",")}`);
  }

  @TestMethod
  public async endsTheRelaysRunningInputWhenThePersonPausesThePageAndDropsWhatWaitsBehindIt(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.FRAME_KEYS);
    const { debugger: target } = harness.contents;
    harness.open.watchPause(true);
    target.receive("Target.attachedToTarget", { sessionId: "frame-1", targetInfo: { type: "iframe", targetId: "a" } });
    FocusPathFixture.install(target, [{ nodeName: "IFRAME", frameId: "a" }]);
    const held = Promise.withResolvers<unknown>();
    target.replies.set("Input.insertText", () => held.promise);

    const answering = [1, 2].map(t => harness.open.sendAsync(t, "Input.insertText", { text: `${t}` }, 1000));
    await Condition.waitAsync(() => target.framed.includes("frame-1 Input.insertText"));
    target.receive("Debugger.paused", {}, "frame-1");
    const answers = await Promise.all(answering);
    held.resolve({});
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1 null PagePaused|2 null PagePaused", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.isTrue(answers[0]?.failure?.message?.includes("may already have reached the page") === true);
    Assert.isTrue(answers[1]?.failure?.message?.includes("nothing was sent") === true);
    Assert.areEqual(1, target.framed.filter(t => t === "frame-1 Input.insertText").length);
  }

  @TestMethod
  @TestData("Input.insertText", { text: "a" })
  @TestData("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "k", code: "KeyK" })
  @TestData("Input.dispatchMouseEvent", { type: "mousePressed", x: 1, y: 2, button: "left", clickCount: 1 })
  public async asksThePageBeforeAndAfterEachInputWhileItsToolsAreOpenAndTellsWhatWasSentBeforeAPause(method: string, params: JsonObject): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.TYPED_AND_CLICKED);
    const { debugger: target } = harness.contents;
    harness.open.watchPause(true);
    const asked: PromiseWithResolvers<unknown>[] = [];
    target.replies.set("Runtime.evaluate", () => {
      const question = Promise.withResolvers<unknown>();
      asked.push(question);
      return question.promise;
    });
    const countSent = (): number => harness.contents.texts.length + harness.contents.inputs.length
      + target.methods().filter(t => t === "Input.dispatchMouseEvent").length;

    const first = harness.open.sendAsync(1, method, params, 1000);
    target.receive("Debugger.paused", {});
    asked[0]?.resolve({});
    const unsent = await first;
    await OpenWebViewTests.drainAsync();
    const before = countSent();
    const second = harness.open.sendAsync(2, method, params, 1000);
    asked[1]?.resolve({});
    await Condition.waitAsync(() => asked.length === 3);
    const between = countSent();
    target.receive("Debugger.paused", {});
    asked[2]?.resolve({});
    const sent = await second;

    Assert.areEqual("1 null PagePaused|2 null PagePaused", [unsent, sent].map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.isTrue(unsent.failure?.message?.includes("nothing was sent") === true);
    Assert.isTrue(sent.failure?.message?.includes("may already have reached the page") === true);
    Assert.areEqual("0 1", `${before} ${between}`);
  }

  @TestMethod
  public async refusesInputThatWaitedForThePageToAttachWhileThePersonPausedIt(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.FRAME_KEYS);
    const { debugger: target } = harness.contents;
    harness.open.watchPause(true);
    const enabled = Promise.withResolvers<unknown>();
    target.replies.set("Page.enable", () => enabled.promise);
    target.lose();

    const answering = harness.open.sendAsync(1, "Input.insertText", { text: "a" }, 1000);
    target.replies.set("Debugger.enable", () => Promise.resolve().then(() => target.receive("Debugger.paused", {})));
    enabled.resolve({});

    Assert.areEqual("1 null PagePaused", OpenWebViewTests.describe(await answering));
    Assert.areEqual(0, harness.contents.texts.length);
  }

  @TestMethod
  public async endsInputThatWaitsForThePageToAttachWhenAFrameIsPausedAndGoesOnInTheMeantime(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.FRAME_KEYS);
    const { debugger: target } = harness.contents;
    harness.open.watchPause(true);
    const enabled = Promise.withResolvers<unknown>();
    target.replies.set("Page.enable", () => enabled.promise);
    target.lose();

    const answering = harness.open.sendAsync(1, "Input.insertText", { text: "a" }, 1000);
    target.receive("Target.attachedToTarget", { sessionId: "frame-1", targetInfo: { type: "iframe", targetId: "a" } });
    target.receive("Debugger.paused", {}, "frame-1");
    target.receive("Debugger.resumed", {}, "frame-1");
    enabled.resolve({});
    const answer = await answering;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1 null PagePaused", OpenWebViewTests.describe(answer));
    Assert.isTrue(answer.failure?.message?.includes("nothing was sent") === true);
    Assert.areEqual(0, harness.contents.texts.length);
  }

  @TestMethod
  @TestData("Input.dispatchMouseEvent", { type: "mousePressed", x: 1, y: 1 }, true)
  @TestData("Input.dispatchMouseEvent", { type: "mousePressed", x: 1, y: 1 }, false)
  @TestData("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 1, y: 1 }] }, true)
  @TestData("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 1, y: 1 }] }, false)
  public async sendsNoClickOrTouchThatWaitedForThePagesFocusWhenThePageWasPaused(method: string, params: JsonObject, goesOnFirst: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const { debugger: target } = harness.contents;
    harness.open.watchPause(true);
    const held = Promise.withResolvers<unknown>();
    target.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => held.promise);
    target.sent.splice(0);

    const answering = harness.open.sendAsync(2, method, params, 1000);
    await Condition.waitAsync(() => target.methods().includes(OpenWebViewTests.FOCUS_EMULATION));
    target.receive("Debugger.paused", {});
    const answer = await answering;
    if (goesOnFirst)
      target.receive("Debugger.resumed", {});
    held.resolve({});
    await OpenWebViewTests.drainAsync();
    target.receive("Debugger.resumed", {});
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("2 null PagePaused", OpenWebViewTests.describe(answer));
    Assert.isTrue(answer.failure?.message?.includes("nothing was sent") === true);
    Assert.isFalse(target.methods().includes(method));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async dropsTheRelaysKeyHeldForAShortcutsAnswerWhenThePageIsPausedAndKeepsThePersons(goesOnFirst: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync();
    const { contents } = harness;

    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 1000);
    await Condition.waitAsync(() => contents.inputs.length > 0);
    contents.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false));
    await OpenWebViewTests.drainAsync();
    contents.debugger.receive("Debugger.paused", {});
    const answer = await answering;
    contents.inputs.splice(0);
    if (goesOnFirst)
      contents.debugger.receive("Debugger.resumed", {});
    harness.answers.forEach(t => t(false));
    await OpenWebViewTests.drainAsync();
    await OpenWebViewTests.reportDeclinedAsync(contents);

    Assert.areEqual("1 null PagePaused", OpenWebViewTests.describe(answer));
    Assert.isTrue(answer.failure?.message?.includes("nothing was sent") === true);
    Assert.areEqual("keyDown k,keyDown b,char b", contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async saysThatAHeldKeyMayHaveReachedThePageOnceItWasSentOnBeforeThePause(): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync();
    const { contents } = harness;

    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 1000);
    await Condition.waitAsync(() => contents.inputs.length > 0);
    await OpenWebViewTests.drainAsync();
    contents.inputs.splice(0);
    contents.debugger.replies.set("Runtime.evaluate", () => new Promise(() => undefined));
    harness.answers.forEach(t => t(true));
    await OpenWebViewTests.drainAsync();
    contents.debugger.receive("Debugger.paused", {});
    const answer = await answering;

    Assert.areEqual("keyDown a,char a", contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
    Assert.areEqual("1 null PagePaused", OpenWebViewTests.describe(answer));
    Assert.isTrue(answer.failure?.message?.includes("may already have reached the page") === true);
  }

  @TestMethod
  public async dropsTheRelaysKeyThatWaitsWhenItsPageIsReplacedOrTheNextOneIsPausedAndKeepsThePersons(): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync();
    void harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 1000);
    await Condition.waitAsync(() => harness.contents.inputs.length > 0);
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false));
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const enabled = Promise.withResolvers<unknown>();
    fresh.debugger.replies.set("Page.enable", () => enabled.promise);

    const binding = harness.open.bindAsync(fresh, true);
    await Condition.waitAsync(() => fresh.debugger.methods().includes("Page.enable"));
    harness.answers.forEach(t => t(false));
    const next = harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "c", code: "KeyC" }, 1000);
    fresh.debugger.receive("Debugger.paused", {});
    enabled.resolve({});
    await binding;
    await Condition.waitAsync(() => fresh.inputs.length > 0);
    await OpenWebViewTests.reportDeclinedAsync(fresh);

    Assert.areEqual("2 null PagePaused", OpenWebViewTests.describe(await next));
    Assert.areEqual("keyDown k,keyDown b,char b", fresh.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async answersAKeyHeldForAShortcutsAnswerOnlyOnceThePageGotItWithItsToolsOpenAndClosed(isWatched: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync(isWatched);
    const answered: string[] = [];

    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 1000)
      .then(t => answered.push(OpenWebViewTests.describe(t)));
    await Condition.waitAsync(() => harness.contents.inputs.length > 0);
    await OpenWebViewTests.drainAsync();
    const before = answered.length;
    harness.answers.forEach(t => t(true));
    await answering;

    Assert.areEqual("0 1 {} none", `${before} ${answered.join(",")}`);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async sendsTheRelaysInputPastAFrameThatNeverAnswersWithTheToolsOpenAndAfterTheyClosed(isRemoved: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.TEXT);
    const { debugger: target } = harness.contents;
    target.receive("Target.attachedToTarget", { sessionId: "frame-1", targetInfo: { type: "iframe", targetId: "a" } });
    FocusPathFixture.install(target, []);
    target.replies.set("Runtime.evaluate", (_, session) => session === "frame-1"
      ? new Promise(() => undefined) : Promise.resolve({ result: { type: "object" } }));
    harness.open.watchPause(true);
    const send = (call: number): Promise<WebViewAnswered> => harness.open.sendAsync(call, "Input.insertText", { text: `${call}` }, 5000);

    const first = send(1);
    await OpenWebViewTests.drainAsync();
    const whileAsking = harness.contents.texts.length;
    if (isRemoved)
      target.receive("Target.detachedFromTarget", { sessionId: "frame-1" });
    else
      harness.waits.elapse(2000);
    const answers = [await first, await send(2)];
    harness.open.watchPause(false);
    answers.push(await send(3));

    Assert.areEqual("1 {} none|2 {} none|3 {} none", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual("0 1,2,3", `${whileAsking} ${harness.contents.texts.join(",")}`);
  }

  @TestMethod
  public async takesAPictureWithoutListeningForAPauseWhileTheToolsAreOpen(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    harness.open.watchPause(true);

    const taken = await harness.open.sendAsync(1, OpenWebViewTests.SCREENSHOT, { format: "png" }, 2500);

    Assert.areEqual("1 {} none", OpenWebViewTests.describe(taken));
    Assert.isFalse(harness.contents.debugger.methods().some(t => t.startsWith("Debugger.")));
  }

  @TestMethod
  public async listensForAPauseUntilAKeyWhoseCallRanOutOfTimeReachedThePage(): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync();
    const { contents } = harness;
    const readLast = (): string => contents.debugger.methods().findLast(t => t.startsWith("Debugger.")) ?? String.empty;

    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 1000);
    await Condition.waitAsync(() => contents.inputs.length > 0);
    harness.waits.elapse(1000);
    const answer = await answering;
    await OpenWebViewTests.drainAsync();
    const whileHeld = readLast();
    contents.inputs.splice(0);
    contents.debugger.receive("Debugger.paused", {});
    await OpenWebViewTests.drainAsync();
    const afterwards = readLast();
    harness.answers.forEach(t => t(true));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1 null TimedOut", OpenWebViewTests.describe(answer));
    Assert.areEqual("Debugger.setBlackboxPatterns Debugger.disable 0", `${whileHeld} ${afterwards} ${contents.inputs.length}`);
  }

  @TestMethod
  public async refusesAShortcutTheRelaySends(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.shortcuts.push("k");

    const answer = await harness.open.sendAsync(8, "Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 2 }, 1000);

    Assert.areEqual("8 null ShortcutRefused", OpenWebViewTests.describe(answer));
  }

  @TestMethod
  public async refusesAKeyTheRelaySendsThatPastesCopiesOrCuts(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const answers = [
      await harness.open.sendAsync(8, "Input.dispatchKeyEvent", { type: "keyDown", key: "V", code: "KeyV", modifiers: 10 }, 1000),
      await harness.open.sendAsync(9, "Input.dispatchKeyEvent", { type: "keyUp", key: "Insert", code: "Insert", modifiers: 8 }, 1000)
    ];

    Assert.areEqual("8 null ClipboardRefused|9 null ClipboardRefused", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual(0, harness.contents.inputs.length);
  }

  @TestMethod
  @TestData("linux", "middle", "8 null ClipboardRefused")
  @TestData("linux", "left", "8 {} none")
  @TestData("win32", "middle", "8 {} none")
  @TestData("darwin", "middle", "8 {} none")
  public async refusesAPressTheRelaySendsWherePressingPastes(platform: string, button: string, expected: string): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ methods: [{ name: "Input.dispatchMouseEvent", parameters: { type: {}, x: {}, y: {}, button: {} } }] });
    const harness = await new OpenWebViewHarness(declaration, platform).startAsync();

    const answer = await harness.open.sendAsync(8, "Input.dispatchMouseEvent", { type: "mousePressed", x: 1, y: 2, button }, 1000);

    Assert.areEqual(expected, OpenWebViewTests.describe(answer));
  }

  @TestMethod
  public async endsTheCommandsInFlightAndRemovesTheViewWhenItCloses(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.debugger.replies.set(OpenWebViewTests.SCREENSHOT, () => new Promise(() => undefined));
    const answering = harness.open.sendAsync(9, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);

    harness.open.close();
    harness.open.close();

    Assert.areEqual("9 null ViewClosed", OpenWebViewTests.describe(await answering));
    Assert.areEqual(1, harness.contents.debugger.detaches);
    Assert.isTrue(harness.contents.calls.includes("stop"));
    Assert.areEqual("1 null Unavailable", OpenWebViewTests.describe(await harness.open.sendAsync(1, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000)));
  }

  @TestMethod
  public async endsTheCommandsInFlightAndRefusesMoreWhenThePageCrashes(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.debugger.replies.set(OpenWebViewTests.SCREENSHOT, () => new Promise(() => undefined));
    const answering = harness.open.sendAsync(3, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);

    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });

    Assert.areEqual("3 null Crashed", OpenWebViewTests.describe(await answering));
    Assert.areEqual("3 null Crashed", OpenWebViewTests.describe(await harness.open.sendAsync(3, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000)));
    Assert.areEqual("Crashed {}", harness.describe());
  }

  @TestMethod
  public async attachesAgainWhenTheProtocolDetachesAndReportsTheViewLostWhenItCant(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.debugger.replies.set(OpenWebViewTests.SCREENSHOT, () => new Promise(() => undefined));
    const answering = harness.open.sendAsync(2, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);
    harness.contents.debugger.isRefusingAttach = true;

    harness.contents.debugger.lose();

    Assert.areEqual("2 null Unavailable", OpenWebViewTests.describe(await answering));
    await harness.lost;
    Assert.areEqual("1.3", harness.contents.debugger.versions.join(","));
  }

  @TestMethod
  @TestData("no", 2, "true", "1 {} none")
  @TestData("a detach as it attaches", 3, "true", "1 {} none")
  @TestData("the page before the turn", 1, "", "1 null ViewClosed")
  @TestData("the page while it attaches", 2, "", "1 null ViewClosed")
  public async holdsACallMadeRightAfterADetachUntilItAttachesAgain(end: string, attaches: number, sends: string, expected: string): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const engine = harness.contents.debugger;
    Reflect.set(harness.contents, "debugger", new ElectronWebViewDebugger(engine, false));
    await harness.startAsync();
    const enabled = Promise.withResolvers<unknown>();
    const wereAttached: boolean[] = [];
    engine.replies.set("Page.enable", () => enabled.promise);
    engine.replies.set(OpenWebViewTests.SCREENSHOT, () => {
      wereAttached.push(engine.isAttached());
      return Promise.resolve({});
    });

    engine.lose();
    const answering = harness.open.sendAsync(1, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);
    if (end === "the page before the turn")
      OpenWebViewTests.destroy(harness);
    await OpenWebViewTests.drainAsync();
    Assert.areEqual(0, wereAttached.length);
    const sent = engine.sent.length;
    if (end === "a detach as it attaches")
      engine.lose();
    if (end === "the page while it attaches") {
      engine.lose();
      OpenWebViewTests.destroy(harness);
      enabled.reject(new Error("target closed while handling command"));
    }
    enabled.resolve({});
    await OpenWebViewTests.drainAsync();
    await OpenWebViewTests.drainAsync();
    const isQuiet = engine.sent.length === sent;
    harness.open.close();

    Assert.areEqual(expected, OpenWebViewTests.describe(await answering));
    Assert.areEqual(attaches, engine.versions.length);
    Assert.areEqual(sends, wereAttached.join());
    Assert.areEqual(sends === String.empty, isQuiet);
  }

  @TestMethod
  public async waitsForItsNextPageRatherThanReportingTheViewLostWhenItsPageClosesUnderTheProtocol(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.debugger.replies.set("Page.enable", () => Promise.reject(new Error("target closed while handling command")));

    harness.contents.debugger.lose();
    await new Promise<void>(resolve => setImmediate(resolve));

    Assert.isFalse(harness.isLost);
    Assert.isNull(harness.open.contents);
  }

  @TestMethod
  public async refusesAPageThatClosesWhileItBindsWithoutReportingTheViewLost(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.contents.debugger.replies.set("Page.enable", () => Promise.reject(new Error("target closed while handling command")));

    const isBound = await harness.open.bindAsync(harness.contents);

    Assert.isFalse(isBound);
    Assert.isFalse(harness.isLost);
    Assert.isNull(harness.open.contents);
  }

  @TestMethod
  public async reportsADeclaredProtocolEventOfTheTopSessionWhoseParamsAreJson(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    harness.contents.debugger.receive("Page.loadEventFired", { timestamp: 12.5, frame: { ids: ["a"] } });
    harness.contents.debugger.receive("Page.loadEventFired", { timestamp: Number.NaN });
    harness.contents.debugger.receive("Page.loadEventFired", { taken: new Date(0) });
    harness.contents.debugger.receive("Page.loadEventFired", [1]);
    harness.contents.debugger.receive("Page.loadEventFired", { timestamp: 1 }, "child-session");
    harness.contents.debugger.receive("Network.requestWillBeSent", { requestId: "1" });

    Assert.areEqual("Protocol {\"method\":\"Page.loadEventFired\",\"params\":{\"timestamp\":12.5,\"frame\":{\"ids\":[\"a\"]}},\"isCut\":false}", harness.describe());
  }

  @TestMethod
  public async refusesAFileChooserThePageOpens(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.url = "https://example.com/form";

    harness.contents.debugger.receive("Page.fileChooserOpened", { mode: "selectSingle" });

    Assert.areEqual("RequestRefused {\"request\":\"fileChooser\",\"origin\":\"https://example.com\"}", harness.describe());
  }

  @TestMethod
  public async opensAFileChooserOnlyForTheModulesThatTakeFilesOnThePersonsOwnNewPress(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    const plain = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    let asked = 0;
    harness.askForFilesAsync = () => {
      asked += 1;
      return Promise.resolve([]);
    };
    const open = async (target: OpenWebViewHarness): Promise<void> => {
      target.time += 100;
      target.contents.debugger.receive("Page.fileChooserOpened", OpenWebViewTests.CHOOSER);
      await new Promise(resolve => setImmediate(resolve));
    };

    plain.contents.url = "https://example.com/form";
    plain.contents.inputInPage("mouseDown");
    await open(plain);
    await open(harness);
    harness.time += 2000;
    harness.contents.inputInPage("mouseDown");
    await open(harness);
    await open(harness);
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("Enter", "Enter", false, "keyDown", true));
    await open(harness);
    harness.time += 2000;
    harness.contents.inputInPage("mouseDown");
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 4, y: 5 }, 1000);
    await open(harness);

    Assert.areEqual(1, asked);
    Assert.areEqual(OpenWebViewTests.FILE_REFUSED, plain.describe());
    Assert.isTrue(harness.describe().startsWith(OpenWebViewTests.FILE_REFUSED), harness.describe());
  }

  @TestMethod
  @TestData(9, 0)
  @TestData(10, 1)
  public async ignoresAnotherPressOnTheFieldWhoseFileChooserIsOpenAndRefusesAnotherFields(field: number, refusals: number): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    const chosen = Promise.withResolvers<readonly string[]>();
    let asked = 0;
    harness.askForFilesAsync = () => {
      asked += 1;
      return chosen.promise;
    };

    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Page.fileChooserOpened", { ...OpenWebViewTests.CHOOSER, backendNodeId: 9 });
    await Condition.waitAsync(() => asked === 1);
    harness.time += 100;
    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Page.fileChooserOpened", { ...OpenWebViewTests.CHOOSER, backendNodeId: field });
    await new Promise(resolve => setImmediate(resolve));

    Assert.areEqual(refusals, harness.describe().split("RequestRefused").length - 1);
    chosen.resolve([]);
    Assert.areEqual(1, asked);
  }

  @TestMethod
  public async opensNoFileChooserAndTakesNoDroppedFileWhileAnAgentControlsTheView(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    let asked = 0;
    const chosen = Promise.withResolvers<readonly string[]>();
    harness.askForFilesAsync = () => {
      asked += 1;
      return chosen.promise;
    };
    const drops = (): string => harness.contents.debugger.sent.filter(t => t.method === "Runtime.evaluate").map(t => String(Reflect.get(t.params, "expression")))
      .filter(t => t.startsWith("globalThis.noldovaTakesFiles")).map(t => t.slice(0, 40)).join(" ");

    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Page.fileChooserOpened", OpenWebViewTests.CHOOSER);
    await Condition.waitAsync(() => asked === 1);
    await harness.open.setControlledAsync(true);
    chosen.resolve(["/chosen/one.txt"]);
    await Condition.waitAsync(() => harness.describe().includes("RequestRefused"));
    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Page.fileChooserOpened", OpenWebViewTests.CHOOSER);
    await Condition.waitAsync(() => drops().endsWith("false;"));
    await harness.open.setControlledAsync(false);
    await Condition.waitAsync(() => drops().endsWith("true;"));

    Assert.areEqual(1, asked);
    Assert.isFalse(harness.contents.debugger.methods().includes("DOM.setFileInputFiles"));
  }

  @TestMethod
  @TestData("press", true)
  @TestData("two copies", true)
  @TestData("none", false)
  @TestData("late", false)
  @TestData("held key", false)
  @TestData("press elsewhere", false)
  @TestData("agent after", false)
  @TestData("agent before", false)
  @TestData("agent long before", true)
  @TestData("controlled", false)
  @TestData("controlled meanwhile", false)
  public async letsAPageCopyOnlyOnThePersonsOwnNewPressInTheFrameThatAsks(way: string, expected: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    const { contents, open } = harness;
    const request = { requestingUrl: "https://example.com/form", isMainFrame: true };
    const evaluated = Promise.withResolvers<void>();
    contents.debugger.replies.set("Runtime.evaluate", async () => {
      await evaluated.promise;
      return { result: { value: way !== "press elsewhere" } };
    });
    const relayAsync = async (): Promise<void> => void await open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 4, y: 5 }, 1000);

    harness.time = 1000;
    if (way.startsWith("agent") && way !== "agent after")
      await relayAsync();
    harness.time += way === "agent long before" ? 6000 : 1000;
    if (way === "held key")
      contents.prevent("before-input-event", OpenWebViewTests.input("Enter", "Enter", false, "keyDown", true));
    else if (way !== "none")
      contents.inputInPage("mouseDown");
    if (way === "agent after")
      await relayAsync();
    if (way === "controlled")
      await open.setControlledAsync(true);
    harness.time += way === "late" ? 5001 : 100;
    if (way === "two copies") {
      evaluated.resolve();
      Assert.isTrue(await open.takesCopyAsync(request));
    }
    const answer = open.takesCopyAsync(request);
    if (way === "controlled meanwhile")
      await open.setControlledAsync(true);
    evaluated.resolve();

    Assert.areEqual(expected, await answer);
    Assert.isFalse(harness.describe().includes("RequestRefused"), harness.describe());
    Assert.areEqual(expected ? 0 : 1, OpenWebViewTests.refusedInConsole(harness, "clipboard-sanitized-write"));
  }

  @TestMethod
  @TestData("answered", true)
  @TestData("unanswered focus", true)
  @TestData("closed meanwhile", false)
  @TestData("destroyed", false)
  public async givesThePageTheFocusBackBeforeItReadsTheClipboard(way: string, expected: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ permissions: ["ClipboardRead"] })).startAsync();
    const { contents, open } = harness;
    const request = { requestingUrl: "https://example.com/form", isMainFrame: true };
    contents.origin = "https://example.com";
    contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" } } }));
    contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    contents.debugger.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { value: true } }));
    if (way === "unanswered focus")
      contents.onIsolated = () => Promise.reject(new Error("no page"));
    harness.time = 1000;
    contents.inputInPage("mouseDown");
    contents.destroyed = way === "destroyed";

    const answer = open.permissions.requestAsync([WebViewPermission.ClipboardRead], request);
    if (way !== "destroyed") {
      await Condition.waitAsync(() => harness.describe().includes("PermissionRequested"));
      harness.time += 60_000;
      open.permissions.answer("1", WebViewPermissionAnswer.AllowOnce);
    }
    if (way === "closed meanwhile")
      open.close();

    Assert.areEqual(expected, await answer);
    Assert.areEqual(expected, contents.isolated.some(t => t.startsWith("noldova.permissions ") && t.includes("document.hasFocus()")));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async endsAYesForOnceAndAnOpenQuestionOnlyWhenThePersonsChoicesAreForgotten(isForgotten: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ permissions: ["Camera", "Microphone"] })).startAsync();
    const { contents, open } = harness;
    contents.origin = "https://example.com";
    const once = open.permissions.requestAsync([WebViewPermission.Camera], OpenWebViewTests.PAGE);
    open.permissions.answer("1", WebViewPermissionAnswer.AllowOnce);
    const isGiven = await once;
    const asked = open.permissions.requestAsync([WebViewPermission.Microphone], OpenWebViewTests.PAGE);

    if (isForgotten)
      open.forgetPermissions();
    else
      open.clearProfile();

    Assert.isTrue(isGiven);
    Assert.areEqual(!isForgotten, open.permissions.allows([WebViewPermission.Camera], OpenWebViewTests.PAGE));
    Assert.areEqual(!isForgotten, open.permissions.answer("2", WebViewPermissionAnswer.AllowOnce));
    Assert.areEqual(!isForgotten, await asked);
  }

  @TestMethod
  @TestData("own", true)
  @TestData("unsaid", false)
  @TestData("page", false)
  @TestData("early", false)
  @TestData("between", false)
  @TestData("reload", false)
  @TestData("window", false)
  @TestData("asking", false)
  public async countsAnEarlierAnswerAgainOnlyOnceTheViewShowsAPageThePersonAskedFor(way: string, expected: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ newWindows: true, popUps: true, permissions: ["Camera"] })).startAsync();
    const { contents, open } = harness;
    const next = "https://example.com/next";
    const goAsync = (countsAsPress: boolean = true): Promise<JsonObject | null> => open.navigateAsync(next, false, undefined, countsAsPress, way === "asking");
    contents.origin = "https://example.com";
    contents.url = "https://example.com/";
    open.setAllowedOrigins(["https://example.com"]);
    void harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow)]);
    const allows = (): boolean => open.permissions.allows([WebViewPermission.Camera], OpenWebViewTests.PAGE);

    const before = allows();
    await open.setControlledAsync(true);
    if (way === "early")
      await goAsync();
    await open.setControlledAsync(false);
    if (way === "window") {
      harness.time = 60_000;
      contents.inputInPage("mouseDown");
      contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(new FakePopUpWindow(61));
      Assert.areEqual(1, harness.popUps.length);
    }
    if (way !== "early")
      await goAsync(way !== "unsaid");
    if (way === "page")
      Assert.isFalse(contents.navigateFrame(next, true));
    if (way === "between") {
      await open.setControlledAsync(true);
      await open.setControlledAsync(false);
    }
    if (way === "reload")
      await open.actAsync(WebViewAction.Reload);
    contents.url = next;
    contents.emit("did-navigate", {}, next);

    Assert.areEqual(`true,${expected}`, [before, allows()].join(","));
  }

  @TestMethod
  public async countsNoEarlierAnswerInAViewThatKeepsAskingOrAPageBeforeOrAfterThePersonsOwn(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ permissions: ["Camera"] })).startAsync();
    const { contents, open } = harness;
    const counts: boolean[] = [];
    const show = (url: string, index: number): void => {
      contents.url = url;
      contents.index = index;
      contents.emit("did-navigate", {}, url);
      counts.push(open.permissions.allows([WebViewPermission.Camera], OpenWebViewTests.PAGE));
    };
    contents.origin = "https://example.com";
    contents.history = ["https://example.com/first", "https://example.com/second"];
    open.setAllowedOrigins(["https://example.com"]);
    void harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow)]);

    await open.navigateAsync("https://example.com/first", true, undefined, true, true);
    show("https://example.com/first", 0);
    await open.navigateAsync("https://example.com/second", false, undefined, true);
    show("https://example.com/second", 1);
    show("https://example.com/first", 0);
    await open.navigateAsync("https://example.com/first", false, undefined, true);
    show("https://example.com/first", 0);
    show("https://example.com/second", 1);

    Assert.areEqual("false,true,false,false,false", counts.join(","));
  }

  @TestMethod
  public async endsAQuestionWhenItsPageIsGone(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ permissions: ["Camera"] })).startAsync();
    const { contents, open } = harness;
    contents.origin = "https://example.com";
    const asked = open.permissions.requestAsync([WebViewPermission.Camera], OpenWebViewTests.PAGE);
    await Condition.waitAsync(() => harness.describe().includes("PermissionRequested"));

    contents.emit("destroyed");

    Assert.areEqual("false,false", [await asked, open.permissions.answer("1", WebViewPermissionAnswer.Allow)].join(","));
    Assert.isTrue(harness.describe().includes("PermissionSettled {\"id\":\"1\"}"));
    Assert.areEqual(0, harness.permissions.all.length);
  }

  @TestMethod
  public async givesNoAgentAViewWithAPdfThePersonChangedUntilItsViewerSaysItIsSavedAlsoWhenItDoesntAnswerInTime(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents, open } = harness;
    let answer: Promise<unknown> = Promise.resolve({ result: { value: true } });
    contents.debugger.replies.set("Runtime.evaluate", params => JSON.stringify(params).includes("noldovaIsUnsaved") ? answer : Promise.resolve({ result: {} }));
    contents.debugger.receive("Target.attachedToTarget", { sessionId: "viewer" });
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "viewer", url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html" } }, "viewer");
    await OpenWebViewTests.drainAsync();

    const isTaken = await open.setControlledAsync(true);
    const reasons = [open.unsavedPdfReason];
    const isGivenBack = await open.setControlledAsync(false);
    reasons.push(open.unsavedPdfReason);
    answer = Promise.withResolvers<unknown>().promise;
    const asked = open.setControlledAsync(true);
    await OpenWebViewTests.drainAsync();
    harness.waits.elapse(2_000);
    const isTakenLate = await asked;
    reasons.push(open.unsavedPdfReason);
    answer = Promise.resolve({ result: { value: false } });
    const isTakenSaved = await open.setControlledAsync(true);
    reasons.push(open.unsavedPdfReason);

    Assert.areEqual("false,true,false,true", [isTaken, isGivenBack, isTakenLate, isTakenSaved].join(","));
    Assert.areEqual(JSON.stringify([
      "This PDF has changes the person hasn't saved. Ask them to save it first. If they already did, ask them to load the page again.", null,
      "This PDF didn't answer in time, so it may hold changes the person hasn't saved. Try again, or ask them.", null
    ]), JSON.stringify(reasons));
    Assert.areEqual(1, harness.events.filter(t => t.kind === WebViewEventKind.Controlled).length);
  }

  @TestMethod
  public async leavesThePersonsMenuOpenWhenAnAgentIsRefusedForAnUnsavedPdf(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents, open } = harness;
    let isUnsaved = true;
    contents.debugger.replies.set("Runtime.evaluate", params => Promise.resolve({ result: JSON.stringify(params).includes("noldovaIsUnsaved") ? { value: isUnsaved } : {} }));
    contents.debugger.receive("Target.attachedToTarget", { sessionId: "viewer" });
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "viewer", url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html" } }, "viewer");
    contents.emit("before-mouse-event", {}, { type: "mouseDown", button: "right", x: 4, y: 5 });
    contents.emit("context-menu", {}, WebViewMenuParamsFixture.create({}, { canCopy: true }));
    await OpenWebViewTests.drainAsync();
    const endings: string[] = [];

    for (const next of [true, false]) {
      isUnsaved = next;
      const isTaken = await open.setControlledAsync(true);
      endings.push(`${String(isTaken)} ${harness.inputs.filter(t => t === "MenuEnded").length}`);
    }

    Assert.areEqual("false 0,true 1", endings.join(","));
  }

  @TestMethod
  public async givesAnAgentAViewWhosePdfWentBeforeItAnswered(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents, open } = harness;
    const never = Promise.withResolvers<unknown>().promise;
    contents.debugger.replies.set("Runtime.evaluate", params => JSON.stringify(params).includes("noldovaIsUnsaved") ? never : Promise.resolve({ result: {} }));
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "viewer", url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html" } }, "viewer");

    const asked = open.setControlledAsync(true);
    await OpenWebViewTests.drainAsync();
    contents.debugger.receive("Target.detachedFromTarget", { sessionId: "viewer" });
    harness.waits.elapse(2_000);

    Assert.isTrue(await asked);
    Assert.isNull(open.unsavedPdfReason);
  }

  @TestMethod
  public async givesNoAgentAViewWhosePageHoldsTheCamera(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ permissions: ["Camera"] })).startAsync();
    const { contents, open } = harness;
    contents.origin = "https://example.com";
    void harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow)]);

    const isGiven = await open.permissions.requestAsync([WebViewPermission.Camera], { requestingUrl: "https://example.com/call", isMainFrame: true });
    const during = await open.setControlledAsync(true);
    contents.emit("did-navigate", {}, "https://example.com/next");
    const afterwards = await open.setControlledAsync(true);

    Assert.areEqual("true,false,true", [isGiven, during, afterwards].join(","));
  }

  @TestMethod
  @TestData("press", "notifications", true, 1, 0)
  @TestData("none", "notifications", true, 0, 1)
  @TestData("press elsewhere", "notifications", true, 0, 1)
  @TestData("agent", "notifications", true, 0, 1)
  @TestData("controlled", "notifications", true, 0, 1)
  @TestData("press", "display-capture", false, 1, 0)
  @TestData("press elsewhere", "display-capture", false, 0, 1)
  @TestData("press", "persistent-storage", true, 0, 1)
  @TestData("none", "persistent-storage", true, 0, 1)
  public async tellsThePersonOnlyOfARefusedRequestTheirPressCausedAndThePagesConsoleOfTheOthers(way: string, name: string, isMainFrame: boolean, told: number, inConsole: number): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    harness.contents.debugger.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { value: way !== "press elsewhere" } }));
    harness.contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main", url: "https://example.com/form" }, childFrames: [{ frame: { id: "inner", url: "https://frame.test/" } }] } }));
    if (way.startsWith("press") || way === "controlled")
      harness.contents.inputInPage("mouseDown");
    if (way === "agent")
      await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 1000);
    if (way === "controlled")
      await harness.open.setControlledAsync(true);

    await harness.open.refusePermissionAsync(name, isMainFrame ? OpenWebViewTests.PAGE : OpenWebViewTests.FRAME);
    await harness.open.refusePermissionAsync(name, isMainFrame ? OpenWebViewTests.PAGE : OpenWebViewTests.FRAME);

    Assert.areEqual(told, harness.events.filter(t => t.kind === WebViewEventKind.RequestRefused).length);
    Assert.areEqual(inConsole, OpenWebViewTests.refusedInConsole(harness, name));
  }

  @TestMethod
  public async tellsNothingOfARefusedRequestInAViewThatClosedMeanwhile(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    const evaluated = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Runtime.evaluate", () => evaluated.promise);
    harness.contents.inputInPage("mouseDown");

    const refused = harness.open.refusePermissionAsync("notifications", { requestingUrl: "https://example.com/form", isMainFrame: true });
    harness.open.close();
    evaluated.resolve({ result: { value: true } });
    await refused;

    Assert.isFalse(harness.describe().includes("RequestRefused"), harness.describe());
    Assert.areEqual(0, OpenWebViewTests.refusedInConsole(harness, "notifications"));
  }

  @TestMethod
  public async tellsNothingOfACopyInAViewThatClosed(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    const evaluated = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Runtime.evaluate", () => evaluated.promise);
    harness.contents.inputInPage("mouseDown");

    const answer = harness.open.takesCopyAsync({ requestingUrl: "https://example.com/form", isMainFrame: true });
    harness.open.close();
    evaluated.resolve({ result: { value: true } });

    Assert.isFalse(await answer);
    Assert.isFalse(harness.describe().includes("RequestRefused"), harness.describe());
    Assert.areEqual(0, OpenWebViewTests.refusedInConsole(harness, "clipboard-sanitized-write"));
  }

  @TestMethod
  public async tellsOfAFolderThatAFrameWithoutASiteAsksFor(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    harness.contents.debugger.replies.set("Runtime.callFunctionOn", () => Promise.resolve({ result: { value: { accept: "", multiple: false, wantsFolder: true, origin: "null" } } }));

    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Page.fileChooserOpened", OpenWebViewTests.CHOOSER);
    await Condition.waitAsync(() => harness.describe().includes("RequestRefused"));

    Assert.areEqual("RequestRefused {\"request\":\"folderWithoutSite\",\"origin\":\"https://example.com\"}", harness.describe());
  }

  @TestMethod
  public async tellsOnceOfTheFilesThePersonChoseWithoutSayingWhich(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    harness.askForFilesAsync = () => Promise.resolve(["/chosen/one.txt", "/chosen/two.txt"]);

    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Page.fileChooserOpened", OpenWebViewTests.CHOOSER);
    await Condition.waitAsync(() => harness.describe().includes("FilesGiven"));

    Assert.areEqual("FilesGiven {\"origin\":\"https://example.com\"}", harness.describe());
  }

  @TestMethod
  @TestData("")
  @TestData("frame-1")
  public async tellsOfDroppedFilesInAnyFrame(session: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();

    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "filesGiven" }, session);

    Assert.areEqual("FilesGiven {\"origin\":\"https://example.com\"}", harness.describe());
  }

  @TestMethod
  public async tellsNothingOfFilesAPageGotAsItsViewClosed(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();
    const given = Promise.withResolvers<unknown>();
    harness.askForFilesAsync = () => Promise.resolve(["/chosen/one.txt"]);
    harness.contents.debugger.replies.set("DOM.setFileInputFiles", () => given.promise);

    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Page.fileChooserOpened", OpenWebViewTests.CHOOSER);
    await Condition.waitAsync(() => harness.contents.debugger.methods().includes("DOM.setFileInputFiles"));
    harness.open.close();
    given.resolve({});
    await new Promise(resolve => setImmediate(resolve));

    Assert.isFalse(harness.describe().includes("FilesGiven"), harness.describe());
  }

  @TestMethod
  public async tellsOfADroppedFolder(): Promise<void> {
    const harness = await OpenWebViewTests.openWithFilesAsync();

    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "droppedFolder" });

    Assert.areEqual("RequestRefused {\"request\":\"droppedFolder\",\"origin\":\"https://example.com\"}", harness.describe());
  }

  @TestMethod
  @TestData("Page.fileChooserOpened", { mode: "selectSingle" }, "frame-1", 1)
  @TestData("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "" }, "", 1)
  @TestData("Runtime.bindingCalled", { name: "noldovaNoteFile", payload: "" }, "frame-1", 1)
  @TestData("Runtime.bindingCalled", { name: "other", payload: "" }, "frame-1", 0)
  public async tellsOfAFileRefusedInAnyFrame(method: string, params: object, session: string, count: number): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.url = "https://example.com/form";

    harness.contents.debugger.receive(method, params, session);

    Assert.areEqual(count === 0 ? String.empty : "RequestRefused {\"request\":\"fileChooser\",\"origin\":\"https://example.com\"}", harness.describe());
  }

  @TestMethod
  public async neverTurnsTheRuntimeDomainOnItselfAndPassesAModulesEnableAndDisableToThePageAsTheyAre(): Promise<void> {
    const results: string[] = [];
    for (const platform of ["linux", "darwin"]) {
      const harness = await new OpenWebViewHarness(OpenWebViewTests.RUNTIME, platform).startAsync();
      OpenWebViewTests.answerAccessKeys(harness, () => Promise.resolve({ result: { value: JSON.stringify({ key: "f", code: "KeyF" }) } }));

      await OpenWebViewTests.pressAltAsync(harness, "f", "KeyF");
      await harness.open.sendAsync(1, "Runtime.enable", {}, 1000);
      await harness.open.sendAsync(2, "Runtime.disable", {}, 1000);

      const methods = harness.contents.debugger.methods();
      const domain = methods.filter(t => t.startsWith("Runtime.") && t !== "Runtime.evaluate");
      results.push(`${platform} ${domain.join(",")} ${harness.presses.join(",")} ${methods.filter(t => t === "Page.getFrameTree").length}`);
    }

    Assert.areEqual("linux Runtime.addBinding,Runtime.addBinding,Runtime.enable,Runtime.disable f 1|darwin Runtime.addBinding,Runtime.addBinding,Runtime.addBinding,Runtime.enable,Runtime.disable  0", results.join("|"));
  }

  @TestMethod
  public async listensForAccessKeysInAnIsolatedWorldOnWindowsAndLinuxButNotOnMacOS(): Promise<void> {
    const linux = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const mac = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "darwin").startAsync();
    const { method, params } = linux.contents.debugger.sent[9] ?? new SentDebuggerCommand(String.empty, {});

    Assert.areEqual("Page.addScriptToEvaluateOnNewDocument", method);
    Assert.areEqual("noldova.accessKeys true", `${Reflect.get(params, "worldName")} ${Reflect.get(params, "runImmediately")}`);
    Assert.isTrue(String(Reflect.get(params, "source")).includes("globalThis.noldovaTakeAccessKey"));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.enable,Target.setAutoAttach,Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument", mac.contents.debugger.methods().join(","));
  }

  @TestMethod
  public async passesTheAltAndLetterThePersonPressedAndThePageLeftUnhandledToTheWindowOnceFromAnyFrame(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    let reports: Record<string, unknown> = {};
    OpenWebViewTests.answerAccessKeys(harness, frame => Promise.resolve({ result: { value: reports[frame] } }));
    const report = (key: string, code: string): string => JSON.stringify({ key, code });
    const pressAsync = (key: string, code: string, frames: Record<string, unknown>, isControl: boolean = false): Promise<boolean> => {
      reports = frames;
      return OpenWebViewTests.pressAltAsync(harness, key, code, isControl);
    };
    const started = harness.contents.debugger.sent.length;

    const prevented = [await pressAsync("f", "KeyF", { main: null, child: report("f", "KeyF") })];
    const sent = harness.contents.debugger.sent.slice(started);
    prevented.push(await pressAsync("e", "KeyE", { main: "{", child: 7 }));
    prevented.push(await pressAsync("e", "KeyE", { main: JSON.stringify({ key: "e" }), child: report("e", "KeyQ") }));
    prevented.push(await pressAsync("e", "KeyE", { main: report("q", "KeyQ") }));
    prevented.push(await pressAsync("d", "KeyD", { main: report("d", "KeyD"), child: report("d", "KeyD") }));
    prevented.push(await pressAsync("Alt", "AltLeft", { main: report("d", "KeyD") }));
    prevented.push(await pressAsync("w", "KeyW", { main: report("w", "KeyW") }, true));
    reports = { main: report("n", "KeyN") };
    const relayed: Promise<boolean>[] = [];
    harness.contents.onInput = () => void relayed.push(OpenWebViewTests.pressAltAsync(harness, "n", "KeyN"));
    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "n", code: "KeyN", modifiers: 1 }, 1000);
    prevented.push(...await Promise.all(relayed));

    Assert.areEqual("false,false,false,false,false,false,false,false", prevented.join(","));
    Assert.areEqual("f,d", harness.presses.join(","));
    Assert.areEqual(5, harness.contents.debugger.methods().filter(t => t === "Page.getFrameTree").length);
    const evaluate = { expression: "globalThis.noldovaTakeAccessKey?.() ?? null", awaitPromise: true, returnByValue: true };
    Assert.areEqual(JSON.stringify([
      { method: "Page.getFrameTree", params: {} },
      { method: "Page.createIsolatedWorld", params: { frameId: "main", worldName: "noldova.accessKeys" } },
      { method: "Page.createIsolatedWorld", params: { frameId: "child", worldName: "noldova.accessKeys" } },
      { method: "Runtime.evaluate", params: { contextId: 1, ...evaluate } },
      { method: "Runtime.evaluate", params: { contextId: 2, ...evaluate } }
    ]), JSON.stringify(sent));
  }

  @TestMethod
  public async takesNoAccessKeyFromAFrameTreeWorldOrResultTheEngineCantGive(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const pressed = (): Promise<unknown> => Promise.resolve({ result: { value: JSON.stringify({ key: "f", code: "KeyF" }) } });
    const failures: [string, () => Promise<unknown>][] = [
      ["Page.getFrameTree", () => Promise.reject(new Error("Not attached."))],
      ["Page.getFrameTree", () => Promise.resolve([])],
      ["Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: 7 }, childFrames: "child" } })],
      ["Page.getFrameTree", () => Promise.resolve({ frameTree: { childFrames: [3] } })],
      ["Page.createIsolatedWorld", () => Promise.reject(new Error("No frame with that id."))],
      ["Page.createIsolatedWorld", () => Promise.resolve([])],
      ["Runtime.evaluate", () => Promise.reject(new Error("Execution context was destroyed."))],
      ["Runtime.evaluate", () => Promise.resolve([])],
      ["Runtime.evaluate", () => Promise.resolve({ result: [] })]
    ];

    const counts: number[] = [];
    for (const [method, failure] of failures) {
      OpenWebViewTests.answerAccessKeys(harness, pressed);
      harness.contents.debugger.replies.set(method, failure);
      await OpenWebViewTests.pressAltAsync(harness, "f", "KeyF");
      counts.push(harness.presses.length);
    }
    OpenWebViewTests.answerAccessKeys(harness, pressed);
    await OpenWebViewTests.pressAltAsync(harness, "f", "KeyF");
    counts.push(harness.presses.length);

    Assert.areEqual("0,0,0,0,0,0,0,0,0,1", counts.join(","));
  }

  @TestMethod
  public async relaysAFramesAccessKeyAsItAnswersWithoutWaitingForAFrameThatNeverDoes(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    OpenWebViewTests.answerAccessKeys(harness, frame =>
      frame === "main" ? new Promise(() => undefined) : Promise.resolve({ result: { value: JSON.stringify({ key: "f", code: "KeyF" }) } }));

    await OpenWebViewTests.pressAltAsync(harness, "f", "KeyF");

    Assert.areEqual("f", harness.presses.join(","));
  }

  @TestMethod
  public async takesOnlyTheLatestPressesAccessKeyAndNoneAfterTheViewCloses(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const asked: PromiseWithResolvers<unknown>[] = [];
    OpenWebViewTests.answerAccessKeys(harness, frame => {
      if (frame !== "main")
        return Promise.resolve({ result: { value: null } });
      const answer = Promise.withResolvers<unknown>();
      asked.push(answer);
      return answer.promise;
    });
    const answerAsync = (index: number, key: string, code: string): Promise<void> => {
      asked[index]?.resolve({ result: { value: JSON.stringify({ key, code }) } });
      return OpenWebViewTests.drainAsync();
    };

    await OpenWebViewTests.pressAltAsync(harness, "v", "KeyV");
    await OpenWebViewTests.pressAltAsync(harness, "h", "KeyH");
    await answerAsync(0, "v", "KeyV");
    const afterAnEarlierPress = harness.presses.join(",");
    await answerAsync(1, "h", "KeyH");
    await OpenWebViewTests.pressAltAsync(harness, "x", "KeyX");
    harness.open.close();
    await answerAsync(2, "x", "KeyX");

    Assert.areEqual("3 |h", `${asked.length} ${afterAnEarlierPress}|${harness.presses.join(",")}`);
  }

  @TestMethod
  @TestData("linux", "ArrowLeft", "Alt+ArrowLeft", "History {\"action\":\"Back\"}")
  @TestData("win32", "ArrowRight", "Alt+ArrowRight", "History {\"action\":\"Forward\"}")
  @TestData("darwin", "BracketLeft", "Meta+BracketLeft", "History {\"action\":\"Back\"}")
  @TestData("darwin", "BracketRight", "Meta+BracketRight", "History {\"action\":\"Forward\"}")
  @TestData("darwin", "ArrowLeft", "Meta+ArrowLeft", "")
  @TestData("linux", "BracketLeft", "Alt+BracketLeft", "")
  public async tellsItsPaneOnceOfAHistoryKeyThePageLeftUnhandledAndLeavesTheKeyToThePageAndNotToTheApp(platform: string, code: string, press: string, expected: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, platform).startAsync();
    const isMac = platform === "darwin";
    const pressKey = (isAutoRepeat: boolean): boolean => harness.contents.prevent("before-input-event",
      { ...OpenWebViewTests.input(code, code, false, "keyDown", isAutoRepeat), alt: !isMac, meta: isMac });
    harness.shortcuts.push(...expected === String.empty ? [] : [code]);

    const isPrevented = [pressKey(false), pressKey(true)];
    await OpenWebViewTests.tellHistoryAsync(harness, press, false);

    Assert.areEqual("false,false", isPrevented.join(","));
    Assert.areEqual(expected, harness.describe());
    Assert.areEqual(String.empty, harness.presses.join(","));
  }

  @TestMethod
  @TestData("back", "Back")
  @TestData("forward", "Forward")
  public async tellsItsPaneOnceOfAHistoryButtonPressedAndLetGoOverThePage(button: string, action: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();
    const other = button === "back" ? "forward" : "back";

    const counts: number[] = [];
    for (const [type, pressed] of [["mouseUp", button], ["mouseDown", "left"], ["mouseUp", "left"], ["mouseDown", other], ["mouseUp", button], ["mouseDown", button], ["mouseUp", button], ["mouseUp", button]] as const) {
      harness.time += type === "mouseDown" ? 2000 : 0;
      await OpenWebViewTests.pressButtonAsync(harness, type, pressed);
      if (type === "mouseUp")
        await OpenWebViewTests.tellHistoryAsync(harness, pressed, false);
      counts.push(harness.events.length);
    }

    Assert.areEqual("0,0,0,0,0,0,1,1", counts.join(","));
    Assert.areEqual(`History {"action":"${action}"}`, harness.describe());
  }

  @TestMethod
  public async leavesAHistoryPressToAPageThatHandledItInAnyFrameAndGoesOnWhenNoFrameAnswersInTime(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();

    await OpenWebViewTests.clickButtonAsync(harness, "back");
    await OpenWebViewTests.tellHistoryAsync(harness, "back", true, "other");
    const whenTaken = harness.describe();
    await OpenWebViewTests.clickButtonAsync(harness, "back");
    const whileWaiting = harness.describe();
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    const afterTheLimit = harness.describe();
    await OpenWebViewTests.clickButtonAsync(harness, "back");
    harness.open.close();
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("||History {\"action\":\"Back\"}", [whenTaken, whileWaiting, afterTheLimit].join("|"));
    Assert.areEqual(1, harness.events.filter(t => t.kind === WebViewEventKind.History).length);
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async dropsAHistoryPressAndAButtonStillHeldOnceItsPageIsLeftOrReplaced(isReplaced: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();
    const next = isReplaced ? new FakeWebViewContents(8) : harness.contents;
    const emit = (type: string): void => {
      next.emit("before-mouse-event", {}, { type, button: "back", x: 4, y: 5, globalX: 4, globalY: 5 });
    };
    const tellAsync = async (): Promise<void> => {
      next.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press: "back", isTaken: false }) });
      await OpenWebViewTests.drainAsync();
    };
    const count = (): number => harness.events.filter(t => t.kind === WebViewEventKind.History).length;
    await OpenWebViewTests.clickButtonAsync(harness, "back");
    await OpenWebViewTests.pressButtonAsync(harness, "mouseDown", "back");

    if (isReplaced)
      Assert.isTrue(await harness.open.bindAsync(next));
    else
      harness.contents.emit("did-navigate", {}, "https://example.com/next");
    await OpenWebViewTests.drainAsync();
    const waits = harness.waits.count(1000);
    harness.time += 100;
    emit("mouseUp");
    await tellAsync();
    const afterTheRelease = count();
    harness.time += 2000;
    emit("mouseDown");
    emit("mouseUp");
    await tellAsync();

    Assert.areEqual("0 0 1", `${waits} ${afterTheRelease} ${count()}`);
  }

  @TestMethod
  public async takesNoHistoryPressOfAnAgentsForThePersonsAndMovesNothingWhileBothAreOpen(): Promise<void> {
    const method = "Input.dispatchMouseEvent";
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();
    const answer = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(method, () => answer.promise);

    const sent = harness.open.sendAsync(1, method, { type: "mouseReleased", x: 1, y: 2, button: "back" }, 1000);
    await Condition.waitAsync(() => harness.contents.debugger.methods().includes(method));
    await OpenWebViewTests.pressButtonAsync(harness, "mouseUp", "back");
    answer.resolve({});
    await sent;
    const relayed: Promise<boolean>[] = [];
    harness.contents.onInput = () => void relayed.push(OpenWebViewTests.pressAltAsync(harness, "ArrowLeft", "ArrowLeft"));
    await harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", modifiers: 1 }, 1000);
    harness.contents.onInput = () => undefined;
    await Promise.all(relayed);
    harness.time = 80;
    await OpenWebViewTests.clickButtonAsync(harness, "back");
    await OpenWebViewTests.pressAltAsync(harness, "ArrowLeft", "ArrowLeft");
    for (const press of ["back", "Alt+ArrowLeft", "back", "Alt+ArrowLeft"])
      await OpenWebViewTests.tellHistoryAsync(harness, press, false);
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    const whileBothWereOpen = harness.describe();
    harness.time = 3000;
    await OpenWebViewTests.clickButtonAsync(harness, "back");
    await OpenWebViewTests.tellHistoryAsync(harness, "back", false);

    Assert.areEqual("|History {\"action\":\"Back\"}", `${whileBothWereOpen}|${harness.describe()}`);
  }

  @TestMethod
  @TestData(-1, "Back", "", false)
  @TestData(1, "Forward", "", false)
  @TestData(-1, "Back", "other", false)
  @TestData(1, "Forward", "other", false)
  @TestData(-1, "", "other", true)
  public async goesOneStepForASwipeOverThePageOrAFrameUnlessThePageAroundTheFrameKeepsIt(direction: number, action: string, session: string, isKept: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, "darwin").startAsync();
    await OpenWebViewTests.showFramesAsync(harness);
    harness.contents.debugger.replies.set("Runtime.callFunctionOn", () => Promise.resolve({ result: { value: isKept } }));

    OpenWebViewTests.scroll(harness, "Begin");
    OpenWebViewTests.scroll(harness, session === String.empty ? "Update" : "End");
    harness.open.noteWindowScroll("gestureScrollBegin");
    for (const size of [90, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5, 4, 3]) {
      OpenWebViewTests.swipe(harness, size * direction, session);
      await OpenWebViewTests.drainAsync();
    }
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    const beforeTheEnd = harness.describe();
    if (session === String.empty)
      OpenWebViewTests.scroll(harness, "End");
    harness.open.noteWindowScroll("gestureScrollUpdate");
    harness.open.noteWindowScroll("gestureScrollEnd");
    harness.waits.elapse(100);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(String.empty, beforeTheEnd);
    Assert.areEqual(action === String.empty ? String.empty : `History {"action":"${action}"}`, harness.describe());
    Assert.areEqual(action === String.empty ? String.empty : `${action},null`, harness.swipes.join(","));
  }

  @TestMethod
  @TestData(false, 3000, true)
  @TestData(true, 3000, false)
  @TestData(true, 0, true)
  public async goesNowhereForASwipeWhenTheSystemsSettingIsOffThereIsNoPageOrAnAgentSentInputJustBefore(isSwiping: boolean, time: number, hasPages: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, "darwin").startAsync();
    harness.isSwiping = isSwiping;
    harness.contents.history = ["https://example.com/1", "https://example.com/2"];
    harness.contents.index = hasPages ? 1 : 0;
    await harness.open.sendAsync(1, "Input.dispatchMouseEvent", { type: "mouseWheel", x: 1, y: 2 }, 1000);
    harness.time = time;

    OpenWebViewTests.scroll(harness, "Begin");
    OpenWebViewTests.swipe(harness, -300);
    OpenWebViewTests.scroll(harness, "End");
    harness.waits.elapse(100);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("|", `${harness.describe()}|${harness.swipes.join(",")}`);
  }

  @TestMethod
  public async dropsASwipeInAFrameWhenThePageAroundItCantBeAsked(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, "darwin").startAsync();
    await OpenWebViewTests.showFramesAsync(harness);
    harness.contents.debugger.replies.set("DOM.getFrameOwner", () => Promise.reject(new Error("The page has gone.")));

    OpenWebViewTests.scroll(harness, "Begin");
    OpenWebViewTests.swipe(harness, -300, "other");
    await OpenWebViewTests.drainAsync();
    OpenWebViewTests.scroll(harness, "End");
    harness.waits.elapse(100);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("|", `${harness.describe()}|${harness.swipes.join(",")}`);
  }

  @TestMethod
  @TestData("win32")
  @TestData("linux")
  public async readsNoSettingOfAMacsForAScrollOnAnotherSystem(platform: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, platform).startAsync();
    harness.failsSwiping = true;

    OpenWebViewTests.scroll(harness, "Begin");
    OpenWebViewTests.swipe(harness, -300);
    OpenWebViewTests.scroll(harness, "End");
    harness.waits.elapse(100);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("|", `${harness.describe()}|${harness.swipes.join(",")}`);
  }

  @TestMethod
  @TestData("darwin", true)
  @TestData("linux", false)
  public async followsTheScrollsOfItsPagesOnlyOnAMac(platform: string, expected: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, platform).startAsync();

    Assert.areEqual(expected, harness.contents.debugger.sent.some(t => String(Reflect.get(t.params, "source")).includes("addEventListener(\"wheel\"")));
  }

  @TestMethod
  public async listensForHistoryPressesInEveryFrameOfAPaneThatDeclaresThem(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();
    const plain = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const count = (t: OpenWebViewHarness): number => t.contents.debugger.sent.filter(u => Reflect.get(u.params, "worldName") === "noldova.history").length;
    const before = `${count(harness)} ${count(plain)}`;
    for (const each of [harness, plain]) {
      each.contents.debugger.receive("Target.attachedToTarget", { sessionId: "other", targetInfo: { type: "iframe" }, waitingForDebugger: true });
      await Condition.waitAsync(() => each.contents.debugger.framed.includes("other Runtime.runIfWaitingForDebugger"));
    }
    const after = `${count(harness)} ${count(plain)}`;

    for (const each of [harness, plain]) {
      await OpenWebViewTests.clickButtonAsync(each, "back");
      each.waits.elapse(1000);
      await OpenWebViewTests.drainAsync();
    }

    Assert.areEqual("1 0|2 0", `${before}|${after}`);
    Assert.areEqual("History {\"action\":\"Back\"}|", `${harness.describe()}|${plain.describe()}`);
  }

  @TestMethod
  public async answersAFindWithTheFinalUpdatesCount(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const finding = harness.open.findAsync("needle", true);
    harness.contents.emit("found-in-page", {}, { requestId: 1, activeMatchOrdinal: 2, matches: 5, finalUpdate: true });

    Assert.areEqual(JSON.stringify({ matches: 5, active: 2 }), JSON.stringify(await finding));
    Assert.isTrue(harness.contents.calls.includes("find 1 needle true true true"));
    Assert.areEqual("Found {\"matches\":5,\"active\":2}", harness.describe());
    Assert.areEqual(0, harness.waits.count(10_000));
  }

  @TestMethod
  public async waitsPastAnUpdateThatIsNotFinalForTheFinalOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const finding = harness.open.findAsync("needle", false);
    harness.contents.emit("found-in-page", {}, { requestId: 1, activeMatchOrdinal: 1, matches: 1, finalUpdate: false });
    harness.contents.emit("found-in-page", {}, { requestId: 1, activeMatchOrdinal: 1, matches: 4, finalUpdate: true });

    Assert.areEqual(JSON.stringify({ matches: 4, active: 1 }), JSON.stringify(await finding));
    Assert.areEqual("Found {\"matches\":4,\"active\":1}", harness.describe());
  }

  @TestMethod
  public async answersAFindWithNoFinalUpdateAsTimedOutRatherThanACount(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const finding = harness.open.findAsync("needle", false);
    harness.contents.emit("found-in-page", {}, { requestId: 1, activeMatchOrdinal: 1, matches: 1, finalUpdate: false });
    Assert.areEqual(1, harness.waits.count(10_000));
    harness.waits.elapse(10_000);

    Assert.areEqual(JSON.stringify({ isTimedOut: true }), JSON.stringify(await finding));
    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  public async stepsTheLastSearchAndAnswersNothingFoundWithoutOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const withoutSearch = await harness.open.stepFindAsync(true);
    const first = harness.open.findAsync("needle", false);
    const stepping = harness.open.stepFindAsync(false);
    harness.contents.emit("found-in-page", {}, { requestId: 2, activeMatchOrdinal: 3, matches: 4, finalUpdate: true });

    Assert.areEqual(JSON.stringify({ matches: 0, active: 0 }), JSON.stringify(withoutSearch));
    Assert.areEqual(JSON.stringify([{ matches: 4, active: 3 }, { matches: 4, active: 3 }]), JSON.stringify([await first, await stepping]));
    Assert.isTrue(harness.contents.calls.includes("find 2 needle false false false"));
    Assert.areEqual(JSON.stringify({ matches: 0, active: 0 }), JSON.stringify(await harness.open.findAsync(String.empty, false)));
  }

  @TestMethod
  public async endsTheSearchWhenThePageNavigates(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const finding = harness.open.findAsync("needle", false);
    harness.contents.show("https://example.com/next");

    Assert.areEqual(JSON.stringify({ isEnded: true }), JSON.stringify(await finding));
    Assert.isTrue(harness.contents.calls.includes("stop find clearSelection"));
  }

  @TestMethod
  public async navigatesOnlyToAnAllowedOriginWhoseAddressesAreAllowed(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("example.org", ["10.0.0.2"]);

    const navigations = [
      await harness.open.navigateAsync("https://example.com/page"),
      await harness.open.navigateAsync("https://other.example.net/"),
      await harness.open.navigateAsync("about:blank")
    ];
    harness.open.setAllowedOrigins(["https://example.org"]);
    navigations.push(await harness.open.navigateAsync("https://example.org/"));

    Assert.areEqual(JSON.stringify([
      { kind: "Started" },
      { kind: "Refused", origin: "https://other.example.net" },
      { kind: "Started" },
      { kind: "Refused", origin: "https://example.org", isUnreachable: true }
    ]), JSON.stringify(navigations));
    Assert.areEqual("load https://example.com/page,load about:blank", harness.contents.calls.join(","));
  }

  @TestMethod
  public async checksScriptAndRefreshDestinationsAgainAfterEachCommit(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("example.org", ["93.184.216.35"]);
    const url = "https://example.com/";
    const target = "https://example.org/";

    harness.contents.show(url);
    Assert.isFalse(harness.contents.navigateFrame(target, true));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: target, resourceType: "mainFrame" }));
    Assert.isTrue(await harness.open.allowsResponseAsync({ id: 1, url: target, resourceType: "mainFrame", ip: "93.184.216.35" }));
    harness.contents.show(target);
    harness.session.addresses.set("example.com", ["127.0.0.1"]);
    Assert.isFalse(harness.contents.navigateFrame(url, true));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url, resourceType: "mainFrame" }));
    harness.open.setAllowedOrigins([]);

    Assert.isTrue(harness.contents.navigateFrame(target, true));
  }

  @TestMethod
  public async keepsTheSecondPublicRequestAndItsRedirectWhenTheFirstPageCommits(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const page = { id: 2, url: "https://example.com/", resourceType: "mainFrame" };
    const redirectURL = "https://example.org/";
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("example.org", ["93.184.216.35"]);
    harness.open.setAllowedOrigins([], true);

    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    harness.contents.show("https://example.net/");
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, statusCode: 302 }));
    harness.open.noteRedirect({ id: page.id, url: page.url, redirectURL });
    harness.contents.emit("did-navigate");
    const redirected = { ...page, url: redirectURL };

    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, redirected));
    Assert.isTrue(await harness.open.allowsResponseAsync(redirected));
  }

  @TestMethod
  public async keepsTheListedPageButNotANewSiteOrADroppedLocalAddressWhenHandingBackTheView(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<readonly string[]>();
    const url = "https://example.com/page";
    const redirectURL = "https://example.org/next";
    const page = { id: 1, url, resourceType: "mainFrame" };
    harness.session.lookups.set("example.com", lookup.promise);
    harness.session.addresses.set("example.org", ["93.184.216.35"]);
    harness.open.setAllowedOrigins(["https://example.com", "http://127.0.0.1"]);

    const loading = harness.open.navigateAsync(url);
    harness.open.setAllowedOrigins([], true);
    lookup.resolve(["93.184.216.34"]);

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(await loading));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, statusCode: 302, ip: "93.184.216.34" }));
    harness.open.noteRedirect({ id: page.id, url, redirectURL });
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, url: redirectURL }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2, url: "http://127.0.0.1/" }));
  }

  @TestMethod
  public async refusesALatePublicResponseEvenAfterHandback(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins([], true);
    const request = { id: 1, url: "https://example.com/", resourceType: "mainFrame" };
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, request));
    harness.open.setAllowedOrigins([]);
    harness.open.setAllowedOrigins([], true);

    Assert.isFalse(await harness.open.allowsResponseAsync({ ...request, ip: "93.184.216.34" }));
  }

  @TestMethod
  public async keepsARestrictedRedirectOnItsOwnRequestWhenANewPublicLoadStarts(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const url = "https://example.com/";
    const redirectURL = "https://example.org/";
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("example.org", ["93.184.216.35"]);
    const page = { id: 1, url, resourceType: "mainFrame" };

    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, statusCode: 302 }));
    harness.open.noteRedirect({ id: 1, url, redirectURL });
    harness.open.setAllowedOrigins(["https://example.com"], true);
    Assert.isFalse(harness.contents.navigateFrame(redirectURL, true));

    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, url: redirectURL }));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2, url: redirectURL }));
  }

  @TestMethod
  public async opensALocalAddressForThePersonAndItsOwnPageButNotForAnotherSite(): Promise<void> {
    const harness = await OpenWebViewTests.openRouterAsync();
    const own = new FakeWebViewFrame(1, "http://192.168.1.1");
    const other = new FakeWebViewFrame(2, "https://example.com", own);
    const part = { id: 2, url: "http://192.168.1.1/a.js", resourceType: "script", ip: "192.168.1.1", frame: own };

    const parts = [
      await OpenWebViewTests.allowsAsync(harness.open, { ...part, initiatorOrigin: "http://192.168.1.1" }), await harness.open.allowsResponseAsync(part),
      await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 3, initiatorOrigin: "https://example.com" }), await harness.open.allowsResponseAsync({ ...part, id: 3 })
    ];
    const isOwnPrevented = harness.contents.navigateFrame("http://192.168.1.1/next", true, own);
    const isNextAllowed = await OpenWebViewTests.allowsAsync(harness.open, { id: 4, url: "http://192.168.1.1/next", resourceType: "mainFrame" });
    const isOtherPrevented = harness.contents.navigateFrame("http://192.168.1.1/reboot", true, own, other);
    const isFramePrevented = harness.contents.navigateFrame("http://192.168.1.1/menu", false, other, own);
    const isFrameAllowed = await OpenWebViewTests.allowsAsync(harness.open, { id: 5, url: "http://192.168.1.1/menu", resourceType: "subFrame", frame: other });

    Assert.areEqual("true,true,false,false", parts.join(","));
    Assert.areEqual("false,true,false,false,true", [isOwnPrevented, isNextAllowed, isOtherPrevented, isFramePrevented, isFrameAllowed].join(","));
    Assert.areEqual(0, harness.open.navigationPolicy.origins.length);
    Assert.isFalse(harness.open.navigationPolicy.opensLocal);
  }

  @TestMethod
  @TestData("a browser app", true, "true,false,true,true,false,false")
  @TestData("another app", false, "false,true,false,false,false,false")
  public async letsAnInternetPageMoveItsTabToALocalAddressOnlyInABrowserApp(_name: string, isBrowser: boolean, expected: string): Promise<void> {
    const harness = await (isBrowser ? OpenWebViewTests.createLocalHarness() : new OpenWebViewHarness(OpenWebViewTests.DECLARATION)).startAsync();
    const site = new FakeWebViewFrame(1, "https://example.com");
    const page = { url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.contents.show("https://example.com/");

    const byHistory = await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2 });
    const isLinkPrevented = harness.contents.navigateFrame(OpenWebViewTests.ROUTER, true, site);
    const byLink = await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 3, method: "POST" });
    harness.contents.navigateFrame("https://example.com/next", true, site);
    await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 4, url: "https://example.com/next" });
    harness.open.noteRedirect({ id: 4, webContentsId: 7, url: "https://example.com/next", redirectURL: OpenWebViewTests.ROUTER });
    const byRedirect = await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 4 });
    const picture = await OpenWebViewTests.allowsAsync(harness.open, { id: 5, url: `${OpenWebViewTests.ROUTER}a.png`, resourceType: "image", initiatorOrigin: "https://example.com" });
    const module = await harness.open.navigateAsync(OpenWebViewTests.ROUTER);

    Assert.areEqual(expected, [byHistory, isLinkPrevented, byLink, byRedirect, picture, module?.["kind"] === "Started"].join(","));
  }

  @TestMethod
  @TestData("a public name that leads to the local network", "https://intranet.example.com/")
  @TestData("a public name that leads to this computer", "https://here.example.com:1455/")
  @TestData("a public name that leads to a link-local address", "http://link.example.com/")
  @TestData("a name of the local network", "http://nas/")
  @TestData("a name of the local network that leads elsewhere", "http://printer.local/")
  @TestData("an address of the local network", "http://192.168.1.1/")
  @TestData("this computer", "http://localhost:1455/")
  @TestData("a link-local address", "http://169.254.1.1/")
  @TestData("the unspecified address", "http://0.0.0.0:1455/")
  @TestData("a name that isn't found", "https://missing.example/")
  @TestData("another computer on a port of the app's", "http://192.168.1.1:4600/")
  public async opensEveryAddressInAnAppWithoutAgentsWhoeverAsksAndLeavesTheRestToTheEngine(_name: string, url: string): Promise<void> {
    const harness = await OpenWebViewTests.createUnlimitedHarness().startAsync();
    harness.ports = [4600];
    const { origin, host } = new URL(url);
    const ip = OpenWebViewTests.LOCAL_ADDRESSES.get(new URL(url).hostname)?.[0] ?? "192.168.1.29";
    const person = await harness.open.navigateAsync(url, false, undefined, true, false, true);
    const program = await harness.open.navigateAsync(url, false, undefined, false, true, true);
    const module = await harness.open.navigateAsync(url);
    harness.contents.show("https://example.com/");

    const isPrevented = harness.contents.navigateFrame(url, true, new FakeWebViewFrame(1, "https://example.com"));
    const page = { id: 1, url, resourceType: "mainFrame", initiatorOrigin: "https://example.com" };
    const isOpened = await OpenWebViewTests.allowsAsync(harness.open, page) && await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 200 });
    harness.contents.show("https://example.com/");
    const parts: boolean[] = [];
    for (const [index, resourceType] of ["subFrame", "image", "xhr", "script", "webSocket"].entries()) {
      const part = { id: index + 2, url: resourceType === "webSocket" ? `ws://${host}/` : url, resourceType, initiatorOrigin: "https://example.com" };
      parts.push(await OpenWebViewTests.allowsAsync(harness.open, part) && await harness.open.allowsResponseAsync({ ...part, ip: resourceType === "webSocket" ? String.empty : ip }));
    }
    harness.open.noteRedirect({ id: 9, webContentsId: 7, url: "https://example.com/on", redirectURL: url });
    parts.push(await OpenWebViewTests.allowsAsync(harness.open, { id: 9, url, resourceType: "image", initiatorOrigin: "https://example.com" }));

    Assert.areEqual("Started,Started,Started", [person, program, module].map(t => String(t?.["kind"])).join(","), origin);
    Assert.areEqual("false,true", [isPrevented, isOpened].join(","));
    Assert.areEqual("true,true,true,true,true,true", parts.join(","));
    Assert.areEqual(0, harness.session.lookedUp.length);
  }

  @TestMethod
  @TestData("its number", "http://127.0.0.1:4600/")
  @TestData("localhost", "http://localhost:4600/")
  @TestData("the unspecified address", "http://0.0.0.0:4600/")
  @TestData("a public name that leads there", "http://here.example.com:4600/")
  @TestData("a public name that leads elsewhere now", "http://example.com:4600/")
  @TestData("a name of the local network", "http://desk.local:4600/")
  @TestData("a name that isn't found", "http://missing.example:4600/")
  public async keepsTheAppsOwnEndpointsClosedInAnAppWithoutAgentsWhateverTheAnswerSays(_name: string, url: string): Promise<void> {
    const harness = await OpenWebViewTests.createUnlimitedHarness().startAsync();
    const { hostname, origin } = new URL(url);
    harness.ports = [4600];
    harness.session.proxies.set(hostname, "PROXY 10.0.0.1:8080");
    harness.contents.show("https://example.com/");
    const refusal = JSON.stringify({ kind: "Refused", origin, isAppPort: true });
    const asked = [await harness.open.navigateAsync(url, false, undefined, true, false, true), await harness.open.navigateAsync(url)];
    const reached: boolean[] = [];

    for (const [index, resourceType] of ["mainFrame", "subFrame", "image", "xhr", "webSocket"].entries()) {
      const target = resourceType === "webSocket" ? url.replace("http:", "ws:") : url;
      reached.push(await OpenWebViewTests.allowsAsync(harness.open, { id: index, url: target, resourceType, initiatorOrigin: "https://example.com" }));
      const led = { id: index + 10, url: "https://example.com/on", resourceType, initiatorOrigin: "https://example.com" };
      await OpenWebViewTests.allowsAsync(harness.open, led);
      harness.open.noteRedirect({ id: led.id, webContentsId: 7, url: led.url, redirectURL: target });
      reached.push(await OpenWebViewTests.allowsAsync(harness.open, { ...led, url: target }));
      for (const answer of [{}, { ip: "93.184.216.34" }, { ip: "10.0.0.1", fromCache: true }])
        reached.push(await harness.open.allowsResponseAsync({ ...led, id: index + 20, url: target, statusCode: 200, ...answer }));
    }

    const refusals = harness.events.filter(t => t.kind === WebViewEventKind.NavigationRefused).map(t => t.details);
    Assert.areEqual([refusal, refusal].join(), asked.map(t => JSON.stringify(t)).join());
    Assert.areEqual(Array.from({ length: 25 }, () => false).join(","), reached.join(","));
    Assert.isTrue(refusals.length > 0 && refusals.every(t => t["isAppPort"] === true && !Object.hasOwn(t, "isUnreachable")), JSON.stringify(refusals));
    Assert.areEqual(0, harness.session.lookedUp.length);
  }

  @TestMethod
  public async holdsARequestUntilTheAppsPortsAreKnownAndJudgesItByTheNewestOnes(): Promise<void> {
    const read = Promise.withResolvers<void>();
    const harness = await OpenWebViewTests.createUnlimitedHarness(() => read.promise).startAsync();
    harness.arePortsKnown = false;
    harness.contents.show("https://example.com/");
    const image = (id: number, url: string): IWebViewRequest => ({ id, url, resourceType: "image", initiatorOrigin: "https://example.com" });
    const answers: string[] = [];
    const askAsync = async (name: string, url: string, id: number): Promise<unknown> => answers.push(`${name} ${await OpenWebViewTests.allowsAsync(harness.open, image(id, url))}`);

    const asked = [askAsync("site", "https://example.com/a.png", 1), askAsync("endpoint", "https://example.com:4600/a.png", 2)];
    const typed = harness.open.navigateAsync("https://example.com/next");
    await OpenWebViewTests.drainAsync();
    const early = answers.length;
    harness.ports = [4600];
    harness.arePortsKnown = true;
    read.resolve();
    await Promise.all(asked);
    const opened = await typed;

    Assert.areEqual(0, early);
    Assert.areEqual("endpoint false,site true", answers.toSorted((a, b) => a.localeCompare(b)).join(","));
    Assert.areEqual("Started", String(opened?.["kind"]));
  }

  @TestMethod
  @TestData("the app opens an endpoint on a picture's port", true, "https://example.com:4600/", "image", "")
  @TestData("the app opens an endpoint on a page's port", true, "https://example.com:4600/", "mainFrame",
    "{\"address\":\"https://example.com:4600/\",\"origin\":\"https://example.com:4600\",\"isRedirect\":false,\"fromPress\":false,\"isAppPort\":true}")
  @TestData("the runtime is lost", false, "https://example.com/", "image", "")
  public async refusesARequestWhoseAddressBecomesTheAppsOwnWhileItIsJudged(_name: string, areKnown: boolean, url: string, resourceType: string, refused: string): Promise<void> {
    const harness = new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true, pages: true } }), "linux", null, true, false, new SiteGate(), true, () => Promise.resolve());
    harness.open.setAllowedOrigins([], true);
    await harness.startAsync();
    harness.contents.show("https://example.com/");
    const judged = Promise.withResolvers<void>();
    harness.filterCaller.answered = judged.promise;

    const asked = OpenWebViewTests.allowsAsync(harness.open, { id: 1, url, method: "GET", resourceType, initiatorOrigin: "https://example.com" });
    await OpenWebViewTests.drainAsync();
    harness.ports = [4600];
    harness.arePortsKnown = areKnown;
    judged.resolve();

    Assert.isFalse(await asked);
    Assert.areEqual(refused, harness.events.filter(t => t.kind === WebViewEventKind.NavigationRefused).map(t => JSON.stringify(t.details)).join("|"));
  }

  @TestMethod
  public async keepsAViewOfAnAppWithoutAgentsToItsOwnListOfSites(): Promise<void> {
    const harness = await OpenWebViewTests.createUnlimitedHarness().startAsync();
    harness.open.setAllowedOrigins(["https://intranet.example.com"], false);

    const answers = [await harness.open.navigateAsync("https://intranet.example.com/"), await harness.open.navigateAsync("http://192.168.1.1/", false, undefined, true, false, true)];

    Assert.areEqual("Started,Refused", answers.map(t => String(t?.["kind"])).join(","));
  }

  @TestMethod
  @TestData("this computer", "http://127.0.0.1:1455/", true, true)
  @TestData("localhost", "http://localhost:1455/", true, true)
  @TestData("a name of the local network", "http://nas/", true, false)
  @TestData("another app", "http://127.0.0.1:1455/", false, false)
  public async takesAPopUpAtALocalAddressOnlyInABrowserApp(_name: string, url: string, isBrowser: boolean, isTaken: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ newWindows: true, popUps: true }), "linux", null, true, false, new SiteGate(), isBrowser).startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.contents.show("https://example.com/");
    harness.time += 100;
    harness.contents.inputInPage("mouseDown");

    const answer = harness.contents.openWindow(url, "https://example.com/", "new-window", "popup");

    Assert.areEqual(isTaken, answer?.isAllowed === true);
    Assert.areEqual(isBrowser, harness.open.offersLocal);
  }

  @TestMethod
  @TestData("this computer", "http://127.0.0.1:1455/", true, "Started")
  @TestData("localhost", "http://localhost:1455/", true, "Started")
  @TestData("a name of the local network", "http://nas/", true, "Refused")
  @TestData("another app", "http://127.0.0.1:1455/", false, "Refused")
  public async opensALocalAddressAPageChoseButNoName(_name: string, url: string, isBrowser: boolean, kind: string): Promise<void> {
    const harness = await (isBrowser ? OpenWebViewTests.createLocalHarness() : new OpenWebViewHarness(OpenWebViewTests.DECLARATION)).startAsync();
    harness.open.setAllowedOrigins([], true);

    const answer = await harness.open.navigateAsync(url, false, undefined, true, false, isBrowser, new WebViewPageLead("https://example.com", null));

    Assert.areEqual(kind, String(answer?.["kind"]));
    Assert.areEqual(0, harness.session.lookedUp.filter(t => t === "nas").length);
  }

  @TestMethod
  @TestData("its number", "http://127.0.0.1:4600/")
  @TestData("another loopback number", "http://127.0.0.2:4600/")
  @TestData("its number in the newer form", "http://[::1]:4600/")
  @TestData("its number within the newer form", "http://[::ffff:127.0.0.1]:4600/")
  @TestData("localhost", "http://localhost:4600/")
  @TestData("localhost with a dot", "http://localhost.:4600/")
  @TestData("a name under localhost", "http://x.localhost:4600/")
  public async refusesAPortOfTheAppToAPageThatLeadsATabOrANewTabThere(_name: string, url: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.ports = [4600];
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const site = { id: 1, url: "https://example.com/", resourceType: "mainFrame" };

    await harness.open.navigateAsync(url, false, undefined, true, false, true, new WebViewPageLead("https://example.com", null));
    const isNewTabAllowed = await OpenWebViewTests.allowsAsync(harness.open, { ...site, id: 2, url });
    harness.contents.show(site.url);
    const isMoveAllowed = await OpenWebViewTests.allowsAsync(harness.open, { ...site, id: 3, url });
    const isSiteAllowed = await OpenWebViewTests.allowsAsync(harness.open, site);
    harness.open.noteRedirect({ ...site, redirectURL: url });
    const isRedirectAllowed = await OpenWebViewTests.allowsAsync(harness.open, { ...site, url });

    Assert.areEqual("false,false,true,false", [isNewTabAllowed, isMoveAllowed, isSiteAllowed, isRedirectAllowed].join(","));
  }

  @TestMethod
  @TestData("a port of the app", "http://127.0.0.1:4600/")
  @TestData("a name of the local network", "http://nas/")
  @TestData("another tool", "http://127.0.0.1:1455/next")
  public async sendsAFormOnOnlyWhereAPageMayLead(name: string, url: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const tool = "http://127.0.0.1:1455/";
    const sent = { id: 1, url: tool, resourceType: "mainFrame", method: "POST" };
    harness.ports = [4600];
    harness.open.setAllowedOrigins([], true);

    await harness.open.navigateAsync(tool, false, undefined, true, false, true,
      new WebViewPageLead("https://example.com", new WebViewSentForm(tool, "application/x-www-form-urlencoded", [new TextEncoder().encode("code=1")])));
    const isSent = await OpenWebViewTests.allowsAsync(harness.open, sent) && await harness.open.allowsResponseAsync({ ...sent, ip: "127.0.0.1", statusCode: 307 });
    harness.open.noteRedirect({ ...sent, redirectURL: url });
    const isSentOn = await OpenWebViewTests.allowsAsync(harness.open, { ...sent, url });

    Assert.isTrue(isSent);
    Assert.areEqual(name === "another tool", isSentOn);
    Assert.areEqual(0, harness.session.lookedUp.filter(t => t === "nas").length);
  }

  @TestMethod
  @TestData("192.168.1.21")
  @TestData("fd00::21")
  public async opensAnInternalSiteByItsOrdinaryNameForThePerson(address: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", [address]);
    harness.session.proxies.set("intranet.example.com", "DIRECT");
    const url = "https://intranet.example.com/";

    const answer = await harness.open.navigateAsync(url, false, undefined, true, false, true);

    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.isTrue(harness.contents.calls.includes(`load ${url}`));
    const request = { id: 1, url, resourceType: "mainFrame" };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, request));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...request, ip: address, statusCode: 200 }));
  }

  @TestMethod
  @TestData(WebViewAction.Reload)
  @TestData(WebViewAction.Back)
  @TestData(WebViewAction.Forward)
  public async checksTheNewAddressWhenThePersonReturnsToAnInternalSite(action: WebViewAction): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const url = "https://intranet.example.com/";
    const page = { id: 1, url, resourceType: "mainFrame" };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    await harness.open.navigateAsync(url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip: "192.168.1.21", statusCode: 200 }));
    harness.contents.show(url);
    if (action !== WebViewAction.Reload) {
      harness.contents.show("https://example.com/");
      harness.contents.history = [url, "https://example.com/", url];
      harness.contents.index = 1;
    }
    harness.session.addresses.set("intranet.example.com", ["fd00::22"]);

    const answer = await harness.open.actAsync(action, harness.open.personPolicy, true);

    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2 }));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, id: 2, ip: "fd00::22", statusCode: 200 }));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async restoresAnInternalNameOnlyForAnExplicitOpeningOfItsSavedAddress(isExplicit: boolean): Promise<void> {
    const url = "https://intranet.example.com/report";
    const history = new WebViewHistory([{ url, title: "Report" }], 0);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", new WebViewSavedSession(history, null), undefined, undefined, undefined, true);
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    const answer = await harness.open.navigateAsync(url, true, undefined, false, true, isExplicit);
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(isExplicit ? "Started" : "Refused", String(answer?.["kind"]));
    Assert.areEqual(isExplicit, contents.calls.some(t => t.startsWith("restore")));
    Assert.areEqual(isExplicit, await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url, resourceType: "mainFrame" }));
  }

  @TestMethod
  @TestData("press")
  @TestData("control")
  @TestData("no change")
  public async keepsAPublicNavigationWhileLookingUpTheSite(way: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, contents, session } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    const url = "https://public.example.com/report";
    open.setAllowedOrigins([], true);
    contents.show(main.origin + "/");
    if (way === "control")
      Assert.isTrue(await open.setControlledAsync(true));
    else {
      contents.inputInPage("mouseDown");
      contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: url });
    }
    const held = Promise.withResolvers<readonly string[]>();
    session.lookups.set("public.example.com", held.promise);
    Assert.isFalse(contents.navigateFrame(url, true, main));
    const request = OpenWebViewTests.allowsAsync(open, { id: 1, url, resourceType: "mainFrame", method: "GET", frame: main, initiatorOrigin: main.origin });
    await Condition.waitAsync(() => session.lookedUp.includes("public.example.com"));
    if (way === "press")
      contents.inputInPage("mouseDown");
    if (way === "control")
      Assert.isTrue(await open.setControlledAsync(true));
    held.resolve(["93.184.216.34"]);

    Assert.isTrue(await request);
    Assert.areEqual(0, session.freshLookups.length);
  }

  @TestMethod
  public async refusesTheOpeningWhenTheFreshNetworkLookupFails(): Promise<void> {
    const { open, contents, session } = await OpenWebViewTests.createLocalHarness().startAsync();
    const host = "office.example.com";
    const origin = "https://" + host;
    const cached = Promise.withResolvers<readonly string[]>();
    session.lookups.set(host, cached.promise);
    open.setAllowedOrigins([origin], true, [origin]);
    const opening = open.navigateAsync(origin + "/report", false, undefined, true, false, true);
    await Condition.waitAsync(() => session.lookedUp.includes(host));
    session.lookups.delete(host);
    cached.resolve(["192.168.1.21"]);

    const result = await opening;
    Assert.areEqual("Refused", result?.["kind"]);
    Assert.isTrue(Object.isUndefined(result?.["isOnNetwork"]));
    Assert.areEqual(host, session.freshLookups.join(","));
    Assert.isFalse(contents.calls.includes("load " + origin + "/report"));
  }

  @TestMethod
  @TestData("form")
  @TestData("script")
  @TestData("reload")
  public async letsTheShownNetworkPageNavigateOnItsOwnOrigin(way: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, contents, session } = harness;
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    session.addresses.set("intranet.example.com", [ip]);
    open.setAllowedOrigins([], true);
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    contents.show(page.url);
    const frame = new FakeWebViewFrame(1, origin);
    const url = way === "reload" ? page.url : origin + "/report";
    Assert.isFalse(contents.navigateFrame(url, true, frame));
    const next = { id: 2, url, resourceType: "mainFrame", method: way === "form" ? "POST" : "GET", frame, initiatorOrigin: origin };

    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, next));
    Assert.isTrue(await open.allowsResponseAsync({ ...next, ip, statusCode: 200 }));
  }

  @TestMethod
  @TestData("link", true)
  @TestData("script", false)
  @TestData("another address", false)
  @TestData("another frame", false)
  @TestData("form", false)
  @TestData("another press", false)
  @TestData("expired", false)
  @TestData("document replaced", false)
  public async opensAnInternalLinkOnlyForTheRecordedPressAndOnlyOnce(way: string, opens: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const main = new FakeWebViewFrame(1, "https://example.com");
    const url = "https://intranet.example.com/report";
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    harness.contents.show(main.origin + "/");
    harness.contents.inputInPage("mouseDown");
    if (way !== "script")
      harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: url });
    const initiator = way === "another frame" ? new FakeWebViewFrame(2, main.origin) : main;
    Assert.isFalse(harness.contents.navigateFrame(url, true, main, initiator));
    if (way === "another press")
      harness.contents.inputInPage("mouseDown");
    if (way === "expired")
      harness.time = 5001;
    const page = { id: 1, url: way === "another address" ? url + "/other" : url, resourceType: "mainFrame",
      method: way === "form" ? "POST" : "GET", frame: main, initiatorOrigin: main.origin };

    const held = Promise.withResolvers<readonly string[]>();
    if (way === "document replaced")
      harness.session.lookups.set("intranet.example.com", held.promise);
    const request = OpenWebViewTests.allowsAsync(harness.open, page);
    if (way === "document replaced")
      harness.contents.show(main.origin + "/next");
    held.resolve(["192.168.1.21"]);

    Assert.areEqual(opens, await request);
    if (opens)
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip: "192.168.1.21", statusCode: 200 }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2, url, method: "GET" }));
  }

  @TestMethod
  @TestData("upgrade", true, false)
  @TestData("approved", true, false)
  @TestData("unlisted", false, true)
  @TestData("other port", false, true)
  @TestData("changed address", false, false)
  public async checksTheDestinationOfThePersonsNetworkRedirect(way: string, opens: boolean, asks: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, session } = harness;
    const site = "https://reports.example.com";
    const ip = "192.168.1.21";
    const page = { id: 1, url: "http://intranet.example.com/", method: "GET", resourceType: "mainFrame" };
    const target = way === "upgrade" || way === "changed address" ? "https://intranet.example.com" : way === "other port" ? site + ":8443" : site;
    const next = { ...page, url: target + "/report" };
    session.addresses.set("intranet.example.com", [ip]);
    session.addresses.set("reports.example.com", ["192.168.1.22"]);
    open.setAllowedOrigins([], true, way === "unlisted" ? [] : [site]);
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 302 }));
    if (way === "changed address")
      session.addresses.set("intranet.example.com", ["192.168.1.23"]);
    open.noteRedirect({ ...page, redirectURL: next.url });
    harness.events.length = 0;

    Assert.areEqual(opens, await OpenWebViewTests.allowsAsync(open, next));
    Assert.areEqual(asks, harness.describe().includes('"isOnNetwork":true'));
    if (asks)
      Assert.isTrue(harness.describe().includes(`"origin":"${target}"`));
    if (opens)
      Assert.isTrue(await open.allowsResponseAsync({ ...next, ip: way === "upgrade" ? ip : "192.168.1.22", statusCode: 200 }));
  }

  @TestMethod
  @TestData("script", true)
  @TestData("form", true)
  @TestData("redirect", true)
  @TestData("expired", false)
  @TestData("cancelled", false)
  public async returnsOnceAfterSeveralPublicSignInSteps(way: string, returns: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, contents, session } = harness;
    const origin = "https://intranet.example.com";
    const provider = "https://example.com";
    const ip = "192.168.1.21";
    const page = { id: 1, url: origin + "/", method: "GET", resourceType: "mainFrame" };
    session.addresses.set("intranet.example.com", [ip]);
    session.addresses.set("example.com", ["93.184.216.34"]);
    session.addresses.set("example.org", ["93.184.216.35"]);
    open.setAllowedOrigins([], true);
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    const leavesPage = way === "script" || way === "form";
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: leavesPage ? 200 : 302 }));
    const frame = new FakeWebViewFrame(1, origin);
    const login = { ...page, id: leavesPage ? 2 : 1, url: provider + "/login", method: way === "form" ? "POST" : "GET", frame, initiatorOrigin: origin };
    if (leavesPage) {
      contents.show(page.url);
      open.noteRequestEnd(page.id, false);
      contents.emit("did-stop-loading");
      Assert.isFalse(contents.navigateFrame(login.url, true, frame));
    }
    else
      open.noteRedirect({ ...page, redirectURL: login.url });
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, login));
    Assert.isTrue(await open.allowsResponseAsync({ ...login, ip: "93.184.216.34", statusCode: 200 }));
    contents.show(login.url);
    open.noteRequestEnd(login.id, false);
    contents.emit("did-stop-loading");
    const password = { ...login, id: 3, url: provider + "/password", method: "POST", frame: new FakeWebViewFrame(1, provider), initiatorOrigin: provider };
    contents.inputInPage("mouseDown");
    Assert.isFalse(contents.navigateFrame(password.url, true, password.frame));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, password));
    Assert.isTrue(await open.allowsResponseAsync({ ...password, ip: "93.184.216.34", statusCode: 200 }));
    contents.show(password.url);
    open.noteRequestEnd(password.id, false);
    contents.emit("did-stop-loading");
    const confirm = { ...password, id: 4, url: "https://example.org/confirm" };
    contents.inputInPage("mouseDown");
    Assert.isFalse(contents.navigateFrame(confirm.url, true, confirm.frame));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, confirm));
    Assert.isTrue(await open.allowsResponseAsync({ ...confirm, ip: "93.184.216.35", statusCode: 303 }));
    const back = { ...page, id: confirm.id, url: origin + "/report" };
    open.noteRedirect({ ...confirm, redirectURL: back.url });
    harness.time = way === "expired" ? 600_001 : 599_999;
    if (way === "cancelled")
      open.noteRequestEnd(confirm.id, true);

    Assert.areEqual(returns, await OpenWebViewTests.allowsAsync(open, back));
  }

  @TestMethod
  @TestData("same site", true)
  @TestData("unverified", false)
  @TestData("sign in", true)
  @TestData("another port", false)
  @TestData("another scheme", false)
  @TestData("another request", false)
  @TestData("expired", false)
  @TestData("address changed", false)
  @TestData("cancelled", false)
  @TestData("post", false)
  public async allowsOneReturnFromSignInToTheInternalSiteThePersonOpened(way: string, returns: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    const page = { id: 1, url: origin + "/start", method: "GET", resourceType: "mainFrame" };
    const login = { ...page, url: "https://example.com/login" };
    const target = way === "another port" ? origin + ":8443" : way === "another scheme" ? "http://intranet.example.com" : origin;
    const back = { ...page, url: target + "/report", id: way === "another request" ? 2 : 1, method: way === "post" ? "POST" : "GET" };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", [ip]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    if (way !== "unverified")
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 302 }));
    if (way !== "same site") {
      harness.open.noteRedirect({ ...page, redirectURL: login.url });
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, login));
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...login, ip: "93.184.216.34", statusCode: 302 }));
    }
    harness.open.noteRedirect({ ...way === "same site" ? page : login, redirectURL: back.url });
    if (way === "expired")
      harness.time = 600_001;
    if (way === "address changed")
      harness.session.addresses.set("intranet.example.com", ["192.168.1.22"]);
    if (way === "cancelled")
      harness.open.noteRequestEnd(1, true);

    Assert.areEqual(returns, await OpenWebViewTests.allowsAsync(harness.open, back));
    if (way === "sign in") {
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...back, ip, statusCode: 302 }));
      harness.open.noteRedirect({ ...back, redirectURL: login.url });
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, login));
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...login, ip: "93.184.216.34", statusCode: 302 }));
      harness.open.noteRedirect({ ...login, redirectURL: back.url });
      Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, back));
    }
  }

  @TestMethod
  @TestData("provider", true)
  @TestData("intermediate", false)
  @TestData("back at provider", true)
  @TestData("not a form", false)
  @TestData("child", false)
  @TestData("expired", false)
  @TestData("different sender", false)
  @TestData("different destination", false)
  @TestData("unverified", false)
  public async acceptsOneTopLevelFormFromTheOriginalSignInProvider(way: string, accepts: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, contents, session } = harness;
    const origin = "https://intranet.example.com";
    const provider = "https://example.com";
    const ip = "192.168.1.21";
    const page = { id: 1, url: origin + "/", method: "GET", resourceType: "mainFrame" };
    const login = { ...page, url: provider + "/login" };
    session.addresses.set("intranet.example.com", [ip]);
    session.addresses.set("example.com", ["93.184.216.34"]);
    open.setAllowedOrigins([], true);
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 302 }));
    open.noteRedirect({ ...page, redirectURL: login.url });
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, login));
    if (way !== "unverified")
      Assert.isTrue(await open.allowsResponseAsync({ ...login, ip: "93.184.216.34", statusCode: 200 }));
    contents.show(login.url);
    contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: login.url } });
    open.noteRequestEnd(login.id, false);
    contents.emit("did-stop-loading");
    let sender = provider;
    let id = 2;
    if (way === "intermediate" || way === "back at provider") {
      session.addresses.set("example.org", ["93.184.216.35"]);
      const steps = way === "intermediate" ? ["https://example.org"] : ["https://example.org", provider];
      for (const step of steps) {
        const from = new FakeWebViewFrame(1, sender);
        const request = { ...login, id: id++, url: step + "/confirm", frame: from, initiatorOrigin: sender };
        contents.inputInPage("mouseDown");
        Assert.isFalse(contents.navigateFrame(request.url, true, from));
        Assert.isTrue(await OpenWebViewTests.allowsAsync(open, request));
        Assert.isTrue(await open.allowsResponseAsync({ ...request, ip: step === provider ? "93.184.216.34" : "93.184.216.35", statusCode: 200 }));
        contents.show(request.url);
        open.noteRequestEnd(request.id, false);
        contents.emit("did-stop-loading");
        sender = step;
      }
    }
    const frame = new FakeWebViewFrame(1, sender);
    const url = (way === "different destination" ? origin + ":8443" : origin) + "/finish";
    const back = { id, url, method: "POST", resourceType: "mainFrame", frame, initiatorOrigin: way === "different sender" ? "https://example.org" : sender };
    harness.time = way === "expired" ? 600_001 : 599_999;
    if (way !== "not a form")
      contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: way === "child" ? "child" : "main", url, reason: "formSubmissionPost", disposition: "currentTab" });
    Assert.isFalse(contents.navigateFrame(url, true, frame));

    Assert.areEqual(accepts, await OpenWebViewTests.allowsAsync(open, back));
    if (accepts) {
      Assert.isTrue(await open.allowsResponseAsync({ ...back, ip, statusCode: 307 }));
      open.noteRedirect({ ...back, redirectURL: origin + "/again" });
      Assert.isFalse(await OpenWebViewTests.allowsAsync(open, { ...back, url: origin + "/again" }));
    }
    open.noteRequestEnd(back.id, true);
    Assert.isFalse(await OpenWebViewTests.allowsAsync(open, { ...back, id: id + 1, method: "GET" }));
  }

  @TestMethod
  @TestData("submit", true)
  @TestData("automatic", false)
  @TestData("unanswered", false)
  @TestData("replacement", false)
  @TestData("child", false)
  @TestData("another site", true)
  @TestData("late", false)
  public async acceptsOnlyThePersonsReturnFromTheShownSignInPage(way: string, returns: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const provider = "https://example.com";
    const page = { id: 1, url: origin + "/start", method: "GET", resourceType: "mainFrame" };
    const login = { ...page, url: provider + "/login" };
    const frame = new FakeWebViewFrame(1, provider);
    const send = { ...login, id: 2, url: (way === "another site" ? "https://example.org" : provider) + "/submit", method: "POST", frame, initiatorOrigin: provider };
    const back = { ...page, id: send.id, url: origin + "/report" };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("example.org", ["93.184.216.35"]);
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip: "192.168.1.21", statusCode: 302 }));
    harness.open.noteRedirect({ ...page, redirectURL: login.url });
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, login));
    if (way !== "unanswered")
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...login, ip: "93.184.216.34", statusCode: 200 }));
    harness.contents.show(login.url);
    harness.open.noteRequestEnd(login.id, false);
    harness.contents.emit("did-stop-loading");
    if (way === "replacement")
      harness.contents.show(login.url);
    if (way === "late")
      harness.time = 600_001;
    if (way !== "automatic")
      harness.contents.inputInPage("mouseDown");
    const initiator = way === "child" ? new FakeWebViewFrame(2, provider, frame) : frame;
    Assert.isFalse(harness.contents.navigateFrame(send.url, true, frame, initiator));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, send));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...send, ip: way === "another site" ? "93.184.216.35" : "93.184.216.34", statusCode: 303 }));
    harness.open.noteRedirect({ ...send, redirectURL: back.url });

    Assert.areEqual(returns, await OpenWebViewTests.allowsAsync(harness.open, back));
    if (returns) {
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...back, ip: "192.168.1.21", statusCode: 302 }));
      harness.open.noteRedirect({ ...back, redirectURL: login.url });
      const next = { ...login, id: send.id };
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, next));
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...next, ip: "93.184.216.34", statusCode: 302 }));
      harness.open.noteRedirect({ ...next, redirectURL: back.url });
      Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, back));
    }
  }

  @TestMethod
  @TestData("https://intranet.example.com/app.js", "script", true)
  @TestData("wss://intranet.example.com/live", "webSocket", true)
  @TestData("ws://intranet.example.com/live", "webSocket", false)
  @TestData("https://intranet.example.com:8443/app.js", "script", false)
  @TestData("https://other.example.com/app.js", "script", false)
  public async confinesAutomaticNetworkRequestsToTheVerifiedDocument(url: string, resourceType: string, isAllowed: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    for (const host of ["intranet.example.com", "other.example.com"]) {
      harness.session.addresses.set(host, [ip]);
      harness.session.proxies.set(host, "DIRECT");
    }
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    const frame = new FakeWebViewFrame(1, origin);
    const part = { url, resourceType, webContentsId: 7, initiatorOrigin: origin, frame };
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 2 }));

    harness.contents.show(page.url);
    Assert.areEqual(isAllowed, await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 3 }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 4, frame: null }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 5, initiatorOrigin: "https://example.com" }));
    harness.contents.show(origin + "/next");
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 6 }));
  }

  @TestMethod
  @TestData("https", true, true)
  @TestData("http", false, false)
  @TestData("exception", false, false)
  @TestData("late exception", true, false)
  @TestData("old peer", true, false)
  @TestData("cache", true, false)
  @TestData("mixed", false, false)
  @TestData("proxy", false, false)
  @TestData("socket", false, false)
  public async checksEachNewPrivatePeerOfTheSameSecureSite(way: string, sends: boolean, shows: boolean): Promise<void> {
    const book = new WebViewCertificateBook();
    const { open, session, contents } = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(), true, null, false, book).startAsync();
    const host = "intranet.example.com";
    const origin = (way === "http" ? "http://" : "https://") + host;
    const ip = "192.168.1.21";
    const peer = "192.168.1.22";
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    open.setAllowedOrigins([], true);
    session.addresses.set(host, [ip]);
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    contents.show(page.url);
    session.addresses.set(host, way === "mixed" ? [peer, "93.184.216.34"] : [peer]);
    if (way === "proxy")
      session.proxies.set(host, "PROXY proxy.example.com:8080");
    const exception = new WebViewCertificateRefusal(origin, host, "ERR_CERT_AUTHORITY_INVALID", "A");
    if (way === "exception")
      book.accept(exception);
    const part = { id: 2, url: way === "socket" ? "wss://" + host + "/live" : origin + "/app.js", resourceType: way === "socket" ? "webSocket" : "script",
      webContentsId: 7, initiatorOrigin: origin, frame: new FakeWebViewFrame(1, origin) };

    Assert.areEqual(sends, await OpenWebViewTests.allowsAsync(open, part));
    if (way === "late exception")
      book.accept(exception);
    if (sends)
      Assert.areEqual(shows, await open.allowsResponseAsync({ ...part, ip: way === "old peer" ? ip : peer, fromCache: way === "cache", statusCode: 200 }));
  }

  @TestMethod
  public async refusesAnAutomaticNetworkSocketAfterAPageCertificateException(): Promise<void> {
    const book = new WebViewCertificateBook();
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(), true, null, false, book).startAsync();
    harness.open.setAllowedOrigins([], true);
    const host = "intranet.example.com";
    const origin = "https://" + host;
    const ip = "192.168.1.21";
    harness.session.addresses.set(host, [ip]);
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    harness.contents.show(page.url);
    Assert.isTrue(harness.open.needsNetworkReopen);
    const socket = { url: "wss://" + host + "/live", resourceType: "webSocket", webContentsId: 7, initiatorOrigin: origin, frame: new FakeWebViewFrame(1, origin) };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...socket, id: 2 }));

    book.accept(new WebViewCertificateRefusal(origin, host, "ERR_CERT_AUTHORITY_INVALID", "A"));

    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...socket, id: 3 }));
  }

  @TestMethod
  @TestData("person opens a page")
  @TestData("control ends")
  public async dropsAnInputWaitingForItsTurnWhenTheNetworkPageBecomesPrivate(way: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS, "linux", null, true, false, new SiteGate(), true).startAsync();
    const held = Promise.withResolvers<unknown>();
    const origin = "https://intranet.example.com";
    harness.open.setAllowedOrigins([], true, [origin]);
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    if (way === "control ends") {
      Assert.isTrue(await harness.open.setControlledAsync(true));
      const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
      await harness.open.navigateAsync(page.url);
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip: "192.168.1.21", statusCode: 200 }));
      harness.contents.show(page.url);
    }
    harness.pressOrder.noteWindow({ type: "mouseUp", button: "left", clickCount: 1, x: 250, y: 160 }, () => held.promise);
    const input = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 1, y: 2, button: "left" }, 1000);

    if (way === "control ends")
      Assert.isTrue(await harness.open.setControlledAsync(false));
    else
      await harness.open.navigateAsync(origin + "/", false, undefined, true, false, true);
    held.resolve([]);

    Assert.areEqual("1 null NotAllowed", OpenWebViewTests.describe(await input));
    Assert.isFalse(harness.contents.debugger.methods().includes(OpenWebViewTests.MOUSE));
  }

  @TestMethod
  @TestData("first")
  @TestData("reload")
  @TestData("replaced")
  public async waitsForTheNetworkDocumentBeforeItsFirstScript(way: string): Promise<void> {
    const { open, contents, session } = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    session.addresses.set("intranet.example.com", [ip]);
    open.setAllowedOrigins([], true);
    if (way === "reload") {
      await open.navigateAsync(page.url, false, undefined, true, false, true);
      Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
      Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
      contents.show(page.url);
    }
    const next = { ...page, id: 2 };
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    contents.loading = true;
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, next));
    Assert.isTrue(await open.allowsResponseAsync({ ...next, ip, statusCode: 200 }));
    const part = { id: 3, url: origin + "/app.js", resourceType: "script", webContentsId: 7, initiatorOrigin: origin, frame: new FakeWebViewFrame(1, origin) };
    const before = session.lookedUp.length;
    const request = OpenWebViewTests.allowsAsync(open, part);
    await OpenWebViewTests.drainAsync();
    const early = session.lookedUp.length - before;
    contents.show(way === "replaced" ? "https://example.com/" : page.url);

    Assert.areEqual(0, early);
    Assert.areEqual(way !== "replaced", await request);
  }

  @TestMethod
  @TestData("reload")
  @TestData("process")
  @TestData("changed site")
  public async checksTheNetworkPageAgainWhenTheCameraIsTakenBack(way: string): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ permissions: ["Camera", "Microphone"] });
    const harness = await new OpenWebViewHarness(declaration, "linux", null, true, false, new SiteGate(), true).startAsync();
    const { open, contents, session } = harness;
    const ip = "192.168.1.21";
    const page = { id: 1, url: "https://example.com/a", resourceType: "mainFrame" };
    session.addresses.set("example.com", [ip]);
    open.setAllowedOrigins([], true);
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    OpenWebViewTests.commitCall(contents, "first");
    await harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow)]);
    Assert.isTrue(await open.permissions.requestAsync([WebViewPermission.Camera], { requestingUrl: page.url, isMainFrame: true }));
    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    if (way === "process") {
      harness.waits.elapse(1000);
      await OpenWebViewTests.drainAsync();
      contents.emit("render-process-gone", {}, { reason: "killed" });
    }
    else {
      OpenWebViewTests.pauseRequest(contents, "1", "main", "empty");
      OpenWebViewTests.commitCall(contents, "empty");
    }
    await taken;
    await OpenWebViewTests.drainAsync();

    if (way === "changed site") {
      session.addresses.set("other.example.com", [ip]);
      contents.url = "https://other.example.com/a";
      contents.emit("did-stop-loading");
      Assert.isFalse(await OpenWebViewTests.allowsAsync(open, { ...page, id: 2, url: contents.url }));
      return;
    }
    if (way === "reload")
      contents.emit("did-stop-loading");
    Assert.areEqual(2, contents.calls.filter(t => t === "reload").length);
    const next = { ...page, id: 2 };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, next));
    Assert.isTrue(await open.allowsResponseAsync({ ...next, ip, statusCode: 200 }));
  }

  @TestMethod
  @TestData("blocked")
  @TestData("stop")
  @TestData("cancelled")
  public async checksADroppedNetworkOpeningAgainBeforeSendingIt(way: string): Promise<void> {
    const { open, contents, session } = await OpenWebViewTests.createLocalHarness().startAsync();
    const first = { id: 1, url: "https://example.com/a", resourceType: "mainFrame", method: "GET" };
    const next = { ...first, id: 2, url: "https://intranet.example.com/b" };
    session.addresses.set("example.com", ["93.184.216.34"]);
    session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    open.setAllowedOrigins([], true);
    await open.navigateAsync(first.url);
    contents.loading = true;
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, first));
    Assert.isTrue(await open.allowsResponseAsync({ ...first, ip: "93.184.216.34", statusCode: 200 }));
    await open.navigateAsync(next.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, next));
    contents.show(first.url);
    if (way !== "stop")
      open.noteRequestEnd(2, false, true);
    if (way !== "blocked") {
      contents.loading = false;
      contents.emit("did-stop-loading");
    }

    Assert.areEqual(2, contents.calls.filter(t => t === "load " + next.url).length);
    Assert.areEqual(way !== "cancelled", await OpenWebViewTests.allowsAsync(open, { ...next, id: 3 }));
  }

  @TestMethod
  public async leavesThePublicDocumentAvailableAfterANetworkDownload(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, contents, session } = harness;
    const url = "https://intranet.example.com/file";
    open.setAllowedOrigins([], true);
    session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    contents.show("https://example.com/");
    await open.navigateAsync(url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, { id: 1, url, resourceType: "mainFrame" }));
    Assert.isTrue(open.needsNetworkReopen);

    open.noteRequestEnd(1, true);
    contents.emit("did-stop-loading");

    Assert.isFalse(open.needsNetworkReopen);
    Assert.isTrue(await open.setControlledAsync(true));
  }

  @TestMethod
  @TestData("keep")
  @TestData("withdraw")
  @TestData("beforeunload")
  public async tracksTheApprovedDocumentWhenPublicNavigationEnds(way: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, contents, session } = harness;
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    session.addresses.set("intranet.example.com", [ip]);
    open.setAllowedOrigins([origin], true, [origin]);
    Assert.isTrue(await open.setControlledAsync(true));
    await open.navigateAsync(page.url);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    contents.show(page.url);

    if (way === "beforeunload") {
      let left = false;
      contents.onNavigate = () => {
        left = contents.prevent("will-prevent-unload");
      };
      Assert.isTrue(await open.withdrawNetworkAsync(new Set([origin]), true));
      Assert.isTrue(left);
      Assert.isFalse(contents.prevent("will-prevent-unload"));
      return;
    }
    open.setAllowedOrigins([origin], false, [origin]);
    if (way === "keep") {
      const frame = new FakeWebViewFrame(1, origin);
      Assert.isTrue(await OpenWebViewTests.allowsAsync(open, {
        id: 2, url: origin + "/style.css", resourceType: "stylesheet", webContentsId: 7, initiatorOrigin: origin, frame
      }));
    }
    Assert.isTrue(await open.withdrawNetworkAsync(new Set([origin]), true));
    Assert.isTrue(contents.calls.includes("load about:blank"));
  }

  @TestMethod
  public async withdrawsApprovalEvenAfterTheGuestHasGone(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    harness.open.setAllowedOrigins([], true, [origin]);
    harness.contents.destroyed = true;

    Assert.isTrue(await harness.open.withdrawNetworkAsync(new Set([origin]), true));
  }

  @TestMethod
  @TestData("listed", true)
  @TestData("other port", false)
  @TestData("other source", false)
  @TestData("unlisted", false)
  @TestData("socket", false)
  @TestData("changed page", false)
  @TestData("removed during lookup", false)
  @TestData("changed peer", true)
  @TestData("removed during response", true)
  @TestData("removed after response", true)
  public async checksBothSitesWhenAnInternalPageUsesAnotherListedSite(way: string, isAllowed: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const site = "https://reports.example.com";
    const ip = "192.168.1.21";
    const peer = "192.168.1.22";
    harness.open.setAllowedOrigins([], true, way === "unlisted" ? [] : [site]);
    harness.session.addresses.set("intranet.example.com", [ip]);
    harness.session.addresses.set("reports.example.com", [peer]);
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    harness.contents.show(page.url);
    const url = way === "socket" ? "wss://reports.example.com/live" : site + (way === "other port" ? ":8443/report" : "/report");
    const frame = new FakeWebViewFrame(1, way === "other source" ? "https://example.com" : origin);
    const part = { id: 2, url, resourceType: way === "socket" ? "webSocket" : "xhr", webContentsId: 7, initiatorOrigin: origin, frame };
    const lookup = Promise.withResolvers<readonly string[]>();
    const sites = new Set([site]);
    const held = way === "changed page" || way === "removed during lookup";
    if (held)
      harness.session.lookups.set("reports.example.com", lookup.promise);

    const request = OpenWebViewTests.allowsAsync(harness.open, part);
    if (held) {
      await Condition.waitAsync(() => harness.session.lookedUp.includes("reports.example.com"));
      if (way === "changed page")
        harness.contents.show(origin + "/next");
      else {
        Assert.isTrue(await harness.open.withdrawNetworkAsync(sites, true));
        harness.open.setAllowedOrigins([], true, [site]);
      }
      lookup.resolve([peer]);
    }
    Assert.areEqual(isAllowed, await request);
    if (!isAllowed)
      return;
    const response = { ...part, ip: peer, statusCode: 200 };
    if (way === "changed peer")
      Assert.isFalse(await harness.open.allowsResponseAsync({ ...response, ip }));
    else if (way === "removed during response") {
      const gate = Promise.withResolvers<boolean>();
      const answer = harness.open.allowsResponseAsync(response, gate.promise);
      Assert.isTrue(await harness.open.withdrawNetworkAsync(sites, true));
      gate.resolve(true);
      Assert.isFalse(await answer);
    }
    else {
      Assert.isTrue(await harness.open.allowsResponseAsync(response));
      if (way === "removed after response") {
        harness.open.noteRequestEnd(part.id, false);
        Assert.isTrue(await harness.open.withdrawNetworkAsync(sites, true));
        Assert.isTrue(harness.contents.calls.includes("load about:blank"));
      }
    }
  }

  @TestMethod
  public async letsAnApprovedNetworkFrameLoadItsOwnScript(): Promise<void> {
    const { open, contents, session } = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const site = "https://reports.example.com";
    const ip = "192.168.1.21";
    const peer = "192.168.1.22";
    session.addresses.set("intranet.example.com", [ip]);
    session.addresses.set("reports.example.com", [peer]);
    open.setAllowedOrigins([], true, [site]);
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    contents.show(page.url);
    const top = new FakeWebViewFrame(1, origin);
    const frame = new FakeWebViewFrame(2, "null", top);
    const child = { id: 2, url: site + "/frame", resourceType: "subFrame", webContentsId: 7, initiatorOrigin: origin, frame };
    contents.navigateFrame(child.url, false, frame, top);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, child));
    Assert.isTrue(await open.allowsResponseAsync({ ...child, ip: peer, statusCode: 200 }));

    const script = { id: 3, url: site + "/app.js", resourceType: "script", webContentsId: 7, initiatorOrigin: site, frame: new FakeWebViewFrame(2, site, top) };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, script));
    Assert.isTrue(await open.allowsResponseAsync({ ...script, ip: peer, statusCode: 200 }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(open, { ...script, id: 4, url: origin + "/app.js" }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(open, { ...script, id: 5, frame: new FakeWebViewFrame(3, site, top) }));
    const next = { ...child, id: 6, url: site + "/next", frame: script.frame, initiatorOrigin: site };
    Assert.isFalse(contents.navigateFrame(next.url, false, next.frame));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, next));
    Assert.isTrue(await open.allowsResponseAsync({ ...next, ip: peer, statusCode: 200 }));
    open.setAllowedOrigins([], true);
    Assert.isFalse(await OpenWebViewTests.allowsAsync(open, { ...script, id: 7 }));
  }

  @TestMethod
  @TestData("own frame", true)
  @TestData("own nested frame", true)
  @TestData("other parent", false)
  @TestData("other initiator", false)
  @TestData("other address", false)
  @TestData("no navigation", false)
  public async checksTheFrameAndItsParentsBeforeLoadingAnInternalPage(way: string, isAllowed: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    harness.session.addresses.set("intranet.example.com", [ip]);
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    harness.contents.show(page.url);
    const top = new FakeWebViewFrame(1, origin);
    const other = new FakeWebViewFrame(2, "https://example.com", top);
    const parent = way === "other parent" ? other : way === "own nested frame" ? new FakeWebViewFrame(3, origin, top) : top;
    const frame = new FakeWebViewFrame(4, "null", parent);
    const url = origin + "/frame";
    const child = { id: 2, url, resourceType: "subFrame", webContentsId: 7, initiatorOrigin: origin, frame };

    if (way !== "no navigation")
      harness.contents.navigateFrame(way === "other address" ? url + "/other" : url, false, frame, way === "other initiator" ? other : parent);
    Assert.areEqual(isAllowed, await OpenWebViewTests.allowsAsync(harness.open, child));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...child, id: 3 }));
    if (isAllowed) {
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...child, ip, statusCode: 200 }));
      const script = { ...child, id: 4, url: origin + "/part.js", resourceType: "script", frame: new FakeWebViewFrame(4, origin, parent) };
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, script));
      Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...script, id: 5, frame: new FakeWebViewFrame(5, origin, other) }));
      Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...script, id: 6, url: "wss://intranet.example.com/live", resourceType: "webSocket" }));
    }
  }

  @TestMethod
  @TestData("host")
  @TestData("page")
  @TestData("stop")
  @TestData("replacement")
  @TestData("competing")
  @TestData("released")
  @TestData("load failure")
  @TestData("history failure")
  @TestData("forward history")
  @TestData("history retained")
  @TestData("held completion")
  @TestData("second blank")
  public async takesControlOnlyAfterTheRequestedBlankReplacesTheNetworkDocument(way: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { open, contents } = harness;
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    harness.session.addresses.set("intranet.example.com", [ip]);
    open.setAllowedOrigins([origin], true, [origin]);
    if (way === "released")
      Assert.isTrue(await open.setControlledAsync(true));
    const page = { id: 1, url: origin + "/report", resourceType: "mainFrame" };
    await open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(open, page));
    Assert.isTrue(await open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    contents.show(page.url);
    if (way === "released")
      Assert.isTrue(await open.setControlledAsync(false));
    Assert.isFalse(await open.setControlledAsync(true));

    const completion = Promise.withResolvers<void>();
    if (way === "held completion")
      contents.loadCompletion = completion.promise;
    if (way === "load failure")
      contents.loadFailure = new Error("Blank load failed");
    if (way !== "page")
      await open.navigateAsync("about:blank");
    if (way === "stop") {
      contents.loading = true;
      await open.actAsync(WebViewAction.Stop);
      contents.loading = false;
    }
    contents.show("about:blank");
    if (way === "held completion") {
      Assert.isFalse(await open.setControlledAsync(true));
      completion.resolve();
      await completion.promise;
    }
    if (way === "second blank")
      contents.show("about:blank");
    if (way === "history failure")
      contents.historyFailure = new Error("History unavailable");
    if (way === "forward history")
      contents.history.push(page.url);
    if (way === "history retained")
      contents.removeHistoryEntry = () => undefined;
    const taking = open.setControlledAsync(true);
    await Promise.resolve();
    if (way === "replacement")
      contents.show("https://example.com/");
    if (way === "competing")
      contents.emit("did-start-navigation", { url: "https://example.com/", isMainFrame: true, isSameDocument: false });

    const allowed = way === "host" || way === "held completion" || way === "released" || way === "forward history";
    Assert.areEqual(allowed, await taking);
    if (allowed) {
      Assert.isFalse(contents.canGoBack());
      Assert.isFalse(contents.canGoForward());
      Assert.areEqual("NoHistory", (await open.actAsync(WebViewAction.Back))?.["kind"]);
    }
  }

  @TestMethod
  public async dropsAPendingNetworkResponseWhenAnotherDocumentReplacesThePageAtTheSameOrigin(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    const origin = "https://intranet.example.com";
    const ip = "192.168.1.21";
    harness.session.addresses.set("intranet.example.com", [ip]);
    const page = { id: 1, url: origin + "/", resourceType: "mainFrame" };
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 200 }));
    harness.contents.show(page.url);
    const part = { id: 2, url: origin + "/data", resourceType: "xhr", webContentsId: 7, initiatorOrigin: origin, frame: new FakeWebViewFrame(1, origin) };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, part));

    const held = Promise.withResolvers<boolean>();
    const answer = harness.open.allowsResponseAsync({ ...part, ip, statusCode: 200 }, held.promise);
    harness.contents.show(origin + "/next");
    held.resolve(true);

    Assert.isFalse(await answer);
  }

  @TestMethod
  @TestData("cache")
  @TestData("port")
  @TestData("peer")
  @TestData("missing peer")
  public async requiresAFreshVerifiedNetworkResponse(reason: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    harness.session.proxies.set("intranet.example.com", "DIRECT");
    const page = { id: 1, url: "https://intranet.example.com/", resourceType: "mainFrame" };
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));

    harness.ports = reason === "port" ? [443] : [];
    const ip = reason === "peer" ? "192.168.1.22" : reason === "missing peer" ? "" : "192.168.1.21";

    Assert.isFalse(await harness.open.allowsResponseAsync({ ...page, ip, fromCache: reason === "cache", statusCode: 200 }));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async needsExactNetworkApprovalEvenWhenTheOrdinaryListAllowsTheSite(isPublic: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const url = origin + "/report";
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    const origins = isPublic ? [] : [origin];
    harness.open.setAllowedOrigins(origins, isPublic, ["http://intranet.example.com", origin + ":8443"]);

    const refusal = await harness.open.navigateAsync(url);

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin, isUnreachable: true, isOnNetwork: true }), JSON.stringify(refusal));
    Assert.isFalse(harness.contents.calls.includes(`load ${url}`));
    harness.open.setAllowedOrigins(origins, isPublic, [origin]);
    const approved = await harness.open.navigateAsync(url);
    Assert.areEqual("Started", String(approved?.["kind"]));
    const request = { id: 1, url, resourceType: "mainFrame" };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, request));
    harness.open.setAllowedOrigins(origins, isPublic);
    harness.open.setAllowedOrigins(origins, isPublic, [origin]);
    Assert.isFalse(await harness.open.allowsResponseAsync({ ...request, ip: "192.168.1.21", statusCode: 200 }));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async checksAnAgentsPageNavigationAgainstItsOwnNetworkList(isApproved: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const page = { id: 1, url: origin + "/report", method: "GET", resourceType: "mainFrame" };
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    harness.open.setAllowedOrigins([], true, isApproved ? [origin] : []);
    Assert.isTrue(await harness.open.setControlledAsync(true));
    const main = new FakeWebViewFrame(1, "https://example.com");
    Assert.isFalse(harness.contents.navigateFrame(page.url, true, main));

    Assert.areEqual(isApproved, await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.areEqual(!isApproved, harness.describe().includes('"isOnNetwork":true'));
    if (isApproved)
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip: "192.168.1.21", statusCode: 200 }));
  }

  @TestMethod
  @TestData("approved", true, false)
  @TestData("missing", false, true)
  @TestData("other port", false, true)
  @TestData("agent press", false, true)
  @TestData("unknown opener", true, false)
  @TestData("restored", true, false)
  @TestData("no policy", false, false)
  @TestData("public page", false, false)
  public async checksTheNetworkListOfANewTabFromAnAgentsPageBeforeControlStarts(way: string, opens: boolean, asks: boolean): Promise<void> {
    const harness = OpenWebViewTests.createLocalHarness();
    const origin = "https://intranet.example.com";
    const page = { id: 1, url: origin + "/report", method: "GET", resourceType: "mainFrame" };
    const lead = new WebViewPageLead(way === "unknown opener" || way === "restored" ? null : "https://example.com", null);
    const isAgent = way !== "public page";
    const sites = way === "other port" ? [origin + ":8443"] : opens || !isAgent ? [origin] : [];
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    if (way !== "no policy")
      harness.open.setAllowedOrigins([], true, sites);
    const binding = harness.open.bindAsync(harness.contents, true);

    const answer = await harness.open.navigateAsync(page.url, way === "restored", undefined, way === "agent press", isAgent, false, lead);
    await binding;

    Assert.areEqual(opens ? "Started" : "Refused", String(answer?.["kind"]));
    Assert.areEqual(asks, answer?.["isOnNetwork"] === true);
    Assert.areEqual(opens, harness.contents.calls.includes(`load ${page.url}`));
    if (opens) {
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip: "192.168.1.21", statusCode: 302 }));
      const next = { ...page, url: origin + ":8443/more" };
      harness.open.noteRedirect({ ...page, redirectURL: next.url });
      Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, next));
      Assert.isTrue(harness.describe().includes('"isOnNetwork":true'));
    }
  }

  @TestMethod
  @TestData("approved", true, false)
  @TestData("missing", false, true)
  @TestData("other port", false, true)
  @TestData("approved too late", false, true)
  @TestData("withdrawn", false, true)
  @TestData("mixed", false, false)
  @TestData("proxy", false, false)
  @TestData("approved proxy", false, false)
  @TestData("unknown route", false, false)
  @TestData("approved unknown route", false, false)
  @TestData("lookup failed", false, false)
  @TestData("without control", false, false)
  public async requiresTheAgentsNetworkApprovalAtEachRedirect(way: string, opens: boolean, asks: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const origin = "https://intranet.example.com";
    const site = { id: 1, url: "https://example.com/start", method: "GET", resourceType: "mainFrame" };
    const page = { ...site, url: origin + "/report" };
    const ip = "192.168.1.21";
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    if (way !== "lookup failed")
      harness.session.addresses.set("intranet.example.com", way === "mixed" ? [ip, "93.184.216.34"] : [ip]);
    if (way.endsWith("proxy"))
      harness.session.proxies.set("intranet.example.com", "PROXY proxy.example.com:8080");
    if (way.endsWith("unknown route"))
      harness.session.proxies.set("intranet.example.com", new Error("no answer"));
    const approved = ["approved", "approved proxy", "approved unknown route", "withdrawn", "without control"].includes(way);
    harness.open.setAllowedOrigins([], true, approved ? [origin] : way === "other port" ? [origin + ":8443"] : []);
    if (way !== "without control")
      Assert.isTrue(await harness.open.setControlledAsync(true));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, site));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...site, ip: "93.184.216.34", statusCode: 302 }));
    harness.open.noteRedirect({ ...site, redirectURL: page.url });
    if (way === "approved too late")
      harness.open.setAllowedOrigins([], true, [origin]);
    if (way === "withdrawn")
      harness.open.setAllowedOrigins([], true);
    harness.events.length = 0;

    Assert.areEqual(opens, await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.areEqual(asks, harness.describe().includes('"isOnNetwork":true'));
    if (asks)
      Assert.areEqual("NavigationRefused " + JSON.stringify({ address: page.url, origin, isRedirect: true, fromPress: false, isUnreachable: true, isOnNetwork: true }), harness.describe());
    if (opens) {
      Assert.isTrue(await harness.open.allowsResponseAsync({ ...page, ip, statusCode: 302 }));
      const next = { ...page, url: origin + ":8443/more" };
      harness.open.noteRedirect({ ...page, redirectURL: next.url });
      Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, next));
      Assert.isTrue(harness.describe().includes('"origin":"https://intranet.example.com:8443"'));
      Assert.isTrue(harness.describe().includes('"isOnNetwork":true'));
    }
  }

  @TestMethod
  @TestData("different address", "192.168.1.22")
  @TestData("public address", "93.184.216.34")
  @TestData("protected port", "192.168.1.21")
  @TestData("unknown ports", "192.168.1.21")
  public async checksTheInternalSiteAgainBeforeSendingTheRequest(reason: string, address: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const url = "https://intranet.example.com/";
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    harness.session.proxies.set("intranet.example.com", "DIRECT");
    const answer = await harness.open.navigateAsync(url, false, undefined, true, false, true);
    Assert.areEqual("Started", String(answer?.["kind"]));

    harness.session.addresses.set("intranet.example.com", [address]);
    harness.ports = reason === "protected port" ? [443] : [];
    harness.arePortsKnown = reason !== "unknown ports";

    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url, resourceType: "mainFrame" }));
  }

  @TestMethod
  public async refusesAPublicNameThatLeadsToThisComputerWhereverAPageLeadsToIt(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("example.org", ["127.0.0.1"]);
    const site = { id: 1, url: "https://example.com/", resourceType: "mainFrame" };
    const url = "http://example.org:1455/";
    const opensAsync = async (id: number): Promise<boolean> =>
      await OpenWebViewTests.allowsAsync(harness.open, { ...site, id, url }) && await harness.open.allowsResponseAsync({ ...site, id, url, ip: "127.0.0.1" });

    const answer = await harness.open.navigateAsync(url, false, undefined, true, false, true, new WebViewPageLead("https://example.com", null));
    const opened = [await opensAsync(2)];
    await OpenWebViewTests.allowsAsync(harness.open, site);
    harness.open.noteRedirect({ ...site, redirectURL: url });
    opened.push(await opensAsync(1));

    Assert.areEqual("Refused", String(answer?.["kind"]));
    Assert.areEqual("false,false", opened.join(","));
  }

  @TestMethod
  public async keepsThePageThatChoseTheAddressForItsReloadOnly(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const lead = new WebViewPageLead("https://example.com", null);
    const requestAsync = async (id: number, url: string): Promise<boolean> => {
      const request = { id, url, resourceType: "mainFrame" };
      await OpenWebViewTests.allowsAsync(harness.open, request);
      return harness.open.findLead(request) === lead;
    };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    await harness.open.navigateAsync("https://example.com/", false, undefined, false, false, false, lead);
    const led = [await requestAsync(1, "https://example.com/")];
    harness.open.noteRedirect({ id: 1, webContentsId: 7, url: "https://example.com/", redirectURL: OpenWebViewTests.ROUTER });
    led.push(await requestAsync(1, OpenWebViewTests.ROUTER));
    const part = harness.open.findLead({ id: 1, url: OpenWebViewTests.ROUTER, resourceType: "image" });
    harness.contents.show(OpenWebViewTests.ROUTER);
    await harness.open.actAsync(WebViewAction.Reload, harness.open.personPolicy);
    led.push(await requestAsync(2, OpenWebViewTests.ROUTER));
    await harness.open.navigateAsync(OpenWebViewTests.ROUTER, false, undefined, true, false, true);
    led.push(await requestAsync(3, OpenWebViewTests.ROUTER));
    harness.contents.show(OpenWebViewTests.ROUTER);
    await harness.open.actAsync(WebViewAction.Reload, harness.open.personPolicy);
    led.push(await requestAsync(4, OpenWebViewTests.ROUTER));

    Assert.areEqual("false,true,true,false,false", led.join(","));
    Assert.isNull(part);
  }

  @TestMethod
  @TestData("a load without the page that chose it", "load")
  @TestData("a reload after the page changed its address", "changed")
  @TestData("a reload after a download", "download")
  @TestData("the person's way back", "back")
  @TestData("a page's own way back", "own")
  @TestData("a restored tab", "restored")
  public async asksAsAnotherSitesOnceAPublicAddressRedirectsToThisComputer(_name: string, way: string): Promise<void> {
    const site = "https://example.com/";
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: site, title: "Site", pageState: "saved" }], 0), null);
    const harness = OpenWebViewTests.createLocalHarness(way === "restored" ? saved : null);
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const address = await OpenWebViewTests.leaveSiteAsync(harness, site, way);
    const request = { id: 9, url: address, resourceType: "mainFrame" };

    const isSiteAllowed = await OpenWebViewTests.allowsAsync(harness.open, request);
    harness.open.noteRedirect({ ...request, redirectURL: OpenWebViewTests.ROUTER });
    const isLocalAllowed = await OpenWebViewTests.allowsAsync(harness.open, { ...request, url: OpenWebViewTests.ROUTER });
    const lead = harness.open.findLead({ ...request, url: OpenWebViewTests.ROUTER });
    const headers = lead?.headersOf({ ...request, url: OpenWebViewTests.ROUTER }, { "Sec-Fetch-Site": "none", Cookie: "own=1; linked=2" },
      [{ name: "own", sameSite: "strict" }, { name: "linked", sameSite: "lax" }]);

    Assert.areEqual("true,true", [isSiteAllowed, isLocalAllowed].join(","));
    Assert.areEqual(JSON.stringify({ "Sec-Fetch-Site": "cross-site", Cookie: "linked=2" }), JSON.stringify(headers));
  }

  @TestMethod
  @TestData("the person's way back", "back")
  @TestData("the person's way forward", "forward")
  @TestData("the page's own way back", "own")
  @TestData("the page's own way back as the engine tells it", "told")
  @TestData("the way back of a page on another local port", "port")
  @TestData("the way back to a link's page", "link")
  @TestData("a copy of the tab", "copy")
  public async asksAsAnotherSitesWheneverTheTabReturnsToALocalAddressASiteChose(_name: string, way: string): Promise<void> {
    const site = "https://example.com/";
    const first = await OpenWebViewTests.createLocalHarness().startAsync();
    const page = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" };
    first.open.setAllowedOrigins([], true);
    first.session.addresses.set("example.com", ["93.184.216.34"]);
    if (way === "link") {
      first.contents.show(site);
      Assert.isFalse(first.contents.navigateFrame(page.url, true, new FakeWebViewFrame(1, "https://example.com")));
    }
    else
      await first.open.navigateAsync(page.url, false, undefined, false, false, false, new WebViewPageLead("https://example.com", null));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(first.open, page));
    first.contents.show(page.url);
    const copy = await first.open.copySessionAsync();
    const harness = way === "copy" ? new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", copy, undefined, undefined, undefined, true) : first;

    if (way === "copy") {
      harness.open.setAllowedOrigins([], true);
      const bound = harness.open.bindAsync(harness.contents, true);
      await harness.open.navigateAsync(page.url, true, undefined, true, false, true);
      await bound;
    }
    else {
      await harness.open.navigateAsync(site);
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2, url: site }));
      harness.contents.show(site);
      if (way === "forward") {
        harness.contents.history = [site, page.url];
        harness.contents.index = 0;
      }
      if (way === "told" || way === "port")
        Assert.isFalse(harness.contents.navigateFrame(page.url, true, new FakeWebViewFrame(1, way === "told" ? "https://example.com" : "http://192.168.1.1:3000")));
      else if (way !== "own")
        await harness.open.actAsync(way === "forward" ? WebViewAction.Forward : WebViewAction.Back, harness.open.personPolicy, true);
    }
    const again = { ...page, id: 3 };
    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, again);
    const headers = harness.open.findLead(again)?.headersOf(again, { "Sec-Fetch-Site": "none", Cookie: "own=1; linked=2" },
      [{ name: "own", sameSite: "strict" }, { name: "linked", sameSite: "lax" }]);

    Assert.isTrue(isAllowed);
    Assert.areEqual(JSON.stringify({ "Sec-Fetch-Site": "cross-site", Cookie: "linked=2" }), JSON.stringify(headers));
  }

  @TestMethod
  @TestData("to an address its own tool opened", "http://192.168.1.1", "form", "same-site", "own=1")
  @TestData("back to an address its own tool opened", "http://192.168.1.1", "back", "same-site", "own=1")
  @TestData("to an address a site chose", "https://example.com", "form", "cross-site", undefined)
  @TestData("back to an address a site chose", "https://example.com", "back", "cross-site", undefined)
  public async namesAnotherLocalServerThatSendsAFormAsItsSender(_name: string, opener: string, way: string, site: string, cookie: string | undefined): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const other = "http://192.168.1.2";
    const sent = { id: 3, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame", method: "POST" };
    const engines = { "Sec-Fetch-Site": "same-site", Origin: other, Cookie: "own=1" };
    harness.open.setAllowedOrigins([], true);

    await harness.open.navigateAsync(sent.url, false, undefined, false, false, false, new WebViewPageLead(opener, null));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...sent, id: 1, method: "GET" }));
    harness.contents.show(sent.url);
    harness.contents.show(`${other}/`);
    if (way === "form")
      Assert.isFalse(harness.contents.navigateFrame(sent.url, true, new FakeWebViewFrame(1, other)));
    else
      await harness.open.actAsync(WebViewAction.Back, harness.open.personPolicy, true);
    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, sent);
    const headers = harness.open.findLead(sent)?.headersOf(sent, engines, [{ name: "own", sameSite: "strict" }]) ?? engines;

    Assert.isTrue(isAllowed);
    Assert.areEqual(JSON.stringify({ "Sec-Fetch-Site": site, Origin: other, ...Object.isUndefined(cookie) ? {} : { Cookie: cookie } }), JSON.stringify(headers));
  }

  @TestMethod
  @TestData("the form's own page", "http://192.168.1.1/")
  @TestData("the page it redirected to", "http://192.168.1.1/next")
  public async sendsNoFormAgainWhenTheViewMovesToANewPage(_name: string, address: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const sent = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame", method: "POST" };
    const next = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    harness.open.setAllowedOrigins([], true);

    await harness.open.navigateAsync(sent.url, false, undefined, true, false, true, new WebViewPageLead("https://example.com", new WebViewSentForm(sent.url, "text/plain", [])));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, sent));
    if (address !== sent.url) {
      harness.open.noteRedirect({ ...sent, redirectURL: address });
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...sent, url: address }));
    }
    harness.contents.show(address);
    await harness.open.bindAsync(next);

    Assert.areEqual(`load ${address}`, next.calls.filter(t => t.startsWith("load ")).join(","));
  }

  @TestMethod
  public async remembersASitesLinkToALocalAddressTheModuleLists(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const page = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" };
    harness.open.setAllowedOrigins(["https://example.com", "http://192.168.1.1"]);
    harness.contents.show("https://example.com/");

    const isPrevented = harness.contents.navigateFrame(page.url, true, new FakeWebViewFrame(1, "https://example.com"));
    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, page);
    harness.contents.show(page.url);
    const copy = await harness.open.copySessionAsync();

    Assert.isFalse(isPrevented);
    Assert.isTrue(isAllowed);
    Assert.areEqual("undefined,true", copy?.history.entries.map(t => String(t.isLed)).join(","));
  }

  @TestMethod
  public async asksAsThePersonsWhenTheTabReturnsToALocalAddressThePersonOpened(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const page = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    await OpenWebViewTests.allowsAsync(harness.open, page);
    harness.contents.show(page.url);
    const copy = await harness.open.copySessionAsync();
    harness.contents.show("https://example.com/");
    await harness.open.actAsync(WebViewAction.Back, harness.open.personPolicy, true);
    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2 });

    Assert.isTrue(isAllowed);
    Assert.isNull(harness.open.findLead({ ...page, id: 2 }));
    Assert.areEqual("undefined", copy?.history.entries.map(t => String(t.isLed)).join(","));
  }

  @TestMethod
  public async asksAsAnotherSitesOnlyOnceALocalAddressLeadOverAPublicOne(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const next = `${OpenWebViewTests.ROUTER}next`;
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const isLedAsync = async (id: number, hops: readonly string[]): Promise<boolean> => {
      const [first, ...others] = hops;
      const request = { id, url: String(first), resourceType: "mainFrame" };
      await harness.open.navigateAsync(request.url, false, undefined, true, false, true);
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, request));
      for (const url of others) {
        harness.open.noteRedirect({ ...request, redirectURL: url });
        Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...request, url }), url);
      }
      return !Object.isNull(harness.open.findLead({ ...request, url: String(hops.at(-1)) }));
    };

    const led = [
      await isLedAsync(1, [OpenWebViewTests.ROUTER]),
      await isLedAsync(2, [OpenWebViewTests.ROUTER, next]),
      await isLedAsync(3, [OpenWebViewTests.ROUTER, "https://example.com/", next])
    ];

    Assert.areEqual("false,false,true", led.join(","));
  }

  @TestMethod
  public async keepsThePageThatChoseTheAddressAfterADownloadFromIt(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const lead = new WebViewPageLead("https://example.com", null);
    const page = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" };
    harness.open.setAllowedOrigins([], true);

    await harness.open.navigateAsync(page.url, false, undefined, false, false, false, lead);
    await OpenWebViewTests.allowsAsync(harness.open, page);
    harness.contents.show(page.url);
    await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2, url: `${page.url}file` });
    await harness.open.actAsync(WebViewAction.Reload, harness.open.personPolicy);
    await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 3 });

    Assert.isTrue(lead === harness.open.findLead({ ...page, id: 3 }));
  }

  @TestMethod
  public async loadsAPagesFormOnceMoreAsThatPagesWhenTheEngineDroppedItForAnOlderPage(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const { contents, open } = harness;
    const older = { id: 1, url: "https://example.com/", resourceType: "mainFrame" };
    const sent = { id: 2, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame", method: "POST" };
    const lead = new WebViewPageLead("https://example.com", new WebViewSentForm(sent.url, "text/plain", [new TextEncoder().encode("code=1")]));
    open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    await open.navigateAsync(older.url);
    contents.loading = true;
    await open.judgeRequestAsync(older);
    await open.judgeResponseAsync({ ...older, statusCode: 200 });
    await open.navigateAsync(sent.url, false, undefined, false, false, false, lead);
    await open.judgeRequestAsync(sent);
    contents.show(older.url);
    open.noteRequestEnd(2, false, true);
    const isAllowed = await OpenWebViewTests.allowsAsync(open, { ...sent, id: 3 });

    Assert.areEqual(Array.from({ length: 2 }, () => `load ${sent.url} with text/plain`).join(","), contents.calls.filter(t => t.startsWith(`load ${sent.url}`)).join(","));
    Assert.isTrue(isAllowed);
    Assert.isTrue(lead === open.findLead({ ...sent, id: 3 }));
  }

  @TestMethod
  public async refusesWhatIsNoAddressThoughAPageChoseIt(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);

    const answers = [null, new WebViewPageLead("https://example.com", null)].map(t => harness.open.navigateAsync(String.empty, false, undefined, true, false, false, t));

    Assert.areEqual("Refused,Refused", (await Promise.all(answers)).map(t => String(t?.["kind"])).join(","));
  }

  @TestMethod
  public async knowsThePageThatChoseTheAddressThoughThePageBeforeStopsAfterTheLoadBegan(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const lead = new WebViewPageLead("https://example.com", null);
    const request = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" };
    harness.open.setAllowedOrigins([], true);

    await harness.open.navigateAsync(OpenWebViewTests.ROUTER, false, undefined, false, false, false, lead);
    harness.contents.emit("did-stop-loading");
    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, request);

    Assert.isTrue(isAllowed);
    Assert.isTrue(lead === harness.open.findLead(request));
  }

  @TestMethod
  public async asksAsThePagesOwnOnceThePageMovedInPlaceOfTheAddressChosenForIt(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const request = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" };
    harness.open.setAllowedOrigins([], true);

    await harness.open.navigateAsync(OpenWebViewTests.ROUTER, false, undefined, false, false, false, new WebViewPageLead("https://example.com", null));
    const isPrevented = harness.contents.navigateFrame(OpenWebViewTests.ROUTER, true, new FakeWebViewFrame(1, "http://192.168.1.1"));
    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, request);

    Assert.isFalse(isPrevented);
    Assert.isTrue(isAllowed);
    Assert.isNull(harness.open.findLead(request));
  }

  @TestMethod
  @TestData("back", WebViewAction.Back)
  @TestData("forward", WebViewAction.Forward)
  @TestData("reload", WebViewAction.Reload)
  public async opensALocalAddressAgainForThePersonsMoveButNotForTheModules(way: string, action: WebViewAction): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.contents.url = OpenWebViewTests.ROUTER;
    harness.contents.history = [OpenWebViewTests.ROUTER, OpenWebViewTests.ROUTER, OpenWebViewTests.ROUTER];
    harness.contents.index = 1;

    const module = await harness.open.actAsync(action);
    const person = await harness.open.actAsync(action, harness.open.personPolicy);

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "http://192.168.1.1" }), JSON.stringify(module));
    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(person));
    Assert.areEqual(way, harness.contents.calls.at(-1));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" }));
  }

  @TestMethod
  public async refusesALocalAddressInAnotherAppWhoeverAsks(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins([], true);

    const answer = await harness.open.navigateAsync(OpenWebViewTests.ROUTER, false, undefined, true, false, true);

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "http://192.168.1.1" }), JSON.stringify(answer));
    Assert.isFalse(harness.open.personPolicy.opensLocal);
  }

  @TestMethod
  @TestData("a private address", "192.168.1.20", "DIRECT", true)
  @TestData("private with link-local IPv6", "192.168.1.20 fe80::20%en0", "DIRECT", true)
  @TestData("a public address", "93.184.216.34", "DIRECT", false)
  @TestData("private with public", "192.168.1.20 93.184.216.34", "DIRECT", false)
  @TestData("no address", "", "DIRECT", false)
  @TestData("a proxy", "192.168.1.20", "PROXY 192.168.1.9:3128", false)
  @TestData("a proxy that may be passed by", "192.168.1.20", "PROXY 192.168.1.9:3128;DIRECT", false)
  @TestData("an unknown way", "192.168.1.20", null, false)
  public async opensANameOfTheLocalNetworkOnlyAtLocalAddressesAndWithoutAProxy(_name: string, addresses: string, proxy: string | null, isOpened: boolean): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("nas", addresses.split(" ").filter(t => t.length > 0));
    harness.session.proxies.set("nas", proxy ?? new Error("no answer"));

    const answer = await harness.open.navigateAsync("http://nas/", false, undefined, true, false, true);

    const refusal = { kind: "Refused", origin: "http://nas", isUnreachable: true, ...Object.isNull(proxy) || proxy === "DIRECT" ? {} : { isProxied: true } };
    Assert.areEqual(JSON.stringify(isOpened ? { kind: "Started" } : refusal), JSON.stringify(answer));
    Assert.areEqual(isOpened, harness.contents.calls.includes("load http://nas/"));
  }

  @TestMethod
  public async refusesANameOfTheLocalNetworkWithoutALookupUnlessThePersonOpensIt(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const site = new FakeWebViewFrame(1, "https://example.com");
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("nas.local", ["192.168.1.20"]);
    harness.contents.show("https://example.com/");

    const answer = await harness.open.navigateAsync("http://nas.local/");
    const isLinkPrevented = harness.contents.navigateFrame("http://nas.local/", true, site);
    const isFramePrevented = harness.contents.navigateFrame("http://nas.local/", false, new FakeWebViewFrame(2, "null", site), site);
    const requests = [
      await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "http://nas.local/", resourceType: "mainFrame" }),
      await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url: "http://nas.local/a.js", resourceType: "script", initiatorOrigin: "https://example.com" }),
      await OpenWebViewTests.allowsAsync(harness.open, { id: 3, url: "ws://nas.local/", resourceType: "webSocket", initiatorOrigin: "https://example.com" })
    ];

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "http://nas.local" }), JSON.stringify(answer));
    Assert.areEqual("true,true,false,false,false", [isLinkPrevented, isFramePrevented, ...requests].join(","));
    Assert.areEqual(0, harness.session.lookedUp.length);
  }

  @TestMethod
  public async keepsAPageOpenedByItsNameToTheAddressesOfItsOpening(): Promise<void> {
    const harness = await OpenWebViewTests.openNasAsync();
    const part = { url: "http://nas/a.js", resourceType: "script", initiatorOrigin: "http://nas" };

    const isAsked = await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 2 });
    const isAnswered = await harness.open.allowsResponseAsync({ ...part, id: 2, ip: "192.168.1.20" });
    const others: boolean[] = [];
    for (const answer of [{ ip: "192.168.1.21" }, { ip: "93.184.216.34" }, { ip: String.empty }, {}, { ip: "93.184.216.34", fromCache: true }]) {
      await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 3 });
      others.push(await harness.open.allowsResponseAsync({ ...part, id: 3, ...answer }));
    }
    await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 4 });
    harness.session.proxies.set("nas", "PROXY 192.168.1.20:3128");
    const isProxied = await harness.open.allowsResponseAsync({ ...part, id: 4, ip: "192.168.1.20" });
    harness.session.proxies.set("nas", new Error("no answer"));
    const isUnknown = await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 5 });
    harness.session.proxies.set("nas", "DIRECT");
    harness.session.addresses.set("nas", ["192.168.1.21"]);
    const isMoved = await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 6 });
    harness.session.addresses.delete("nas");
    const isGone = await OpenWebViewTests.allowsAsync(harness.open, { ...part, id: 7 });

    Assert.areEqual("true,true", [isAsked, isAnswered].join(","));
    Assert.areEqual("false,false,false,false,false", others.join(","));
    Assert.areEqual("false,false,false,false", [isProxied, isUnknown, isMoved, isGone].join(","));
    Assert.areEqual(0, harness.session.freshLookups.length);
  }

  @TestMethod
  public async saysWhenAProxyRefusedTheRequestOfAnOpenedName(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("nas", ["192.168.1.20"]);
    await harness.open.navigateAsync("http://nas/", false, undefined, true, false, true);
    harness.session.proxies.set("nas", "PROXY 192.168.1.9:3128");

    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "http://nas/", resourceType: "mainFrame" });
    await OpenWebViewTests.drainAsync();
    const refused = harness.events.map(t => JSON.stringify(t)).filter(t => t.includes("NavigationRefused"));

    Assert.isFalse(isAllowed);
    Assert.areEqual(1, refused.length);
    Assert.isTrue(refused.every(t => t.includes("\"isUnreachable\":true,\"isProxied\":true")));
  }

  @TestMethod
  @TestData("a proxy", "PROXY 192.168.1.9:3128", "192.168.1.20", ",\"isUnreachable\":true,\"isProxied\":true")
  @TestData("a proxy that answered itself", "PROXY 192.168.1.9:3128", "192.168.1.9", ",\"isUnreachable\":true,\"isProxied\":true")
  @TestData("an unknown way", null, "192.168.1.20", ",\"isUnreachable\":true")
  @TestData("another device", "DIRECT", "192.168.1.21", ",\"isUnreachable\":true")
  public async saysWhyTheAnswerOfAnOpenedNameWasRefused(_name: string, proxy: string | null, ip: string, reason: string): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    const page = { id: 1, url: "http://nas/", resourceType: "mainFrame" };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("nas", ["192.168.1.20"]);
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    const isAsked = await OpenWebViewTests.allowsAsync(harness.open, page);
    harness.session.proxies.set("nas", proxy ?? new Error("no answer"));

    const isAnswered = await harness.open.allowsResponseAsync({ ...page, ip });
    harness.session.proxies.set("nas", "DIRECT");
    await OpenWebViewTests.drainAsync();
    const refused = harness.describe().split("|").filter(t => t.startsWith("NavigationRefused"));

    Assert.areEqual("true,false", [isAsked, isAnswered].join(","));
    Assert.areEqual(`NavigationRefused {"address":"http://nas/","origin":"http://nas","isRedirect":false,"fromPress":false${reason}}`, refused.join("|"));
  }

  @TestMethod
  public async opensAWebSocketOfAPageOpenedByItsNameOnlyAfterANewLookupWhileThePageStays(): Promise<void> {
    const harness = await OpenWebViewTests.openNasAsync();
    const socket = { url: "ws://nas/live", resourceType: "webSocket", initiatorOrigin: "http://nas" };

    const isAsked = await OpenWebViewTests.allowsAsync(harness.open, { ...socket, id: 2 });
    const isAnswered = await harness.open.allowsResponseAsync({ ...socket, id: 2, statusCode: 101 });
    const fresh = harness.session.freshLookups.join(",");
    harness.session.addresses.set("nas", ["192.168.1.20", "192.168.1.21"]);
    const isMoved = await OpenWebViewTests.allowsAsync(harness.open, { ...socket, id: 3 });
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("nas", lookup.promise);
    const late = OpenWebViewTests.allowsAsync(harness.open, { ...socket, id: 4 });
    harness.contents.show("https://example.com/");
    lookup.resolve(["192.168.1.20"]);

    Assert.areEqual("true,true,false,false", [isAsked, isAnswered, isMoved, await late].join(","));
    Assert.areEqual("nas", fresh);
  }

  @TestMethod
  @TestData("http://nas/", false, true, "Refused", 0)
  @TestData("http://printer.local/", false, true, "Refused", 0)
  @TestData("http://nas.lan/", false, true, "Refused", 0)
  @TestData("http://192.168.1.1/", false, true, "Started", 0)
  @TestData("http://nas/", true, true, "Started", 1)
  @TestData("http://nas/", false, false, "Started", 1)
  public async opensNoNameOfTheLocalNetworkForALinkFromAnotherApp(url: string, countsAsPress: boolean, keepsAsking: boolean, kind: string, lookups: number): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    for (const name of ["nas", "printer.local", "nas.lan"])
      harness.session.addresses.set(name, ["192.168.1.20"]);

    const answer = await harness.open.navigateAsync(url, false, undefined, countsAsPress, keepsAsking, true);

    const origin = kind === "Refused" ? { origin: new URL(url).origin } : {};
    Assert.areEqual(JSON.stringify({ kind, ...origin }), JSON.stringify(answer));
    Assert.areEqual(lookups > 0, harness.session.lookedUp.length > 0);
  }

  @TestMethod
  public async closesThePopUpBeforeItOpensANameAndTakesNoneUntilItsPageShows(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ newWindows: true, popUps: true }), "linux", null, true, false, new SiteGate(), true).startAsync();
    const popUp = new FakePopUpWindow(45);
    const ask = (): boolean => {
      harness.time += 100;
      harness.contents.inputInPage("mouseDown");
      return harness.contents.openWindow("https://example.com/", "http://nas/", "new-window", "popup")?.isAllowed === true;
    };
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("nas", ["192.168.1.20"]);
    harness.contents.show("http://nas/");
    harness.time += 100;
    harness.contents.inputInPage("mouseDown");
    harness.contents.openWindow("https://example.com/", "http://nas/", "new-window", "popup")?.open?.(popUp);

    const isOpenBefore = !popUp.isDestroyed();
    await harness.open.navigateAsync("http://nas/", false, undefined, true, false, true);
    const isClosed = popUp.isDestroyed();
    const isTakenEarly = ask();
    await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "http://nas/", resourceType: "mainFrame" });
    harness.contents.show("http://nas/");
    const isTakenLater = ask();

    Assert.areEqual("true,true,false,true", [isOpenBefore, isClosed, isTakenEarly, isTakenLater].join(","));
  }

  @TestMethod
  public async opensATypedNameInAViewThatALinkOpened(): Promise<void> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("nas", ["192.168.1.20"]);
    await harness.open.navigateAsync("https://example.com/", true, undefined, true, true);
    harness.contents.show("https://example.com/");

    const answer = await harness.open.navigateAsync("http://nas/", false, undefined, true, false, true);
    const isAllowed = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "http://nas/", resourceType: "mainFrame" });

    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.isTrue(isAllowed);
    Assert.areEqual("load https://example.com/,load http://nas/", harness.contents.calls.filter(t => t.startsWith("load")).join(","));
  }

  @TestMethod
  public async forgetsALocalPageOnceTheViewReturnsToItsList(): Promise<void> {
    const harness = await OpenWebViewTests.openRouterAsync();
    const part = { id: 2, url: "http://192.168.1.1/a.js", resourceType: "script", initiatorOrigin: "http://192.168.1.1" };

    harness.open.setAllowedOrigins([]);
    harness.open.setAllowedOrigins([], true);

    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, part));
  }

  @TestMethod
  public async loadsALocalPageAgainWhenItsViewMovesToANewPage(): Promise<void> {
    const harness = await OpenWebViewTests.openRouterAsync();
    const next = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);

    await harness.open.bindAsync(next.contents);

    Assert.isTrue(next.contents.calls.includes(`load ${OpenWebViewTests.ROUTER}`));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { id: 9, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame" }));
  }

  @TestMethod
  public async restoresNoLocalPageByItselfFromAKeptSession(): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: OpenWebViewTests.ROUTER, title: "Router", pageState: "saved" }], 0), null);
    const harness = OpenWebViewTests.createLocalHarness(saved);
    harness.open.setAllowedOrigins([], true);

    const bound = harness.open.bindAsync(harness.contents, true);
    await harness.open.navigateAsync("about:blank", true, undefined, true, false, true);
    await bound;

    Assert.areEqual(`restore 1 ${OpenWebViewTests.ROUTER} saved about:blank `, harness.contents.calls.join(","));
  }

  @TestMethod
  public async opensALocalPageFromACopyOfAnotherViewsHistoryOnlyWhenThePersonAsksForIt(): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: OpenWebViewTests.ROUTER, title: "Router", pageState: "saved" }], 0), null);
    const restored: boolean[] = [];
    for (const opensLocal of [true, false]) {
      const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", saved, undefined, undefined, undefined, true);
      harness.open.setAllowedOrigins([], true);

      const bound = harness.open.bindAsync(harness.contents, true);
      await harness.open.navigateAsync(OpenWebViewTests.ROUTER, true, undefined, true, false, opensLocal);
      await bound;
      restored.push(harness.contents.calls.some(t => t.startsWith("restore")));
    }

    Assert.areEqual("true,false", restored.join(","));
  }

  @TestMethod
  public async opensNoLocalPageOfACopyForAnotherAddressThatIsRefused(): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: OpenWebViewTests.ROUTER, title: "Router", pageState: "saved" }], 0), null);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", saved, undefined, undefined, undefined, true);
    harness.open.setAllowedOrigins([], true);
    const contents = OpenWebViewTests.rendererless();

    const binding = harness.open.bindAsync(contents, true);
    const answer = await harness.open.navigateAsync("file:///home", true, undefined, true, false, true);
    await binding;

    Assert.areEqual("Refused", String(answer?.["kind"]));
    Assert.areEqual(String.empty, contents.calls.join(","));
  }

  @TestMethod
  public async copiesTheHistoryAViewStillWaitsToRestoreTheLastOneReadOrNoneWithoutAPage(): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: "saved" }], 0), null);
    const waiting = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", saved);
    const harness = await OpenWebViewTests.showAsync();

    const copy = await harness.open.copySessionAsync();
    harness.contents.historyFailure = new Error("The history is gone.");
    const failed = await harness.open.copySessionAsync();
    harness.contents.historyFailure = null;
    harness.contents.debugger.replies.set("Page.getLayoutMetrics", () => Promise.reject(new Error("The page doesn't answer.")));
    const unscrolled = await harness.open.copySessionAsync();

    Assert.areEqual(saved, await waiting.open.copySessionAsync());
    Assert.areEqual(saved, waiting.open.copyLastSession());
    Assert.isNull(await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).open.copySessionAsync());
    Assert.areEqual(harness.contents.getURL(), copy?.history.currentUrl);
    Assert.isNull(failed);
    Assert.areEqual(JSON.stringify([harness.contents.getURL(), null]), JSON.stringify([unscrolled?.history.currentUrl, unscrolled?.scroll]));
  }

  @TestMethod
  public async copiesOnlyTheFormTextJudgedBeforeWhenThePageChangesWhileItsFormsAreRead(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = new FakeFormPage(harness.contents);
    const loadAsync = async (url: string, loader: string): Promise<void> => {
      page.main.loader = loader;
      Assert.isTrue(await harness.open.allowsResponseAsync({ id: 1, url, resourceType: "mainFrame", method: "GET", ip: "93.184.216.34" }));
      harness.contents.show(url);
    };

    await loadAsync("https://example.com/b", "load-2");
    const read = await harness.open.copySessionAsync();
    await loadAsync("https://example.com/c", "load-3");
    page.onRead = () => {
      page.main.loader = "load-4";
    };
    const changed = await harness.open.copySessionAsync();

    Assert.areEqual("https://example.com/a -,https://example.com/b state of https://example.com/b", OpenWebViewTests.describeStates(read));
    Assert.areEqual("https://example.com/a -,https://example.com/b state of https://example.com/b,https://example.com/c -", OpenWebViewTests.describeStates(changed));
  }

  @TestMethod
  public async staysRestrictedWhenStoppingThePublicLoadThrows(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.contents.loading = true;
    harness.contents.stop = () => { throw new Error("stop failed"); };
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    Assert.throws(() => harness.open.setAllowedOrigins([]), Error);

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "https://example.com" }), JSON.stringify(await harness.open.navigateAsync("https://example.com/")));
  }

  @TestMethod
  public async revokesPublicLookupEvenIfTheViewReturnsToThePersonBeforeResolution(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.open.setAllowedOrigins([], true);

    const navigation = harness.open.navigateAsync("https://example.com/page");
    const request = OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://example.com/page", resourceType: "mainFrame" });
    harness.open.setAllowedOrigins([]);
    harness.open.setAllowedOrigins([], true);
    lookup.resolve(["93.184.216.34"]);

    Assert.isFalse(await request);
    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "https://example.com" }), JSON.stringify(await navigation));
    Assert.areEqual(0, harness.contents.calls.length);
  }

  @TestMethod
  public async keepsTheRestrictedLookupAndRedirectUnderTheListUntilTheNextNavigation(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.session.addresses.set("example.org", ["93.184.216.34"]);
    harness.open.setAllowedOrigins(["https://example.com"]);
    const url = "https://example.com/page";
    const redirectURL = "https://example.org/next";

    const navigation = harness.open.navigateAsync(url);
    harness.open.setAllowedOrigins(["https://example.com"], true);
    lookup.resolve(["93.184.216.34"]);
    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(await navigation));
    harness.open.noteRedirect({ id: 1, url, redirectURL });
    const redirected = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: redirectURL, resourceType: "mainFrame" });

    Assert.isFalse(redirected);
    Assert.areEqual("load https://example.com/page", harness.contents.calls.join(","));
    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(await harness.open.navigateAsync(redirectURL)));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async keepsTheOriginalListForAnAlreadyLoadingPageUntilItStops(sawNavigation: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const first = "https://example.com";
    const next = "https://example.org";
    const request = { id: 1, url: next + "/page", resourceType: "mainFrame" };
    harness.session.addresses.set("example.org", ["93.184.216.34"]);
    harness.open.setAllowedOrigins([first]);
    if (sawNavigation) {
      Assert.isFalse(harness.contents.navigateFrame(first + "/", true));
      harness.open.setAllowedOrigins([first, next]);
    }
    harness.contents.loading = true;

    harness.open.setAllowedOrigins([first], true);

    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, request));
    Assert.isFalse(harness.contents.calls.includes("stop"));
    harness.contents.loading = false;
    harness.contents.emit("did-stop-loading");
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...request, id: 2 }));
  }

  @TestMethod
  public async keepsTheModeOfANavigationWaitingForItsGuest(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const pending = harness.open.navigateAsync("https://example.com/page");
    harness.open.setAllowedOrigins([], true);

    await harness.startAsync();

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "https://example.com" }), JSON.stringify(await pending));
    Assert.areEqual(0, harness.contents.calls.length);
  }

  @TestMethod
  public async checksEveryPublicDestinationAndStopsThePageWhenControlChanges(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("example.org", ["93.184.216.34", "10.0.0.2"]);
    const url = "https://example.com/";
    const redirectURL = "https://example.org/";
    const page = { id: 1, url, resourceType: "mainFrame" };

    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    harness.open.noteRedirect({ id: 1, url, redirectURL });
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, url: redirectURL }));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2, url: "https://missing.example/" }));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 3, resourceType: "subFrame" }));
    Assert.isFalse(await harness.open.allowsResponseAsync({ ...page, ip: "10.0.0.2" }));
    harness.contents.loading = true;
    harness.open.setAllowedOrigins([]);

    Assert.areEqual("stop", harness.contents.calls.join(","));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 4 }));
  }

  @TestMethod
  @TestData("subFrame", "https")
  @TestData("webSocket", "wss")
  public async opensPublicFramesAndSocketsOnlyWhileTheViewIsOpenToPublicPages(resourceType: string, scheme: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.session.addresses.set("pay.example.com", ["93.184.216.34"]);
    harness.session.addresses.set("intranet.example.com", ["93.184.216.34", "10.0.0.2"]);
    const ask = (id: number, host: string): Promise<boolean> => OpenWebViewTests.allowsAsync(harness.open, { id, url: `${scheme}://${host}/`, resourceType });

    harness.open.setAllowedOrigins(["https://example.com"]);
    const listed = [await ask(1, "pay.example.com"), await ask(2, "example.com")];
    harness.open.setAllowedOrigins(["https://example.com"], true);
    const opened = [await ask(3, "pay.example.com"), await ask(4, "example.com"), await ask(5, "intranet.example.com"), await ask(6, "missing.example.com"), await ask(7, "192.168.1.2")];
    harness.open.setAllowedOrigins(["https://example.com"]);

    Assert.areEqual("false,true", listed.join(","));
    Assert.areEqual("true,true,false,false,false", opened.join(","));
    Assert.isFalse(await ask(8, "pay.example.com"));
  }

  @TestMethod
  public async refusesAPlainSocketToAnUnlistedSiteAlsoWhileTheViewIsOpenToPublicPages(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.session.addresses.set("live.example.com", ["93.184.216.34"]);
    const ask = (id: number): Promise<boolean> => OpenWebViewTests.allowsAsync(harness.open, { id, url: "ws://live.example.com/", resourceType: "webSocket" });

    harness.open.setAllowedOrigins([], true);
    const unlisted = await ask(1);
    harness.open.setAllowedOrigins(["http://live.example.com"], true);

    Assert.isFalse(unlisted);
    Assert.isTrue(await ask(2));
  }

  @TestMethod
  @TestData("subFrame", "https")
  @TestData("webSocket", "wss")
  public async refusesAPublicFrameOrSocketWhenTheViewReturnsToItsListDuringLookup(resourceType: string, scheme: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("pay.example.com", lookup.promise);
    harness.open.setAllowedOrigins([], true);

    const asking = OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: `${scheme}://pay.example.com/`, resourceType });
    harness.open.setAllowedOrigins([]);
    lookup.resolve(["93.184.216.34"]);

    Assert.isFalse(await asking);
  }

  @TestMethod
  public async letsAFrameNavigateToAPublicPageOnlyWhileTheViewIsOpenToPublicPages(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    harness.open.setAllowedOrigins([], true);
    const isPreventedOpen = harness.contents.navigateFrame("https://pay.example.com/", false);
    const isPreventedLocal = harness.contents.navigateFrame("http://192.168.1.2/", false);
    harness.open.setAllowedOrigins([]);

    Assert.isFalse(isPreventedOpen);
    Assert.isTrue(isPreventedLocal);
    Assert.isTrue(harness.contents.navigateFrame("https://pay.example.com/", false));
  }

  @TestMethod
  public async refusesANavigationWhenItsOriginIsRemovedDuringLookup(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.open.setAllowedOrigins(["https://example.com"]);

    const navigation = harness.open.navigateAsync("https://example.com/page");
    harness.open.setAllowedOrigins([]);
    lookup.resolve(["93.184.216.34"]);

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "https://example.com" }), JSON.stringify(await navigation));
    Assert.areEqual(0, harness.contents.calls.length);
  }

  @TestMethod
  public async loadsAnAllowedOriginWhoseNameDoesntResolveSoTheEngineShowsItsOwnError(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);

    const navigation = await harness.open.navigateAsync("https://example.com/page");

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(navigation));
    Assert.areEqual("load https://example.com/page", harness.contents.calls.join(","));
  }

  @TestMethod
  public async loadsAnAllowedOriginWhoseLookupFailsOfflineSoTheEngineShowsItsOwnError(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.lookups.set("example.com", Promise.reject(new Error("net::ERR_INTERNET_DISCONNECTED")));

    const navigation = await harness.open.navigateAsync("https://example.com/page");

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(navigation));
    Assert.areEqual("load https://example.com/page", harness.contents.calls.join(","));
  }

  @TestMethod
  @TestData("93.184.216.34", false)
  @TestData("127.0.0.1", false)
  @TestData("93.184.216.34", true)
  @TestData("127.0.0.1", true)
  public async neverOpensNorRefusesAnAddressThatWasStoppedWhileItsNameWasLookedUp(address: string, isNextFirst: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<string[]>();
    harness.open.setAllowedOrigins(["https://example.com", "https://slow.example"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.lookups.set("slow.example", lookup.promise);
    harness.contents.calls.length = 0;

    const slow = harness.open.navigateAsync("https://slow.example/");
    const stop = await harness.open.actAsync(WebViewAction.Stop);
    const early = isNextFirst ? await harness.open.navigateAsync("https://example.com/") : null;
    lookup.resolve([address]);
    const answer = await slow;
    const stopped = harness.contents.calls.join(",");
    const next = early ?? await harness.open.navigateAsync("https://example.com/");

    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }, { kind: "Started" }]), JSON.stringify([stop, answer, next]));
    Assert.areEqual(`${isNextFirst ? "load https://example.com/" : String.empty}|load https://example.com/`, [stopped, harness.contents.calls.join(",")].join("|"));
    Assert.isFalse(harness.describe().includes("Refused"));
  }

  @TestMethod
  @TestData(WebViewAction.Back, "nothing", "93.184.216.34", "Started", "back")
  @TestData(WebViewAction.Back, "nothing", "127.0.0.1", "Refused", "")
  @TestData(WebViewAction.Back, "Stop", "93.184.216.34", "Started", "")
  @TestData(WebViewAction.Back, "Stop", "127.0.0.1", "Started", "")
  @TestData(WebViewAction.Back, "a newer address", "93.184.216.34", "Started", "load https://third.example/")
  @TestData(WebViewAction.Back, "a newer address", "127.0.0.1", "Started", "load https://third.example/")
  @TestData(WebViewAction.Back, "a pressed link", "93.184.216.34", "Started", "")
  @TestData(WebViewAction.Back, "a pressed link", "127.0.0.1", "Started", "")
  @TestData(WebViewAction.Back, "the page's own move", "93.184.216.34", "Started", "back")
  @TestData(WebViewAction.Back, "the page's own move", "127.0.0.1", "Refused", "")
  @TestData(WebViewAction.Forward, "nothing", "93.184.216.34", "Started", "forward")
  @TestData(WebViewAction.Forward, "nothing", "127.0.0.1", "Refused", "")
  @TestData(WebViewAction.Forward, "Stop", "93.184.216.34", "Started", "")
  @TestData(WebViewAction.Forward, "Stop", "127.0.0.1", "Started", "")
  @TestData(WebViewAction.Forward, "a newer address", "93.184.216.34", "Started", "load https://third.example/")
  @TestData(WebViewAction.Forward, "a newer address", "127.0.0.1", "Started", "load https://third.example/")
  @TestData(WebViewAction.Forward, "a pressed link", "93.184.216.34", "Started", "")
  @TestData(WebViewAction.Forward, "a pressed link", "127.0.0.1", "Started", "")
  @TestData(WebViewAction.Forward, "the page's own move", "93.184.216.34", "NoHistory", "")
  @TestData(WebViewAction.Forward, "the page's own move", "127.0.0.1", "NoHistory", "")
  @TestData(WebViewAction.Reload, "nothing", "93.184.216.34", "Started", "reload")
  @TestData(WebViewAction.Reload, "nothing", "127.0.0.1", "Refused", "")
  @TestData(WebViewAction.Reload, "Stop", "93.184.216.34", "Started", "")
  @TestData(WebViewAction.Reload, "Stop", "127.0.0.1", "Started", "")
  @TestData(WebViewAction.Reload, "a newer address", "93.184.216.34", "Started", "load https://third.example/")
  @TestData(WebViewAction.Reload, "a newer address", "127.0.0.1", "Started", "load https://third.example/")
  @TestData(WebViewAction.Reload, "a pressed link", "93.184.216.34", "Started", "")
  @TestData(WebViewAction.Reload, "a pressed link", "127.0.0.1", "Started", "")
  @TestData(WebViewAction.Reload, "the page's own move", "93.184.216.34", "Started", "reload")
  @TestData(WebViewAction.Reload, "the page's own move", "127.0.0.1", "Started", "reload")
  public async endsAMoveOrReloadOnceANewerWishCameWhileItsNameWasLookedUp(action: WebViewAction, meanwhile: string, address: string, kind: string, calls: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<string[]>();
    const third = "https://third.example/";
    const frame = new FakeWebViewFrame(1, "https://slow.example");
    harness.open.setAllowedOrigins(["https://slow.example", "https://third.example"], true);
    harness.session.addresses.set("third.example", ["93.184.216.35"]);
    harness.session.lookups.set("slow.example", lookup.promise);
    harness.contents.show("https://slow.example/one");
    harness.contents.show("https://slow.example/two");
    if (action === WebViewAction.Forward)
      harness.contents.showEntry(-1);
    harness.contents.calls.length = 0;
    harness.events.length = 0;

    const moving = harness.open.actAsync(action);
    const stop = meanwhile === "Stop" ? await harness.open.actAsync(WebViewAction.Stop) : null;
    if (meanwhile === "a newer address")
      await harness.open.navigateAsync(third);
    if (meanwhile === "a pressed link") {
      harness.contents.inputInPage("mouseDown");
      harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: third });
      Assert.isFalse(harness.contents.navigateFrame(third, true, frame, frame));
    }
    if (meanwhile === "the page's own move")
      harness.contents.show(third);
    lookup.resolve([address]);
    const answer = await moving;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kind, String(answer?.["kind"]));
    Assert.areEqual(calls, harness.contents.calls.filter(t => ["back", "forward", "reload"].includes(t) || t.startsWith("load ")).join(","));
    Assert.areEqual(meanwhile === "Stop" ? "Started" : "undefined", String(stop?.["kind"]));
    Assert.areEqual(meanwhile === "a newer address" || meanwhile === "the page's own move" && action === WebViewAction.Reload, harness.session.lookedUp.includes("third.example"));
  }

  @TestMethod
  @TestData("93.184.216.34")
  @TestData("127.0.0.1")
  public async goesBackToTheEntryThatIsBehindOnceThePageMovedItselfWhileANameWasLookedUp(address: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const lookup = Promise.withResolvers<string[]>();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("third.example", ["93.184.216.35"]);
    harness.session.lookups.set("slow.example", lookup.promise);
    harness.contents.show("https://slow.example/");
    harness.contents.show("https://third.example/one");

    const moving = harness.open.actAsync(WebViewAction.Back);
    harness.contents.show("https://third.example/two");
    lookup.resolve([address]);
    const answer = await moving;

    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.isTrue(harness.contents.calls.includes("back"));
    Assert.isTrue(harness.session.lookedUp.includes("third.example"));
  }

  @TestMethod
  @TestData("nothing", "Started", 1)
  @TestData("no page", "Started", 1)
  @TestData("another entry", "Started", 1)
  @TestData("another entry and no page", "Started", 1)
  @TestData("another entry than the refused one", "Started", 1)
  @TestData("another view and no page", "Started", 1)
  @TestData("a refused entry", "Refused", 0)
  @TestData("a refused entry and no page", "Refused", 0)
  @TestData("a site no longer allowed", "Refused", 0)
  @TestData("two presses at once", "Started,Started", 1)
  @TestData("two presses at once and a refused entry", "Refused,Refused", 0)
  @TestData("a second press", "Started,Started", 1)
  @TestData("a second press and no page", "Started,Started", 1)
  @TestData("Stop", "Started", 0)
  @TestData("Stop and a second press", "Started,Started", 1)
  @TestData("Reload", "Started", 0)
  @TestData("a newer address", "Started", 0)
  public async movesOnceThePageThatAnsweredHasTakenThePlaceOfTheOneBeforeIt(meanwhile: string, kinds: string, moves: number): Promise<void> {
    for (const action of [WebViewAction.Back, WebViewAction.Forward]) {
      for (const isEarly of [false, true]) {
        const answer = await OpenWebViewTests.moveAsAPageAppearsAsync(action, isEarly, meanwhile);
        const move = action === WebViewAction.Back ? "back" : "forward";
        const name = `${action}, ${isEarly ? "pressed before the answer" : "pressed after the answer"}`;
        Assert.areEqual(`${name}: ${kinds}; ${moves === 1 ? move : String.empty}`, `${name}: ${answer}`);
      }
    }
  }

  @TestMethod
  @TestData(WebViewAction.Back, "nothing", "load https://slow.example/two,back")
  @TestData(WebViewAction.Back, "Stop", "")
  @TestData(WebViewAction.Back, "a newer address", "load https://third.example/")
  @TestData(WebViewAction.Back, "a pressed link", "load https://slow.example/two")
  @TestData(WebViewAction.Forward, "nothing", "load https://slow.example/two,forward")
  @TestData(WebViewAction.Forward, "Stop", "")
  @TestData(WebViewAction.Forward, "a newer address", "load https://third.example/")
  @TestData(WebViewAction.Forward, "a pressed link", "load https://slow.example/two")
  @TestData(WebViewAction.Reload, "nothing", "load https://slow.example/two,reload")
  @TestData(WebViewAction.Reload, "Stop", "")
  @TestData(WebViewAction.Reload, "a newer address", "load https://third.example/")
  @TestData(WebViewAction.Reload, "a pressed link", "load https://slow.example/two")
  public async endsAMoveOrReloadOnceANewerWishCameWhileAnotherPageTookTheViewOver(action: WebViewAction, meanwhile: string, calls: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const next = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const lookup = Promise.withResolvers<string[]>();
    const later = Promise.withResolvers<string[]>();
    const third = "https://third.example/";
    const frame = new FakeWebViewFrame(1, "https://slow.example");
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("third.example", ["93.184.216.35"]);
    harness.session.lookups.set("slow.example", lookup.promise);
    for (const contents of [harness.contents, next]) {
      for (const page of ["one", "two", "three"])
        contents.show(`https://slow.example/${page}`);
      contents.showEntry(-1);
    }

    const moving = harness.open.actAsync(action);
    await Condition.waitAsync(() => harness.session.lookedUp.includes("slow.example"));
    harness.session.lookups.set("slow.example", later.promise);
    const binding = harness.open.bindAsync(next);
    lookup.resolve(["93.184.216.34"]);
    await OpenWebViewTests.drainAsync();
    const early = next.calls.filter(t => ["back", "forward", "reload"].includes(t)).length;
    const stop = meanwhile === "Stop" ? await harness.open.actAsync(WebViewAction.Stop) : null;
    if (meanwhile === "a newer address")
      await harness.open.navigateAsync(third);
    if (meanwhile === "a pressed link") {
      next.inputInPage("mouseDown");
      next.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: third });
      Assert.isFalse(next.navigateFrame(third, true, frame, frame));
    }
    later.resolve(["93.184.216.34"]);
    const answer = await moving;
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(0, early);
    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.areEqual(calls, next.calls.filter(t => ["back", "forward", "reload"].includes(t) || t.startsWith("load ")).join(","));
    Assert.areEqual(meanwhile === "Stop" ? "Started" : "undefined", String(stop?.["kind"]));
  }

  @TestMethod
  @TestData(false, "nothing", "93.184.216.34", "Started", "load https://slow.example/")
  @TestData(false, "nothing", "127.0.0.1", "Refused", "")
  @TestData(false, "an early Stop", "93.184.216.34", "Started", "")
  @TestData(false, "an early Stop", "127.0.0.1", "Started", "")
  @TestData(false, "Stop", "93.184.216.34", "Started", "")
  @TestData(false, "Stop", "127.0.0.1", "Started", "")
  @TestData(false, "a newer address", "93.184.216.34", "Started", "load https://third.example/")
  @TestData(false, "a newer address", "127.0.0.1", "Started", "load https://third.example/")
  @TestData(true, "nothing", "93.184.216.34", "Started", "load https://slow.example/")
  @TestData(true, "nothing", "127.0.0.1", "Refused", "restore")
  @TestData(true, "an early Stop", "93.184.216.34", "Started", "restore")
  @TestData(true, "an early Stop", "127.0.0.1", "Started", "restore")
  @TestData(true, "Stop", "93.184.216.34", "Started", "restore")
  @TestData(true, "Stop", "127.0.0.1", "Started", "restore")
  @TestData(true, "a newer address", "93.184.216.34", "Started", "load https://third.example/")
  @TestData(true, "a newer address", "127.0.0.1", "Started", "load https://third.example/")
  @TestData(true, "a newer refused address", "93.184.216.34", "Started", "load https://slow.example/")
  @TestData(true, "a newer refused address", "127.0.0.1", "Refused", "restore")
  public async endsAnAddressAskedBeforeThePageOnceANewerWishCameWhileItsNameWasLookedUp(isSaved: boolean, meanwhile: string, address: string, kind: string, calls: string): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: "saved" }], 0), null);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", isSaved ? saved : null);
    const lookup = Promise.withResolvers<string[]>();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.36"]);
    harness.session.addresses.set("third.example", ["93.184.216.35"]);
    harness.session.addresses.set("local.example", ["127.0.0.1"]);
    harness.session.lookups.set("slow.example", lookup.promise);

    const slow = harness.open.navigateAsync("https://slow.example/");
    const binding = harness.open.bindAsync(harness.contents, true);
    const early = meanwhile === "an early Stop" ? await harness.open.actAsync(WebViewAction.Stop) : null;
    await Condition.waitAsync(() => harness.session.lookedUp.includes("slow.example"));
    const stop = meanwhile === "Stop" ? await harness.open.actAsync(WebViewAction.Stop) : early;
    const newer = meanwhile.startsWith("a newer") ? harness.open.navigateAsync(meanwhile === "a newer address" ? "https://third.example/" : "https://local.example/") : null;
    if (!isSaved)
      await newer;
    lookup.resolve([address]);
    const answer = await slow;
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kind, String(answer?.["kind"]));
    Assert.areEqual(calls, harness.contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).map(t => t.startsWith("restore") ? "restore" : t).join(","));
    Assert.areEqual(meanwhile.endsWith("Stop") ? "Started" : "undefined", String(stop?.["kind"]));
    Assert.areEqual(Object.isNull(newer) ? "undefined" : meanwhile === "a newer address" ? "Started" : "Refused", String((await newer)?.["kind"]));
  }

  @TestMethod
  @TestData(false, "93.184.216.35", "127.0.0.1", "Started,Started", "load https://newer.example/")
  @TestData(false, "127.0.0.1", "127.0.0.1", "Refused https://older.example,Refused https://newer.example", "")
  @TestData(false, "127.0.0.1", "93.184.216.34", "Started,Refused https://newer.example", "load https://older.example/")
  @TestData(true, "93.184.216.35", "127.0.0.1", "Started,Started", "load https://newer.example/")
  @TestData(true, "127.0.0.1", "127.0.0.1", "Refused https://older.example,Refused https://newer.example", "restore")
  @TestData(true, "127.0.0.1", "93.184.216.34", "Started,Refused https://newer.example", "load https://older.example/")
  public async answersEachAddressAskedBeforeThePageForItselfUntilANewerOneLoads(isSaved: boolean, second: string, older: string, kinds: string, calls: string): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: "saved" }], 0), null);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", isSaved ? saved : null);
    const first = Promise.withResolvers<string[]>();
    const lookup = Promise.withResolvers<string[]>();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.36"]);
    harness.session.addresses.set("older.example", [older]);
    harness.session.lookups.set("newer.example", first.promise);

    const answers = [harness.open.navigateAsync("https://older.example/"), harness.open.navigateAsync("https://newer.example/")];
    const binding = harness.open.bindAsync(harness.contents, true);
    await Condition.waitAsync(() => harness.session.lookedUp.includes("newer.example"));
    harness.session.lookups.set("newer.example", lookup.promise);
    first.resolve(["93.184.216.35"]);
    await Condition.waitAsync(() => harness.session.lookedUp.filter(t => t === "newer.example").length > 1);
    lookup.resolve([second]);
    const settled = await Promise.all(answers);
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kinds, settled.map(t => [t?.["kind"], t?.["origin"]].filter(u => !Object.isUndefined(u)).join(" ")).join(","));
    Assert.areEqual(calls, harness.contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).map(t => t.startsWith("restore") ? "restore" : t).join(","));
  }

  @TestMethod
  @TestData("93.184.216.35", "Started,Started", "load https://newer.example/")
  @TestData("127.0.0.1", "Refused https://older.example,Refused https://newer.example", "restore")
  @TestData("Stop", "Started,Started", "restore")
  public async keepsTheRefusalOfAnAddressBeforeASavedPageUntilANewerOneLoads(second: string, kinds: string, calls: string): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: "saved" }], 0), null);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", saved);
    const failing = Promise.withResolvers<string[]>();
    const first = Promise.withResolvers<string[]>();
    const lookup = Promise.withResolvers<string[]>();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.36"]);
    harness.session.lookups.set("newer.example", first.promise);
    harness.session.lookups.set("older.example", failing.promise);

    const older = harness.open.navigateAsync("https://older.example/");
    const binding = harness.open.bindAsync(harness.contents, true);
    await Condition.waitAsync(() => harness.session.lookedUp.includes("older.example"));
    const newer = harness.open.navigateAsync("https://newer.example/");
    failing.resolve(["127.0.0.1"]);
    await Condition.waitAsync(() => harness.session.lookedUp.includes("newer.example"));
    harness.session.lookups.set("newer.example", lookup.promise);
    first.resolve(["93.184.216.35"]);
    await Condition.waitAsync(() => harness.session.lookedUp.filter(t => t === "newer.example").length > 1);
    if (second === "Stop")
      await harness.open.actAsync(WebViewAction.Stop);
    lookup.resolve([second === "Stop" ? "93.184.216.35" : second]);
    const settled = await Promise.all([older, newer]);
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kinds, settled.map(t => [t?.["kind"], t?.["origin"]].filter(u => !Object.isUndefined(u)).join(" ")).join(","));
    Assert.areEqual(calls, harness.contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).map(t => t.startsWith("restore") ? "restore" : t).join(","));
  }

  @TestMethod
  @TestData(true, "NoHistory", "restore")
  @TestData(false, "Started", "")
  public async stopsAFillingAddressBeforeThePageButNotTheHistoryItGetsBack(isSaved: boolean, kind: string, calls: string): Promise<void> {
    const page = "https://example.com/a";
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: page, title: "A", pageState: "saved" }], 0), null);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", isSaved ? saved : null);
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("example.com", ["93.184.216.36"]);

    const opening = harness.open.navigateAsync(page, true);
    const binding = harness.open.bindAsync(harness.contents, true);
    const stop = await harness.open.actAsync(WebViewAction.Stop);
    const answer = await opening;
    await binding;

    Assert.areEqual(kind, String(stop?.["kind"]));
    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.areEqual(calls, harness.contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).map(t => t.startsWith("restore") ? "restore" : t).join(","));
  }

  @TestMethod
  public async reloadsNoCrashedPage(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.contents.show("https://example.com/");
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });

    const answer = await harness.open.actAsync(WebViewAction.Reload);

    Assert.areEqual(JSON.stringify({ kind: "NoHistory" }), JSON.stringify(answer));
    Assert.isFalse(harness.contents.calls.includes("reload"));
  }

  @TestMethod
  public async movesThroughAllowedHistoryAndReloadsAndStops(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    const empty = await harness.open.actAsync(WebViewAction.Back);
    harness.contents.show("https://example.com/one");
    harness.contents.show("https://example.com/two");
    harness.contents.calls.length = 0;
    const back = await harness.open.actAsync(WebViewAction.Back);
    const forward = await harness.open.actAsync(WebViewAction.Forward);
    const reload = await harness.open.actAsync(WebViewAction.Reload);
    const notLoading = await harness.open.actAsync(WebViewAction.Stop);
    harness.contents.loading = true;
    const stop = await harness.open.actAsync(WebViewAction.Stop);

    Assert.areEqual(JSON.stringify([{ kind: "NoHistory" }, { kind: "Started" }, { kind: "NoHistory" }, { kind: "Started" }, { kind: "NoHistory" }, { kind: "Started" }]),
      JSON.stringify([empty, back, forward, reload, notLoading, stop]));
    Assert.areEqual("back,reload,stop", harness.contents.calls.join(","));
  }

  @TestMethod
  public async reportsTheStateOnceForEachChange(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    harness.contents.show("https://example.com/one", "One");
    harness.contents.emit("did-stop-loading");
    harness.contents.title = "Renamed";
    harness.contents.emit("page-title-updated");

    Assert.areEqual([
      "State {\"address\":\"https://example.com/one\",\"title\":\"One\",\"isLoading\":false,\"canGoBack\":false,\"canGoForward\":false}",
      "State {\"address\":\"https://example.com/one\",\"title\":\"Renamed\",\"isLoading\":false,\"canGoBack\":false,\"canGoForward\":false}"
    ].join("|"), harness.describe());
  }

  @TestMethod
  public async reportsAMainFrameLoadFailureButNotAnAbortedLoad(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/", true);
    harness.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://example.com/", true);
    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/frame", false);

    Assert.areEqual("LoadFailed {\"address\":\"https://example.com/\",\"code\":-105,\"description\":\"ERR_NAME_NOT_RESOLVED\"}", harness.describe());
  }

  @TestMethod
  public async refusesAPageNavigationOutsideItsOriginsAndReportsItButOnlyStopsAFramesOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);

    const prevented = [
      harness.contents.navigateFrame("https://example.com/next", true),
      harness.contents.navigateFrame("https://other.example.net/", true),
      harness.contents.navigateFrame("about:srcdoc", true),
      harness.contents.navigateFrame("https://other.example.net/frame", false),
      harness.contents.navigateFrame("about:srcdoc", false)
    ];

    Assert.areEqual("false,true,true,true,false", prevented.join(","));
    Assert.areEqual([
      "NavigationRefused {\"address\":\"https://other.example.net/\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"fromPress\":false}",
      "NavigationRefused {\"address\":\"about:srcdoc\",\"origin\":\"null\",\"isRedirect\":false,\"fromPress\":false}"
    ].join("|"), harness.describe());
  }

  @TestMethod
  public async reportsAFramesRefusedNavigationWithTheFrameAndSendsThatFrameToTheRefusedPage(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const frame = new FakeWebViewFrame(7);

    const prevented = harness.contents.navigateFrame("https://other.example.net/frame", false, frame);
    const gone = harness.contents.navigateFrame("https://other.example.net/gone", false, null);

    Assert.areEqual("true,true", [prevented, gone].join(","));
    Assert.areEqual("FrameNavigationRefused {\"address\":\"https://other.example.net/frame\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"frameId\":7}", harness.describe());
    Assert.areEqual(1, frame.scripts.length);
    Assert.isTrue((frame.scripts[0] ?? String.empty).startsWith("location.replace(\"data:text/html;base64,"));
    const html = OpenWebViewTests.readPage(frame.pages[0] ?? String.empty);
    Assert.isTrue(html.includes("<h1>Browser doesn't open https://other.example.net</h1>"));
    Assert.isTrue(html.includes("background:#202020;color:#F0F0F0;"));
  }

  @TestMethod
  public async reportsAFramesRefusedRequestAndRedirectAndSendsTheFrameThePageButNotForAFrameThatIsGone(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const frame = new FakeWebViewFrame(9);

    const asked = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://other.example.net/f", resourceType: "subFrame", frame });
    harness.open.noteRedirect({ id: 2, url: "https://example.com/f", redirectURL: "https://other.example.net/r" });
    const redirected = await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url: "https://other.example.net/r", resourceType: "subFrame", frame });
    const gone = await OpenWebViewTests.allowsAsync(harness.open, { id: 3, url: "https://other.example.net/g", resourceType: "subFrame", frame: null });
    const allowed = await OpenWebViewTests.allowsAsync(harness.open, { id: 4, url: "https://example.com/f", resourceType: "subFrame", frame });

    Assert.areEqual("false,false,false,true", [asked, redirected, gone, allowed].join(","));
    Assert.areEqual([
      "FrameNavigationRefused {\"address\":\"https://other.example.net/f\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"frameId\":9}",
      "FrameNavigationRefused {\"address\":\"https://other.example.net/r\",\"origin\":\"https://other.example.net\",\"isRedirect\":true,\"frameId\":9}"
    ].join("|"), harness.describe());
    Assert.areEqual(2, frame.pages.length);
  }

  @TestMethod
  public async sendsAPageToTheAddressItsFilterCutsAndChecksThatAddressAsARedirect(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { pages: true } })).startAsync();
    const page = { id: 1, url: "https://example.com/?a=1", resourceType: "mainFrame", method: "GET" };
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.filterCaller.cuts.set(page.url, new WebViewCutAddress("https://example.com/"));

    const first = await harness.open.judgeRequestAsync(page);
    const again = await harness.open.judgeRequestAsync(page);
    harness.open.noteRequestEnd(page.id, false);
    const next = await harness.open.judgeRequestAsync(page);
    harness.open.setAllowedOrigins([]);
    const refused = await harness.open.judgeRequestAsync({ ...page, id: 2 });

    Assert.areEqual(JSON.stringify([
      { cancel: false, redirectURL: "https://example.com/" }, { cancel: false }, { cancel: false, redirectURL: "https://example.com/" }, { cancel: true }
    ]), JSON.stringify([first, again, next, refused]));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async waitsForBothTheFilterAndThePrivacySettingsWhichStartTogetherBeforeItSendsAPageOn(isFilterFirst: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { pages: true } })).startAsync();
    const { filter, controls } = OpenWebViewTests.holdPage(harness);
    const answers: unknown[] = [];

    const judged = harness.open.judgeRequestAsync(OpenWebViewTests.CUT_PAGE).then(t => answers.push(t));
    await Condition.waitAsync(() => harness.filterCaller.requests.length === 1 && harness.contents.debugger.methods().includes("Network.setCookieControls"));
    (isFilterFirst ? filter : controls).resolve();
    await OpenWebViewTests.drainAsync();
    const early = answers.length;
    (isFilterFirst ? controls : filter).resolve();
    await judged;

    Assert.areEqual(0, early);
    Assert.areEqual(JSON.stringify([{ cancel: false, redirectURL: "https://example.com/" }]), JSON.stringify(answers));
  }

  @TestMethod
  public async refusesAPageWhosePermissionEndsWhileItsFilterIsAsked(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { pages: true } })).startAsync();
    const { filter, controls } = OpenWebViewTests.holdPage(harness);

    const judged = harness.open.judgeRequestAsync(OpenWebViewTests.CUT_PAGE);
    await Condition.waitAsync(() => harness.filterCaller.requests.length === 1);
    controls.resolve();
    harness.open.setAllowedOrigins([]);
    filter.resolve();

    Assert.areEqual(JSON.stringify({ cancel: true }), JSON.stringify(await judged));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async dropsAPageWhoseViewGetsOtherContentsWhileItsHostIsLookedUp(isPermitted: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { pages: true, inject: true } })).startAsync();
    const held = OpenWebViewTests.holdPage(harness);
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    held.filter.resolve();
    held.controls.resolve();

    const judged = harness.open.judgeRequestAsync(OpenWebViewTests.CUT_PAGE);
    const next = await OpenWebViewTests.replaceContentsAsync(harness);
    const sent = next.debugger.sent.length;
    if (!isPermitted)
      harness.open.setAllowedOrigins([]);
    lookup.resolve(["93.184.216.34"]);
    const answer = await judged;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(JSON.stringify({ cancel: true }), JSON.stringify(answer));
    Assert.areEqual("0,0,0", [harness.filterCaller.requests.length, harness.filterCaller.documents.length, next.debugger.sent.length - sent].join(","));
    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  public async dropsAPageWhoseViewGetsOtherContentsWhileItsFilterIsAsked(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { pages: true } })).startAsync();
    const { filter, controls } = OpenWebViewTests.holdPage(harness);

    const judged = harness.open.judgeRequestAsync(OpenWebViewTests.CUT_PAGE);
    await Condition.waitAsync(() => harness.filterCaller.requests.length === 1);
    await OpenWebViewTests.replaceContentsAsync(harness);
    controls.resolve();
    filter.resolve();

    Assert.areEqual(JSON.stringify({ cancel: true }), JSON.stringify(await judged));
    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  public async tellsTheFilterNoPageForARequestWhoseViewGetsOtherContentsWhileItsPageIsAwaited(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } })).startAsync();
    const { contents, filterCaller, open } = harness;
    open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    contents.show("https://example.com/");
    contents.loading = true;
    await open.allowsResponseAsync({ id: 1, url: "https://example.com/next", resourceType: "mainFrame", statusCode: 200 });

    const asked = OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.com/a.js", resourceType: "script" });
    await OpenWebViewTests.drainAsync();
    const early = filterCaller.requests.length;
    const next = await OpenWebViewTests.replaceContentsAsync(harness);
    next.show("https://example.org/");
    const isAllowed = await asked;

    Assert.areEqual("0,null,false", [early, ...filterCaller.requests.map(t => String(t.pageOrigin)), isAllowed].join(","));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async dropsAResponseWhoseViewGetsOtherContentsWhileItsProxyIsRead(isProxied: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } })).startAsync();
    const proxy = Promise.withResolvers<string>();
    harness.session.proxies.set("example.com", proxy.promise);
    harness.open.setAllowedOrigins(["https://example.com"]);

    const received = harness.open.allowsResponseAsync({ id: 1, url: "https://example.com/", resourceType: "mainFrame", ip: "10.0.0.1", statusCode: 200 });
    await OpenWebViewTests.replaceContentsAsync(harness);
    proxy.resolve(isProxied ? "PROXY 10.0.0.1:8080" : "DIRECT");

    Assert.isFalse(await received);
    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  public async injectsNothingOfAPageWhoseViewGetsOtherContentsWhileTheInjectionIsRead(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { inject: true } })).startAsync();
    const injection = Promise.withResolvers<WebViewInjection | null>();
    const page: IWebViewRequest = { id: 1, url: "https://example.com/", resourceType: "mainFrame", statusCode: 200 };
    harness.filterCaller.injection = () => injection.promise;
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.open.setAllowedOrigins(["https://example.com"]);

    const isSent = await OpenWebViewTests.allowsAsync(harness.open, page);
    const received = harness.open.allowsResponseAsync(page);
    await OpenWebViewTests.drainAsync();
    const next = await OpenWebViewTests.replaceContentsAsync(harness);
    injection.resolve(new WebViewInjection(".ad {}", "void 0;"));
    const isReceived = await received;
    next.show("https://example.com/");

    Assert.areEqual("true,false", [isSent, isReceived].join(","));
    Assert.areEqual("0,0,0", [...[harness.contents, next].map(t => t.debugger.sent.filter(u => String(Reflect.get(u.params, "source")).includes("void 0;")).length), next.styles.length].join(","));
  }

  @TestMethod
  public async asksTheFilterAboutANewPagesFirstRequestOnlyOnceThePageIsShownOrWithoutAPageAtABlockingRequestsLimitAndNeverWithTheLastOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } })).startAsync();
    const { contents, filterCaller, open } = harness;
    open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    for (const name of ["example.com", "example.org"])
      harness.session.addresses.set(name, ["93.184.216.34"]);
    contents.show("https://example.com/");
    const receiveAsync = (statusCode?: number): Promise<boolean> =>
      open.allowsResponseAsync({ id: 1, url: "https://example.org/", resourceType: "mainFrame", ...Object.isUndefined(statusCode) ? {} : { statusCode } });
    const askAsync = (resourceType: string = "script"): Promise<boolean> => OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.org/a.js", resourceType });

    await receiveAsync(200);
    await askAsync();
    contents.loading = true;
    await receiveAsync(302);
    await askAsync();
    await receiveAsync(200);
    const first = askAsync();
    await OpenWebViewTests.drainAsync();
    const held = filterCaller.requests.length;
    contents.show("https://example.org/");
    await first;
    await receiveAsync();
    const failed = askAsync();
    await OpenWebViewTests.drainAsync();
    const heldAgain = filterCaller.requests.length;
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.org/failed", true);
    await failed;
    await receiveAsync(200);
    const downloaded = askAsync();
    contents.emit("did-stop-loading");
    await downloaded;
    await receiveAsync(200);
    const late = askAsync("xhr");
    await OpenWebViewTests.drainAsync();
    harness.waits.elapse(1_000);
    await late;
    const last = askAsync();
    contents.emit("did-stop-loading");
    await last;
    await receiveAsync(204);
    await askAsync();

    Assert.areEqual("2,3", [held, heldAgain].join(","));
    Assert.areEqual("https://example.com,https://example.com,https://example.org,https://example.org,https://example.org,null,https://example.org,https://example.org", filterCaller.requests.map(t => t.pageOrigin).join(","));
  }

  @TestMethod
  public async asksTheFilterAboutAMovedFramesRequestOnlyOnceTheEngineSaysItMovedOrWithoutADocumentAtABlockingRequestsLimitAndNeverWithTheLastOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } })).startAsync();
    const { contents, filterCaller, open } = harness;
    open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    for (const name of ["example.com", "example.org"])
      harness.session.addresses.set(name, ["93.184.216.34"]);
    contents.show("https://example.com/");
    const before = new FakeWebViewFrame(9, "https://example.com");
    const after = new FakeWebViewFrame(9, "https://example.org");
    const receiveAsync = (statusCode: number = 200): Promise<boolean> => open.allowsResponseAsync({ id: 1, url: "https://example.org/f", resourceType: "subFrame", frame: before, statusCode });
    const askAsync = (frame: FakeWebViewFrame, resourceType: string = "image"): Promise<boolean> => OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.org/a.png", resourceType, frame });
    const moved = (routingId: number, isMainFrame: boolean = false, processId: number = FakeWebViewContents.PROCESS): void =>
      contents.emit("did-frame-navigate", {}, "https://example.org/f", 200, "OK", isMainFrame, processId, routingId);
    const heldAsync = async (): Promise<number> => {
      await OpenWebViewTests.drainAsync();
      return filterCaller.requests.length;
    };
    contents.loading = true;
    contents.frames = [1, 8, 9];

    await receiveAsync(302);
    await askAsync(before);
    await receiveAsync();
    const first = askAsync(after);
    moved(8);
    moved(9, true);
    moved(9, false, FakeWebViewContents.PROCESS + 1);
    await askAsync(new FakeWebViewFrame(8, "https://example.com"));
    const held = await heldAsync();
    moved(9);
    await first;
    await receiveAsync();
    const failed = askAsync(before);
    const heldAgain = await heldAsync();
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.org/f", false, FakeWebViewContents.PROCESS, 9);
    await failed;
    await receiveAsync();
    const downloaded = askAsync(before);
    contents.emit("did-stop-loading");
    await downloaded;
    await receiveAsync();
    const late = askAsync(before, "xhr");
    await OpenWebViewTests.drainAsync();
    harness.waits.elapse(1_000);
    await late;
    const last = askAsync(before);
    open.noteDownload("https://example.org/f");
    await last;
    contents.show("https://example.com/next");
    await askAsync(before);

    Assert.areEqual("2,3", [held, heldAgain].join(","));
    Assert.areEqual("https://example.com,https://example.com,https://example.org,https://example.com,https://example.com,null,https://example.com,https://example.com", filterCaller.requests.map(t => String(t.frameOrigin)).join(","));
    Assert.areEqual("https://example.com", [...new Set(filterCaller.requests.map(t => t.pageOrigin))].join(","));
  }

  @TestMethod
  public async keepsAFramesRequestWaitingWhileOnlyTheContentsItsViewHadBeforeSaysAFrameMoved(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } })).startAsync();
    const { contents, filterCaller, open } = harness;
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    await open.bindAsync(fresh);
    fresh.show("https://example.com/");
    fresh.loading = true;
    const frame = new FakeWebViewFrame(9, "https://example.com");
    const moved = (guest: FakeWebViewContents): void =>
      guest.emit("did-frame-navigate", {}, "https://example.com/f", 200, "OK", false, FakeWebViewContents.PROCESS, 9);

    await open.allowsResponseAsync({ id: 1, url: "https://example.com/f", resourceType: "subFrame", frame, statusCode: 200 });
    const asked = OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.com/a.png", resourceType: "image", frame });
    moved(contents);
    await OpenWebViewTests.drainAsync();
    const held = filterCaller.requests.length;
    moved(fresh);
    await asked;

    Assert.areEqual("0,https://example.com", [held, ...filterCaller.requests.map(t => String(t.frameOrigin))].join(","));
  }

  @TestMethod
  @TestData("downloaded", "https://example.com")
  @TestData("crashed", "https://example.com")
  @TestData("gone", "null")
  @TestData("closed", "null")
  public async endsTheWaitForANewPageOnceItsLoadOrItsViewEnds(end: string, page: string): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } })).startAsync();
    const { contents, filterCaller, open } = harness;
    const frame = new FakeWebViewFrame(9, "https://example.com");
    open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    contents.show("https://example.com/");
    contents.loading = true;
    contents.frames = [9];
    const load = { url: "https://example.com/next", statusCode: 200 };
    await open.allowsResponseAsync({ ...load, id: 1, resourceType: "mainFrame" });
    const inner = { ...load, url: "https://example.com/frame" };
    await open.allowsResponseAsync({ ...inner, id: 2, resourceType: "subFrame", frame });

    const asked = OpenWebViewTests.allowsAsync(open, { id: 3, url: "https://example.com/a.png", resourceType: "image", frame });
    await OpenWebViewTests.drainAsync();
    const early = filterCaller.requests.length;
    if (end === "downloaded")
      for (const { url } of [load, inner])
        open.noteDownload(url);
    if (end === "crashed")
      contents.emit("render-process-gone", {}, { reason: "crashed" });
    if (end === "gone")
      contents.emit("destroyed");
    if (end === "closed")
      open.close();
    const isAllowed = await asked;

    Assert.areEqual([0, page, page === "null" ? "false" : "true"].join(","), [early, ...filterCaller.requests.map(t => t.pageOrigin), isAllowed].join(","));
  }

  @TestMethod
  @TestData("shown", true, "0,https://example.org")
  @TestData("unreported", true, "0,null")
  @TestData("unreported", false, "0,null")
  public async waitsForTheEnginesWordOfAnAnsweredLoadThatIsGivenUpAndNamesNoPageWithoutIt(word: string, reportsRequestEnds: boolean, expected: string): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } }), "linux", null, reportsRequestEnds).startAsync();
    const { contents, filterCaller, open } = harness;
    open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    for (const name of ["example.com", "example.org"])
      harness.session.addresses.set(name, ["93.184.216.34"]);
    contents.show("https://example.com/");
    contents.loading = true;
    await open.allowsResponseAsync({ id: 1, url: "https://example.org/film.mp4", resourceType: "mainFrame", statusCode: 200 });

    const asked = OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.org/film.mp4", resourceType: "media" });
    if (reportsRequestEnds)
      open.noteRequestEnd(1, true);
    await OpenWebViewTests.drainAsync();
    const early = filterCaller.requests.length;
    if (word === "shown")
      contents.show("https://example.org/film.mp4");
    else
      harness.waits.elapse(10_000);
    await asked;

    Assert.areEqual(expected, [early, ...filterCaller.requests.map(t => t.pageOrigin)].join(","));
  }

  @TestMethod
  @TestData("dropped", 2)
  @TestData("dropped before its request", 2)
  @TestData("dropped twice", 2)
  @TestData("dropped with its request and its loading", 2)
  @TestData("dropped after an error page", 2)
  @TestData("dropped after its own redirect", 2)
  @TestData("dropped after the older page's redirect", 2)
  @TestData("dropped under a moving pointer", 2)
  @TestData("dropped after a click in the older page", 2)
  @TestData("dropped after a key in the older page", 2)
  @TestData("dropped after a click before the older page's load failed", 2)
  @TestData("dropped after a click that moves within the older page", 2)
  @TestData("dropped before the older page forwards by itself", 2)
  @TestData("dropped before the older page's own page shows", 2)
  @TestData("dropped before the older page forwards twice", 2)
  @TestData("dropped before the older page forwards to a refused address", 2)
  @TestData("dropped for a page without an address", 2)
  @TestData("dropped and then not found", 2)
  @TestData("still loading", 1)
  @TestData("not passed over", 1)
  @TestData("answered", 1)
  @TestData("shown without a request", 1)
  @TestData("failed", 1)
  @TestData("aborted", 1)
  @TestData("refused by its address", 1)
  @TestData("stopped", 1)
  @TestData("moved back", 1)
  @TestData("reloaded", 1)
  @TestData("link pressed", 1)
  @TestData("link pressed after the older page forwards by itself", 1)
  @TestData("forwarded by the older page to the same address", 1)
  @TestData("forwarded by the page on show before the older page", 1)
  @TestData("refused link pressed", 1)
  @TestData("another page asked for by the engine", 1)
  @TestData("origins withdrawn", 1)
  @TestData("public navigation withdrawn", 1)
  @TestData("crashed", 1)
  @TestData("replaced", 1)
  @TestData("destroyed", 1)
  @TestData("closed", 1)
  public async loadsTheNewestAddressOnceMoreOnlyWhenTheEngineDroppedItForAnOlderPage(course: string, loads: number): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    open.setAllowedOrigins(["https://example.com"], course === "public navigation withdrawn");
    const load = (id: number, page: string): IWebViewRequest => ({ id, url: `https://example.com/${page}`, resourceType: "mainFrame", method: "GET" });
    const pass = (): void => contents.show("https://example.com/a");
    const drop = (): void => open.noteRequestEnd(2, false, true);
    const stop = (): void => {
      contents.loading = false;
      contents.emit("did-stop-loading");
    };
    await open.navigateAsync("https://example.com/a");
    contents.loading = true;
    await open.judgeRequestAsync(load(1, "a"));
    if (course !== "dropped after the older page's redirect")
      await open.judgeResponseAsync({ ...load(1, "a"), statusCode: 200 });
    await open.navigateAsync("https://example.com/b#part");
    if (!["dropped before its request", "shown without a request"].includes(course))
      await open.judgeRequestAsync(load(2, "b"));

    switch (course) {
      case "dropped before its request":
        pass();
        break;
      case "dropped twice":
        pass();
        drop();
        await open.judgeRequestAsync(load(3, "b"));
        pass();
        open.noteRequestEnd(3, false, true);
        break;
      case "dropped after an error page":
        contents.showError("https://example.com/a");
        contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/a", true, 7, 1);
        drop();
        break;
      case "dropped after its own redirect":
        await open.judgeResponseAsync({ ...load(2, "b"), statusCode: 302 });
        open.noteRedirect({ id: 2, url: "https://example.com/b", redirectURL: "https://example.com/c" });
        await open.judgeRequestAsync(load(2, "c"));
        pass();
        drop();
        break;
      case "dropped after the older page's redirect":
        open.noteRedirect({ id: 1, url: "https://example.com/a", redirectURL: "https://example.com/d" });
        await open.judgeRequestAsync(load(1, "d"));
        contents.show("https://example.com/d");
        drop();
        break;
      case "dropped under a moving pointer":
        pass();
        contents.inputInPage("mouseMove");
        drop();
        break;
      case "dropped for a page without an address":
        contents.show(String.empty);
        drop();
        break;
      case "dropped and then not found":
        pass();
        contents.loadFailure = new Error("ERR_NAME_NOT_RESOLVED");
        drop();
        await OpenWebViewTests.drainAsync();
        break;
      case "still loading":
        pass();
        contents.emit("did-stop-loading");
        contents.show("https://example.com/b#part");
        break;
      case "not passed over":
        drop();
        break;
      case "answered":
        pass();
        await open.judgeResponseAsync({ ...load(2, "b"), statusCode: 200 });
        drop();
        break;
      case "shown without a request":
        pass();
        contents.show("https://example.com/b");
        break;
      case "failed":
        pass();
        contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/b", true, 7, 1);
        drop();
        break;
      case "aborted":
        pass();
        open.noteRequestEnd(2, true);
        break;
      case "refused by its address":
        pass();
        harness.session.addresses.set("example.com", ["127.0.0.1"]);
        await open.judgeRequestAsync(load(2, "b"));
        drop();
        break;
      case "stopped":
        pass();
        await open.actAsync(WebViewAction.Stop);
        drop();
        break;
      case "moved back":
        contents.show("https://example.com/first");
        pass();
        await open.actAsync(WebViewAction.Back);
        drop();
        break;
      case "reloaded":
        pass();
        await open.actAsync(WebViewAction.Reload);
        drop();
        break;
      case "link pressed":
        pass();
        contents.inputInPage("mouseDown");
        contents.inputInPage("mouseUp");
        Assert.isFalse(contents.navigateFrame("https://example.com/link", true));
        drop();
        break;
      case "link pressed after the older page forwards by itself":
        pass();
        Assert.isFalse(contents.navigateFrame("https://example.com/own", true));
        contents.inputInPage("mouseDown");
        contents.inputInPage("mouseUp");
        Assert.isFalse(contents.navigateFrame("https://example.com/link", true));
        drop();
        break;
      case "forwarded by the older page to the same address":
        pass();
        Assert.isFalse(contents.navigateFrame("https://example.com/b", true));
        drop();
        break;
      case "forwarded by the page on show before the older page":
        Assert.isFalse(contents.navigateFrame("https://example.com/own", true));
        await open.judgeRequestAsync(load(3, "own"));
        pass();
        drop();
        break;
      case "refused link pressed":
        pass();
        contents.inputInPage("mouseDown");
        contents.inputInPage("mouseUp");
        Assert.isTrue(contents.navigateFrame("https://example.org/", true));
        drop();
        break;
      case "dropped before the older page forwards by itself":
        pass();
        Assert.isFalse(contents.navigateFrame("https://example.com/own", true));
        await open.judgeRequestAsync(load(3, "own"));
        drop();
        break;
      case "dropped before the older page's own page shows":
        pass();
        Assert.isFalse(contents.navigateFrame("https://example.com/own", true));
        await open.judgeRequestAsync(load(3, "own"));
        await open.judgeResponseAsync({ ...load(3, "own"), statusCode: 200 });
        contents.show("https://example.com/own");
        drop();
        break;
      case "dropped before the older page forwards twice":
        pass();
        Assert.isFalse(contents.navigateFrame("https://example.com/own", true));
        await open.judgeRequestAsync(load(3, "own"));
        Assert.isFalse(contents.navigateFrame("https://example.com/next", true));
        await open.judgeRequestAsync(load(4, "next"));
        drop();
        break;
      case "dropped before the older page forwards to a refused address":
        pass();
        Assert.isTrue(contents.navigateFrame("https://example.org/", true));
        drop();
        break;
      case "dropped after a click in the older page":
        pass();
        contents.inputInPage("mouseDown");
        contents.inputInPage("mouseUp");
        drop();
        break;
      case "dropped after a key in the older page":
        pass();
        contents.inputInPage("rawKeyDown", "a");
        contents.inputInPage("keyUp", "a");
        drop();
        break;
      case "dropped after a click that moves within the older page":
        pass();
        contents.inputInPage("mouseDown");
        contents.inputInPage("mouseUp");
        contents.emit("did-navigate-in-page", {}, "https://example.com/a#part", true, 1, 1);
        drop();
        break;
      case "dropped after a click before the older page's load failed":
        pass();
        contents.inputInPage("mouseDown");
        contents.emit("did-fail-load", {}, -106, "ERR_INTERNET_DISCONNECTED", "https://example.com/a", true, 7, 1);
        break;
      case "another page asked for by the engine":
        pass();
        await open.judgeRequestAsync(load(3, "other"));
        drop();
        break;
      case "origins withdrawn":
        pass();
        open.setAllowedOrigins([]);
        drop();
        break;
      case "public navigation withdrawn":
        pass();
        open.revokePublicNavigation();
        drop();
        break;
      case "crashed":
        pass();
        contents.emit("render-process-gone", {}, { reason: "crashed" });
        drop();
        break;
      case "replaced":
        pass();
        await OpenWebViewTests.replaceContentsAsync(harness);
        drop();
        break;
      case "destroyed":
        pass();
        contents.destroyed = true;
        drop();
        break;
      case "closed":
        pass();
        open.close();
        drop();
        break;
      default:
        pass();
        drop();
        break;
    }
    const again = contents.calls.slice(-2).join("|");
    if (course !== "dropped")
      stop();

    if (["dropped", "dropped twice", "dropped after an error page"].includes(course))
      Assert.areEqual("stop|load https://example.com/b#part", again);
    Assert.areEqual(loads, contents.calls.filter(t => t === "load https://example.com/b#part").length);
    Assert.areEqual(loads - 1, harness.logs.filter(t => t.includes("loads its newest address once more")).length);
  }

  @TestMethod
  public async startsNoWaitForALoadThatEndedWhileItsInjectionWasRead(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true, inject: true } })).startAsync();
    const { contents, filterCaller, open } = harness;
    const injection = Promise.withResolvers<WebViewInjection | null>();
    open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    contents.show("https://example.com/");
    contents.loading = true;
    filterCaller.injection = () => injection.promise;
    const load: IWebViewRequest = { id: 1, url: "https://example.com/next", resourceType: "mainFrame", method: "GET" };
    await OpenWebViewTests.allowsAsync(open, load);

    const answered = open.allowsResponseAsync({ ...load, statusCode: 200 });
    await OpenWebViewTests.drainAsync();
    open.noteRequestEnd(load.id, true);
    injection.resolve(null);
    await answered;
    void OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.com/a.png", resourceType: "image" });
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("https://example.com", filterCaller.requests.map(t => t.pageOrigin).join(","));
  }

  @TestMethod
  @TestData("the page's port", "opened", 4600, true, 1)
  @TestData("the port of a page a redirect led to", "redirected", 4600, true, 1)
  @TestData("another port", "opened", 4700, false, 0)
  @TestData("the port of a page another one replaced", "replaced", 4600, true, 0)
  public async refusesAPageOnceWhoseAddressBecomesTheAppsOwnWhileItsInjectionIsRead(_name: string, course: string, port: number, isCancelled: boolean, refusals: number): Promise<void> {
    const harness = new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true, inject: true } }), "linux", null, true, false, new SiteGate(), true, () => Promise.resolve());
    const { contents, filterCaller, open } = harness;
    const injection = Promise.withResolvers<WebViewInjection | null>();
    open.setAllowedOrigins([], true);
    await harness.startAsync();
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    contents.show("https://example.com/");
    filterCaller.injection = () => injection.promise;
    const load: IWebViewRequest = { id: 1, url: "https://example.com:4600/", resourceType: "mainFrame", method: "GET" };
    if (course === "redirected") {
      await OpenWebViewTests.allowsAsync(open, { ...load, url: "https://example.com/first" });
      open.noteRedirect({ id: load.id, webContentsId: 7, url: "https://example.com/first", redirectURL: load.url });
    }
    const isAsked = await OpenWebViewTests.allowsAsync(open, load);

    let isAnswered = false;
    const answered = open.judgeResponseAsync({ ...load, statusCode: 200 }).finally(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    const isHeld = !isAnswered;
    if (course === "replaced")
      await OpenWebViewTests.allowsAsync(open, { ...load, id: 2, url: "https://example.com/next" });
    harness.ports = [port];
    injection.resolve(null);
    const { cancel } = await answered;
    await OpenWebViewTests.drainAsync();

    const refusal = { address: load.url, origin: "https://example.com:4600", isRedirect: course === "redirected", fromPress: false, isAppPort: true };
    Assert.areEqual(`true,true,${isCancelled}`, [isAsked, isHeld, cancel].join(","));
    Assert.areEqual(JSON.stringify(Array.from({ length: refusals }, () => refusal)),
      JSON.stringify(harness.events.filter(t => t.kind === WebViewEventKind.NavigationRefused).map(t => t.details)));
  }

  @TestMethod
  public async startsNoWaitForALoadThatEndedWhileItsAnswerWaitedForThePrintRule(): Promise<void> {
    const harness = new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } }));
    const { contents, filterCaller, open } = harness;
    const added = Promise.withResolvers<unknown>();
    contents.debugger.replies.set(
      "Page.addScriptToEvaluateOnNewDocument",
      params => Reflect.get(params, "worldName") === "noldova.prints" ? added.promise : Promise.resolve({}));
    await harness.startAsync();
    open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    contents.show("https://example.com/");
    contents.loading = true;
    const load: IWebViewRequest = { id: 1, url: "https://example.com/next", resourceType: "mainFrame", method: "GET" };
    await OpenWebViewTests.allowsAsync(open, load);
    await OpenWebViewTests.drainAsync();

    let isAnswered = false;
    const answered = open.judgeResponseAsync({ ...load, statusCode: 200 }).then(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    const early = isAnswered;
    open.noteRequestEnd(load.id, true);
    added.resolve({ identifier: "3" });
    await answered;
    void OpenWebViewTests.allowsAsync(open, { id: 2, url: "https://example.com/a.png", resourceType: "image" });
    await OpenWebViewTests.drainAsync();

    Assert.isFalse(early);
    Assert.areEqual("https://example.com", filterCaller.requests.map(t => t.pageOrigin).join(","));
  }

  @TestMethod
  public async keepsLoadsOfOneAddressWaitingWhenADownloadCanBeEithers(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } })).startAsync();
    const { contents, filterCaller, open } = harness;
    const frame = new FakeWebViewFrame(9, "https://example.com");
    open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    harness.session.addresses.set("example.org", ["93.184.216.34"]);
    contents.show("https://example.com/");
    contents.loading = true;
    contents.frames = [9];
    const load = { url: "https://example.org/next", statusCode: 200 };
    await open.allowsResponseAsync({ ...load, id: 1, resourceType: "mainFrame" });
    await open.allowsResponseAsync({ ...load, id: 2, resourceType: "subFrame", frame });

    const asked = OpenWebViewTests.allowsAsync(open, { id: 3, url: "https://example.org/a.png", resourceType: "image" });
    open.noteDownload(load.url);
    await OpenWebViewTests.drainAsync();
    const held = filterCaller.requests.length;
    contents.show(load.url);
    await asked;

    Assert.areEqual("0,https://example.org", [held, ...filterCaller.requests.map(t => t.pageOrigin)].join(","));
  }

  @TestMethod
  public async allowsARequestOfAViewThatHasNoPageYet(): Promise<void> {
    const harness = new OpenWebViewHarness(WebViewDeclaration.fromJson({ filter: { requests: true } }));
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    const allowed = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://example.com/a.js", resourceType: "script" });

    Assert.isTrue(allowed);
    Assert.areEqual("null", harness.filterCaller.requests.map(t => t.pageOrigin).join(","));
  }

  @TestMethod
  public async namesOnlyATargetTheFrameChoseItselfAndKeepsARedirectsAParentsOrARefusedLoadsTargetOutOfThePage(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const [frame, parent] = [new FakeWebViewFrame(7), new FakeWebViewFrame(1)];
    const title = (): string => /<h1>(.*?)<\/h1>/u.exec(OpenWebViewTests.readPage(frame.pages.at(-1) ?? String.empty))?.[1] ?? String.empty;

    harness.contents.navigateFrame("https://own.example.net/a", false, frame);
    const own = title();
    harness.contents.navigateFrame("https://secret.example.org/p", false, frame, parent);
    const fromParent = title();
    harness.contents.navigateFrame("https://secret.example.org/n", false, frame, null);
    const fromNobody = title();
    await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://secret.example.org/l", resourceType: "subFrame", frame });
    const loaded = title();
    harness.open.noteRedirect({ id: 2, url: "https://example.com/f", redirectURL: "https://secret.example.org/r" });
    await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url: "https://secret.example.org/r", resourceType: "subFrame", frame });
    const redirected = title();

    Assert.areEqual(["Browser doesn't open https://own.example.net", ...Array.from({ length: 4 }, () => "Browser doesn't open this address")].join("|"),
      [own, fromParent, fromNobody, loaded, redirected].join("|"));
    Assert.isFalse(frame.pages.some(t => OpenWebViewTests.readPage(t).includes("secret")));
    Assert.areEqual(4, harness.describe().split("\"address\":\"https://secret.example.org/").length - 1);
  }

  @TestMethod
  public async letsOnlyTheRefusedFrameItselfShowItsPageAndOnlyOnceBeforeItsNextNavigation(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const [frame, other, parent] = [new FakeWebViewFrame(7), new FakeWebViewFrame(8), new FakeWebViewFrame(1)];
    const refuse = (): string => {
      harness.contents.navigateFrame("https://other.example.net/frame", false, frame);
      return frame.pages.at(-1) ?? String.empty;
    };

    const first = refuse();
    const shown = harness.contents.navigateFrame(first, false, frame);
    const again = harness.contents.navigateFrame(first, false, frame);
    const second = refuse();
    const inOther = harness.contents.navigateFrame(second, false, other, other);
    const fromParent = harness.contents.navigateFrame(second, false, frame, parent);
    const afterParent = harness.contents.navigateFrame(second, false, frame);
    const third = refuse();
    const onward = harness.contents.navigateFrame("https://example.com/next", false, frame);
    const afterOnward = harness.contents.navigateFrame(third, false, frame);
    const fourth = refuse();
    const otherPage = harness.contents.navigateFrame(first, false, frame);
    const afterOtherPage = harness.contents.navigateFrame(fourth, false, frame);
    const fifth = refuse();
    harness.contents.emit("did-start-navigation", { url: "https://example.com/#part", isMainFrame: true, isSameDocument: true });
    harness.contents.emit("did-start-navigation", { url: "https://example.com/frame", isMainFrame: false, isSameDocument: false });
    const afterSameDocument = harness.contents.navigateFrame(fifth, false, frame);
    const sixth = refuse();
    harness.contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
    const afterNextPage = harness.contents.navigateFrame(sixth, false, frame);

    Assert.areEqual("false,true,true,true,true,false,true,true,true,false,true",
      [shown, again, inOther, fromParent, afterParent, onward, afterOnward, otherPage, afterOtherPage, afterSameDocument, afterNextPage].join(","));
    Assert.areEqual(6, new Set([first, second, third, fourth, fifth, sixth]).size);
  }

  @TestMethod
  public async letsTheEnginesPdfViewerInBelowAPdfButNotWhenAPageAsksOrAnAgentControlsTheView(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.isShown = true;
    harness.open.setAllowedOrigins(["https://example.com"]);
    const viewer = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai";
    const document = new FakeWebViewFrame(1, "https://example.com");
    const shown = new FakeWebViewFrame(2, viewer, document);
    const answer = (id: number): Promise<IWebViewResponseAnswer> => harness.open.judgeResponseAsync({
      id, url: "https://example.com/a.pdf", resourceType: "mainFrame", frame: document, statusCode: 200, responseHeaders: { "Content-Type": ["application/pdf"] }
    });
    const page: IWebViewRequest = { id: 2, url: `${viewer}/index.html`, resourceType: "subFrame", frame: new FakeWebViewFrame(2, "https://example.com", document) };

    const early = await OpenWebViewTests.allowsAsync(harness.open, page);
    await answer(1);
    const first = await OpenWebViewTests.allowsAsync(harness.open, page);
    const again = await OpenWebViewTests.allowsAsync(harness.open, page);
    const got = await harness.open.judgeResponseAsync(page);
    const isContentStopped = harness.contents.navigateFrame(`${viewer}/7c0ab6e2`, false, new FakeWebViewFrame(3, "https://example.com", shown), shown);
    const isPagesStopped = harness.contents.navigateFrame(page.url, false, new FakeWebViewFrame(4, "https://example.com", document), document);
    const before = harness.describe();
    await harness.open.setControlledAsync(true);
    await harness.open.setControlledAsync(true);
    const taken = harness.describe().slice(before.length);
    harness.contents.show("https://example.com/framed");
    const shownAgain = harness.describe().slice(before.length + taken.length);
    const reported = harness.describe();
    const frame = new FakeWebViewFrame(5, "https://example.com", document);
    await harness.open.judgeResponseAsync({
      id: 4, url: "https://example.com/a.pdf", resourceType: "subFrame", frame, statusCode: 200, responseHeaders: { "Content-Type": ["application/pdf"] }
    });
    const isFramedAllowed = await OpenWebViewTests.allowsAsync(harness.open, { ...page, frame: new FakeWebViewFrame(6, "https://example.com", frame) });
    const framed = harness.describe().slice(reported.length);
    await answer(3);
    const isAgentsAllowed = await OpenWebViewTests.allowsAsync(harness.open, page);
    const hidden = harness.describe().slice(reported.length);

    Assert.areEqual(2, taken.split("\"isPdfHidden\":true}").length);
    Assert.isTrue(taken.startsWith("|State "));
    Assert.isTrue(shownAgain.startsWith("|State ") && !shownAgain.includes("isPdfHidden"));
    Assert.isFalse(isFramedAllowed);
    Assert.areEqual(String.empty, framed);
    Assert.isTrue(hidden.startsWith("|State ") && hidden.endsWith(",\"isPdfHidden\":true}"));
    Assert.areEqual("false,true,false", [early, first, again].join(","));
    Assert.areEqual("{\"cancel\":false}", JSON.stringify(got));
    Assert.areEqual("false,true", [isContentStopped, isPagesStopped].join(","));
    Assert.isFalse(isAgentsAllowed);
  }

  @TestMethod
  @TestData("still behind", null)
  @TestData("shown", true)
  @TestData("taken by an agent", false)
  @TestData("at another page", false)
  @TestData("without the PDF's frame", false)
  @TestData("without its page", false)
  @TestData("closed", false)
  public async holdsTheViewerOfAPdfBehindUntilTheViewIsShown(next: string, expected: boolean | null): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents, open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    const answers: boolean[] = [];
    const asked = OpenWebViewTests.allowsAsync(open, viewer).then(t => answers.push(t));
    await OpenWebViewTests.drainAsync();
    const early = answers.length;

    switch (next) {
      case "shown":
        open.isShown = false;
        open.isShown = true;
        break;
      case "taken by an agent":
        await open.setControlledAsync(true);
        break;
      case "at another page":
        contents.show("https://example.com/b");
        break;
      case "without the PDF's frame":
        open.noteRequestEnd(viewer.id, true);
        break;
      case "without its page":
        contents.emit("destroyed");
        break;
      case "closed":
        open.close();
        break;
    }
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(0, early);
    Assert.areEqual(expected, answers[0] ?? null);
    open.close();
    await asked;
  }

  @TestMethod
  public async letsAViewerThatOpenedLoadItsFilesAlsoOnceItsViewIsBehind(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    await OpenWebViewTests.showPdfAsync(harness);
    const viewer = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai";
    const frame = new FakeWebViewFrame(2, viewer, new FakeWebViewFrame(1, "https://example.com"));
    harness.open.isShown = false;

    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { id: 3, url: `${viewer}/main.js`, resourceType: "script", frame }));
  }

  @TestMethod
  public async opensNoPdfForAViewThatIsClosed(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    harness.open.close();

    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, viewer));
  }

  @TestMethod
  @TestData("asked after its page finished", "false")
  @TestData("asked before its page finished", "false")
  @TestData("asked before its page finished, and the page can't answer", "false")
  @TestData("asked on a page that still loads", "")
  @TestData("shown before the page answers", "")
  public async saysThatAPageHasLoadedOnceOnlyThePdfInItWaitsToBeShown(when: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    const readLoading = (from: number): string => [...harness.describe().slice(from).matchAll(/"isLoading":(true|false)/gu)].map(t => t[1]).join();
    if (when.endsWith("can't answer"))
      contents.onIsolated = () => Promise.reject(new Error("The frame is gone."));
    contents.loading = true;
    contents.staysOnPage = when === "asked after its page finished";
    contents.emit("did-start-loading");
    const before = harness.describe().length;

    const asked = open.judgeRequestAsync(viewer);
    await OpenWebViewTests.drainAsync();
    if (when.startsWith("asked before")) {
      contents.emit("did-frame-finish-load", {}, true, 1, 1);
      contents.staysOnPage = true;
    }
    if (when.startsWith("shown")) {
      contents.emit("did-frame-finish-load", {}, true, 1, 1);
      contents.staysOnPage = true;
      open.isShown = true;
    }
    await OpenWebViewTests.drainAsync();
    const waiting = readLoading(before);
    const asleep = await open.sleepAsync(() => true);
    open.isShown = true;
    const answer = await asked;

    Assert.areEqual(expected, waiting);
    Assert.areEqual(when.startsWith("shown") ? "Shown" : expected === "false" ? "Question" : "NoPage", asleep);
    Assert.isFalse(answer.cancel);
  }

  @TestMethod
  @TestData("behind", "refused", "null,null,true,false")
  @TestData("behind, and shown meanwhile", "refused", "null,true,true,false")
  @TestData("shown, and asked meanwhile", "refused", "null,true,true,false")
  @TestData("behind", "given", "null,false,false,true")
  @TestData("behind, and shown meanwhile", "given", "null,false,false,true")
  @TestData("shown, and asked meanwhile", "given", "null,false,false,true")
  public async decidesOnAWaitingPdfOnceItIsKnownWhetherAnAgentGetsItsView(where: string, outcome: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents, open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    const taken = Promise.withResolvers<void>();
    contents.debugger.replies.set("WebAuthn.enable", () => taken.promise);
    const answers: boolean[] = [];
    const ask = (): void => void OpenWebViewTests.allowsAsync(open, viewer).then(t => answers.push(t));
    const readAnswerAsync = async (): Promise<boolean | null> => {
      await OpenWebViewTests.drainAsync();
      return answers[0] ?? null;
    };
    open.isShown = where.startsWith("shown");
    if (!open.isShown)
      ask();
    await OpenWebViewTests.drainAsync();

    const given = open.setControlledAsync(true);
    await OpenWebViewTests.drainAsync();
    if (open.isShown)
      ask();
    else if (where.endsWith("shown meanwhile"))
      open.isShown = true;
    const during = await readAnswerAsync();
    if (outcome === "given")
      taken.resolve();
    else
      taken.reject(new Error("The keys can't be taken."));
    const isGiven = await given;
    const after = await readAnswerAsync();
    open.isShown = true;
    const atLast = await readAnswerAsync();
    const isHidden = harness.describe().split("|State ").at(-1)?.includes("\"isPdfHidden\":true") === true;

    Assert.areEqual(outcome === "given", isGiven);
    Assert.areEqual(expected, [String(during), String(after), String(atLast), isHidden].join(","));
  }

  @TestMethod
  public async endsTheWaitOfAPdfWhenAnotherPageTakesItsViewBeforeThatPageShows(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    const answers: boolean[] = [];
    const asked = OpenWebViewTests.allowsAsync(open, viewer).then(t => answers.push(t));
    await OpenWebViewTests.drainAsync();
    const next = new FakeWebViewContents(8);
    next.url = "https://example.com/b";
    next.loading = true;
    next.staysOnPage = true;
    const before = harness.describe().length;

    await open.bindAsync(next);
    await OpenWebViewTests.drainAsync();
    const early = answers.join(",");
    const states = [...harness.describe().slice(before).matchAll(/"isLoading":(true|false)/gu)].map(t => t[1]);
    open.isShown = true;
    await asked;

    Assert.areEqual("false", early);
    Assert.areEqual("true", states.join(","));
    Assert.areEqual("false", answers.join(","));
  }

  @TestMethod
  public async saysThatAPageLoadsAgainOnceItsPdfIsShownUntilTheViewerHasLoaded(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    contents.loading = true;
    contents.staysOnPage = true;
    contents.emit("did-start-loading");
    const before = harness.describe().length;
    const readLoading = (): string => [...harness.describe().slice(before).matchAll(/"isLoading":(true|false)/gu)].map(t => t[1]).join();

    const asked = open.judgeRequestAsync(viewer);
    await OpenWebViewTests.drainAsync();
    const waiting = readLoading();
    open.isShown = true;
    const shown = readLoading();
    open.isShown = false;
    const asleep = await open.sleepAsync(() => true);
    contents.loading = false;
    contents.emit("did-stop-loading");
    const loaded = readLoading();

    Assert.isFalse((await asked).cancel);
    Assert.areEqual("false|false,true|false,true,false", [waiting, shown, loaded].join("|"));
    Assert.areEqual("NoPage", asleep);
  }

  @TestMethod
  @TestData("before", "finished", "|false")
  @TestData("after", "finished", "false,true|false,true,false")
  @TestData("after", "failed", "false,true|false,true,false")
  @TestData("after", "without a page", "false,true|false,true,false")
  @TestData("after", "a download", "false,true|false,true,false")
  @TestData("after", "aborted", "false,true|false,true,false")
  @TestData("after", "refused", "false,true|false,true,false")
  @TestData("after", "gone before its request", "false,true|false,true,false")
  @TestData("after", "stopped", "false,true|false,true,false")
  public async countsAFrameThatLoadsBesideAWaitingPdfUntilItsLoadEnds(order: string, ending: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    const frame = new FakeWebViewFrame(3, "https://example.com", new FakeWebViewFrame(1, "https://example.com"));
    const request: IWebViewRequest = { id: 5, url: "https://example.com/frame", resourceType: "subFrame", frame };
    contents.frames = [1, 2, 3];
    contents.loading = true;
    contents.staysOnPage = true;
    contents.emit("did-start-loading");
    const before = harness.describe().length;
    const readLoading = (): string => [...harness.describe().slice(before).matchAll(/"isLoading":(true|false)/gu)].map(t => t[1]).join();
    const startAsync = async (): Promise<void> => {
      contents.emit("did-start-navigation", { url: request.url, isMainFrame: false, isSameDocument: false, frame, initiator: null });
      if (ending !== "gone before its request")
        await open.judgeRequestAsync(request);
    };

    if (order === "before")
      await startAsync();
    const asked = open.judgeRequestAsync(viewer);
    await OpenWebViewTests.drainAsync();
    if (order === "after")
      await startAsync();
    await OpenWebViewTests.drainAsync();
    const during = [readLoading(), await open.sleepAsync(() => true)];
    switch (ending) {
      case "finished":
        contents.emit("did-frame-finish-load", {}, false, FakeWebViewContents.PROCESS, 3);
        break;
      case "failed":
        contents.emit("did-fail-load", {}, -324, "ERR_EMPTY_RESPONSE", request.url, false, FakeWebViewContents.PROCESS, 3);
        break;
      case "without a page":
        await open.judgeResponseAsync({ ...request, statusCode: 204 });
        break;
      case "a download":
        await open.judgeResponseAsync({ ...request, statusCode: 200 });
        open.noteRequestEnd(request.id, false);
        open.noteDownload(request.url);
        break;
      case "aborted":
        open.noteRequestEnd(request.id, true);
        break;
      case "refused":
        contents.navigateFrame("https://refused.example/", false, frame);
        break;
      case "gone before its request":
        contents.frames = [1, 2];
        open.noteRequestEnd(6, true);
        break;
      case "stopped":
        contents.emit("did-stop-loading");
        break;
    }
    await OpenWebViewTests.drainAsync();
    const after = [readLoading(), await open.sleepAsync(() => true)];
    open.isShown = true;
    const { cancel } = await asked;

    Assert.areEqual(expected, [during[0], after[0]].join("|"));
    Assert.areEqual("NoPage,Question", [during[1], after[1]].join(","));
    Assert.isFalse(cancel);
  }

  @TestMethod
  @TestData("before the download", "false,true", "NoPage")
  @TestData("after the download", "false,true,false,true", "Question")
  public async countsAFrameBesideAWaitingPdfThatShowsItsPageWhenItsAddressIsDownloadedToo(order: string, expected: string, duringDownload: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    const frame = new FakeWebViewFrame(3, "https://example.com", new FakeWebViewFrame(1, "https://example.com"));
    const request: IWebViewRequest = { id: 5, url: "https://example.com/report", resourceType: "subFrame", frame };
    contents.frames = [1, 2, 3];
    contents.loading = true;
    contents.staysOnPage = true;
    contents.emit("did-start-loading");
    const before = harness.describe().length;
    const asked = open.judgeRequestAsync(viewer);
    await OpenWebViewTests.drainAsync();
    contents.emit("did-start-navigation", { url: request.url, isMainFrame: false, isSameDocument: false, frame, initiator: null });
    await open.judgeRequestAsync(request);
    await open.judgeResponseAsync({ ...request, statusCode: 200 });
    const showPage = (): void => {
      contents.emit("did-frame-navigate", {}, request.url, 200, "OK", false, FakeWebViewContents.PROCESS, 3);
    };

    if (order === "before the download")
      showPage();
    open.noteDownload(request.url);
    await OpenWebViewTests.drainAsync();
    const during = await open.sleepAsync(() => true);
    if (order === "after the download")
      showPage();
    await OpenWebViewTests.drainAsync();
    const states = [...harness.describe().slice(before).matchAll(/"isLoading":(true|false)/gu)].map(t => t[1]).join();
    const shown = await open.sleepAsync(() => true);
    contents.emit("did-frame-finish-load", {}, false, FakeWebViewContents.PROCESS, 3);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(expected, states);
    Assert.areEqual(`${duringDownload},NoPage,Question`, [during, shown, await open.sleepAsync(() => true)].join(","));
    open.isShown = true;
    Assert.isFalse((await asked).cancel);
  }

  @TestMethod
  public async keepsAFrameThatLoadsBesideAWaitingPdfPendingWhileAnotherFrameFinishes(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    const page = new FakeWebViewFrame(1, "https://example.com");
    contents.frames = [1, 2, 3, 4];
    contents.loading = true;
    contents.staysOnPage = true;
    contents.emit("did-start-loading");
    const asked = open.judgeRequestAsync(viewer);
    await OpenWebViewTests.drainAsync();
    for (const number of [3, 4])
      contents.emit("did-start-navigation", { url: "https://example.com/frame", isMainFrame: false, isSameDocument: false, frame: new FakeWebViewFrame(number, "https://example.com", page), initiator: null });

    contents.emit("did-frame-finish-load", {}, false, FakeWebViewContents.PROCESS, 3);
    await OpenWebViewTests.drainAsync();
    const first = await open.sleepAsync(() => true);
    contents.emit("did-frame-finish-load", {}, false, FakeWebViewContents.PROCESS, 4);
    await OpenWebViewTests.drainAsync();
    const second = await open.sleepAsync(() => true);
    open.isShown = true;
    await asked;

    Assert.areEqual("NoPage,Question", [first, second].join(","));
  }

  @TestMethod
  public async leavesTheLoadOfAPageWhereNoPdfWaitsToItsOwnEnd(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents } = harness;
    contents.loading = true;
    contents.emit("did-start-loading");
    await OpenWebViewTests.drainAsync();
    const scripts = contents.isolated.length;
    const before = harness.describe().length;

    contents.emit("did-frame-finish-load", {}, true, 1, 1);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(scripts, contents.isolated.length);
    Assert.areEqual(before, harness.describe().length);
  }

  @TestMethod
  public async letsTheRefusedPageItLetThroughLoadOnceInItsFrameButNeverByARedirectOrBeforeItsNavigation(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const [frame, other] = [new FakeWebViewFrame(7), new FakeWebViewFrame(8)];
    const refuse = (): string => {
      harness.contents.navigateFrame("https://other.example.net/frame", false, frame);
      return frame.pages.at(-1) ?? String.empty;
    };

    const unannounced = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: refuse(), resourceType: "subFrame", frame });
    const first = refuse();
    const shown = harness.contents.navigateFrame(first, false, frame);
    const inOther = await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url: first, resourceType: "subFrame", frame: other });
    harness.open.noteRedirect({ id: 3, url: "https://example.com/f", redirectURL: first });
    const redirected = await OpenWebViewTests.allowsAsync(harness.open, { id: 3, url: first, resourceType: "subFrame", frame });
    const loaded = await OpenWebViewTests.allowsAsync(harness.open, { id: 4, url: first, resourceType: "subFrame", frame });
    const again = await OpenWebViewTests.allowsAsync(harness.open, { id: 5, url: first, resourceType: "subFrame", frame });
    const second = refuse();
    harness.contents.navigateFrame(second, false, frame);
    const elsewhere = await OpenWebViewTests.allowsAsync(harness.open, { id: 6, url: "https://example.com/f", resourceType: "subFrame", frame });
    const afterElsewhere = await OpenWebViewTests.allowsAsync(harness.open, { id: 7, url: second, resourceType: "subFrame", frame });

    Assert.areEqual("false,false,false,false,true,false,true,false",
      [unannounced, shown, inOther, redirected, loaded, again, elsewhere, afterElsewhere].join(","));
  }

  @TestMethod
  public async keepsTheRefusedPagesOfOnlyTheLast64FramesItRefused(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const frames = Array.from({ length: 65 }, (_, i) => new FakeWebViewFrame(i + 1));
    for (const frame of frames)
      harness.contents.navigateFrame("https://other.example.net/frame", false, frame);

    const prevented = frames.slice(0, 2).reverse().map(t => harness.contents.navigateFrame(t.pages[0] ?? String.empty, false, t));

    Assert.areEqual("false,true", prevented.join(","));
  }

  @TestMethod
  public async reportsTheRefusalOfAFrameThatCanNoLongerRunTheRefusedPage(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const frame = new FakeWebViewFrame(7);
    frame.failure = new Error("Render frame was disposed before WebFrameMain could be accessed");

    const prevented = harness.contents.navigateFrame("https://other.example.net/frame", false, frame);
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(prevented);
    Assert.areEqual(1, frame.scripts.length);
    Assert.areEqual("FrameNavigationRefused {\"address\":\"https://other.example.net/frame\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"frameId\":7}", harness.describe());
  }

  @TestMethod
  public async showsTheAddressEscapedInTheRefusedPageWhenItHasNoOrigin(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.appearance = null;
    const frame = new FakeWebViewFrame(7);

    harness.contents.navigateFrame("data:text/html,<script>a()</script>", false, frame);
    const html = OpenWebViewTests.readPage(frame.pages[0] ?? String.empty);

    Assert.isTrue(html.includes("<h1>Browser doesn't open data:text/html,&lt;script&gt;a()&lt;/script&gt;</h1>"));
    Assert.isTrue(html.includes("background:Canvas;color:CanvasText;"));
    Assert.isTrue(harness.describe().includes("\"origin\":\"null\""));
  }

  @TestMethod
  public async reportsItsOwnTopLevelAboutSrcdocAsRefusedWithoutTheEnginesLoadFailure(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    harness.contents.emit("did-start-navigation", { url: "about:srcdoc", isMainFrame: true, isSameDocument: false });
    harness.contents.emit("did-start-navigation", { url: "about:srcdoc#x", isMainFrame: true, isSameDocument: false });
    harness.contents.emit("did-start-navigation", { url: "about:srcdoc?x", isMainFrame: true, isSameDocument: false });
    harness.contents.emit("did-start-navigation", { url: "about:srcdoc#y", isMainFrame: true, isSameDocument: true });
    harness.contents.emit("did-start-navigation", { url: "about:srcdoc", isMainFrame: false, isSameDocument: false });
    harness.contents.emit("did-start-navigation", { url: "about:blank", isMainFrame: true, isSameDocument: false });
    harness.contents.emit("did-start-navigation", { url: "about:srcdocs", isMainFrame: true, isSameDocument: false });
    harness.contents.emit("did-start-navigation", { url: "not an address", isMainFrame: true, isSameDocument: false });
    harness.contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
    harness.contents.emit("did-fail-load", {}, -300, "ERR_INVALID_URL", "about:srcdoc", true);
    harness.contents.emit("did-fail-load", {}, -300, "ERR_INVALID_URL", "about:srcdoc#x", true);

    Assert.areEqual([
      "NavigationRefused {\"address\":\"about:srcdoc\",\"origin\":\"null\",\"isRedirect\":false,\"fromPress\":false}",
      "NavigationRefused {\"address\":\"about:srcdoc#x\",\"origin\":\"null\",\"isRedirect\":false,\"fromPress\":false}",
      "NavigationRefused {\"address\":\"about:srcdoc?x\",\"origin\":\"null\",\"isRedirect\":false,\"fromPress\":false}"
    ].join("|"), harness.describe());
  }

  @TestMethod
  public async zoomsWithinItsLimitsAndReportsEachChange(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const factors = [harness.open.setZoom(9), harness.open.setZoom(5), harness.open.stepZoom(-1), harness.open.setZoom(0.1), harness.open.stepZoom(1)];

    Assert.areEqual("5,5,4,0.25,0.33", factors.join(","));
    Assert.areEqual("zoom 5,zoom 4,zoom 0.25,zoom 0.33", harness.contents.calls.filter(t => t.startsWith("zoom")).join(","));
    Assert.areEqual("Zoom {\"factor\":5}|Zoom {\"factor\":4}|Zoom {\"factor\":0.25}|Zoom {\"factor\":0.33}", harness.describe());
    Assert.areEqual(0.33, harness.open.zoom);
  }

  @TestMethod
  public async zoomsByThePlatformsZoomKeysOnly(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const prevented = [
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("=", "Equal", true)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("-", "Minus", true)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("-", "Minus", true)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("0", "Digit0", true)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("=", "Equal", false))
    ];

    Assert.areEqual("true,true,true,true,false", prevented.join(","));
    Assert.areEqual("Zoom {\"factor\":1.1}|Zoom {\"factor\":1}|Zoom {\"factor\":0.9}|Zoom {\"factor\":1}", harness.describe());
  }

  @TestMethod
  @TestData(5, "key")
  @TestData(0.25, "key")
  @TestData(5, "wheel")
  @TestData(0.25, "wheel")
  public async reportsAPersonsStepAtALimitAgainButNoneOfAModuleOrOnACrashedPage(limit: number, input: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();
    const { contents, open } = harness;
    open.setZoom(limit);
    harness.events.length = 0;

    open.setZoom(limit);
    open.stepZoom(limit > 1 ? 1 : -1);
    const byModule = harness.describe();
    OpenWebViewTests.zoomByPerson(harness, input, limit > 1);
    OpenWebViewTests.zoomByPerson(harness, input, limit > 1);
    const byPerson = harness.describe();
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    harness.events.length = 0;
    OpenWebViewTests.zoomByPerson(harness, input, limit > 1);

    Assert.areEqual(String.empty, byModule);
    Assert.areEqual(`Zoom {"factor":${limit}}|Zoom {"factor":${limit}}`, byPerson);
    Assert.areEqual(String.empty, harness.describe());
    Assert.areEqual(`zoom ${limit}`, contents.calls.filter(t => t.startsWith("zoom")).join(","));
  }

  @TestMethod
  @TestData(5, { type: "mouseMoved", x: 1, y: 2, modifiers: 2 })
  @TestData(0.25, { type: "mouseMoved", x: 1, y: 2 })
  @TestData(5, { type: "mouseWheel", x: 1, y: 2, deltaX: 0, deltaY: 40 })
  @TestData(0.25, { type: "mouseWheel", x: 1, y: 2, deltaX: 0, deltaY: 40, modifiers: 8 })
  public async reportsAPersonsWheelAtALimitRightAfterAnAgentsOtherInput(limit: number, params: JsonObject): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();
    harness.open.setZoom(limit);
    const answer = await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, params, 1000);
    harness.events.length = 0;

    OpenWebViewTests.zoomByPerson(harness, "wheel", limit > 1);

    Assert.areEqual("1 {} none", OpenWebViewTests.describe(answer));
    Assert.areEqual(`Zoom {"factor":${limit}}`, harness.describe());
  }

  @TestMethod
  @TestData(5, true)
  @TestData(0.25, false)
  @TestData(1, true)
  public async zoomsAndReportsNothingByAnAgentsZoomKey(factor: number, isIn: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY).startAsync();
    const { contents, open } = harness;
    const [key, code] = isIn ? ["=", "Equal"] : ["-", "Minus"];
    const prevented: boolean[] = [];
    contents.onInput = event => void prevented.push(contents.prevent("before-input-event", OpenWebViewTests.input(key, code, true, event.type)));
    open.setZoom(factor);
    harness.events.length = 0;

    const answers = [
      await open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, modifiers: 2 }, 1000),
      await open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers: 2 }, 1000)
    ];

    Assert.areEqual("1 {} none|2 {} none", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual("false,false", prevented.join(","));
    Assert.areEqual(` ${factor}`, `${harness.describe()} ${open.zoom}`);
  }

  @TestMethod
  @TestData("darwin", "mouseMove", "", "Zoom {\"factor\":1.1}|Zoom {\"factor\":1}")
  @TestData("darwin", "mouseMove", "the greatest zoom", "Zoom {\"factor\":5}|Zoom {\"factor\":4}")
  @TestData("darwin", "mouseMove", "the smallest zoom", "Zoom {\"factor\":0.25}|Zoom {\"factor\":0.33}")
  @TestData("darwin", "mouseWheel", "", "Zoom {\"factor\":1.1}|Zoom {\"factor\":1}")
  @TestData("darwin", "mouseMove", "an agent's input", "")
  @TestData("darwin", "mouseMove", "an agent's input that a busy page still holds", "")
  @TestData("darwin", "mouseMove", "a crash", "")
  @TestData("darwin", "", "", "")
  @TestData("linux", "mouseMove", "", "")
  @TestData("win32", "mouseWheel", "", "")
  public async zoomsByTheWheelWithCmdOnlyOnAMacAndOnlyWhereTheMouseIs(platform: string, input: string, other: string, expected: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, platform).startAsync();
    const { contents } = harness;
    await OpenWebViewTests.showFramesAsync(harness);
    if (other === "the greatest zoom" || other === "the smallest zoom")
      harness.open.setZoom(other === "the greatest zoom" ? 5 : 0.25);
    if (other === "an agent's input")
      await harness.open.sendAsync(1, "Input.dispatchMouseEvent", { type: "mouseWheel", x: 1, y: 2 }, 1000);
    if (input === "mouseWheel")
      contents.emit("input-event", {}, { type: input });
    else if (input.length > 0)
      contents.prevent("before-mouse-event", { type: input, x: 1, y: 2 });
    contents.prevent("before-input-event", { ...OpenWebViewTests.input("Meta", "MetaLeft", false), meta: true });
    await OpenWebViewTests.drainAsync();
    if (other === "an agent's input that a busy page still holds") {
      contents.debugger.replies.set("Input.dispatchMouseEvent", () => new Promise(() => undefined));
      void harness.open.sendAsync(1, "Input.dispatchMouseEvent", { type: "mouseWheel", x: 1, y: 2 }, 1000).catch(() => undefined);
      harness.time += 2000;
    }
    if (other === "a crash")
      contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    harness.events.length = 0;
    const isHeard = contents.debugger.sent.some(t => String(Reflect.get(t.params, "expression")).endsWith("noldovaHoldWheel(true);"));
    const turns = other === "the smallest zoom" ? [[40, -1], [-40, 1]] : [[-40, 1], [40, -1], [7, -0.2]];
    for (const [down = 0, notches = 0] of isHeard ? turns : [])
      contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteWheel", executionContextId: 1, payload: JSON.stringify({ down, notches: notches / harness.open.zoom, ratio: harness.open.zoom, time: 1000, heard: 1000, isNew: Math.abs(notches) === 1 }) });

    Assert.areEqual(expected, harness.describe());
    Assert.areEqual(platform === "darwin" && input.length > 0, isHeard);
  }

  @TestMethod
  @TestData("darwin", "", "2 1|2,1")
  @TestData("darwin", "an agent's input", "1 1|1")
  @TestData("darwin", "a module without it", "1 1|")
  @TestData("linux", "", "1 1|")
  public async magnifiesThePageWithTwoFingersOnAMacAndGoesBackWithTheKeyThatResetsTheZoom(platform: string, other: string, expected: string): Promise<void> {
    const declaration = other === "a module without it" ? WebViewDeclaration.fromJson({ magnify: false }) : OpenWebViewTests.HISTORY;
    const harness = await new OpenWebViewHarness(declaration, platform).startAsync();
    const { contents, open } = harness;
    if (other === "an agent's input")
      await open.sendAsync(1, "Input.dispatchMouseEvent", { type: "mouseWheel", x: 1, y: 2 }, 1000);
    const press = (): void => open.deliverPress(OpenWebViewTests.press("mouseDown"));

    contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ turn: -100 * Math.LN2, scale: 1, x: 60, y: 40, isNew: true, isInner: false }) });
    press();
    contents.prevent("before-input-event", { ...OpenWebViewTests.input("0", "Digit0", platform !== "darwin"), meta: platform === "darwin" });
    press();

    const scales = contents.debugger.sent.filter(t => t.method === "Emulation.setPageScaleFactor").map(t => String(Reflect.get(t.params, "pageScaleFactor")));
    Assert.areEqual(expected, `${contents.mouseScales.join(" ")}|${scales.join(",")}`);
  }

  @TestMethod
  @TestData(1, true, "2,1", 1)
  @TestData(1.25, true, "2,1", 1.25)
  @TestData(1.5, true, "2", 1.5)
  @TestData(1, false, "", 1)
  public async takesAMagnifiedPageBackToItsNormalSizeWhenItsModuleSetsTheZoomToNormal(factor: number, isMagnified: boolean, scales: string, zoom: number): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, "darwin").startAsync();
    const { contents, open } = harness;
    open.useZooms(new WebViewZooms(1.25));
    open.setZoom(2);
    if (isMagnified)
      contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ turn: -50 * Math.LN2, scale: 1, x: 60, y: 40, isNew: true, isInner: false }) });

    open.setZoom(factor);

    const sent = contents.debugger.sent.filter(t => t.method === "Emulation.setPageScaleFactor").map(t => String(Reflect.get(t.params, "pageScaleFactor")));
    Assert.areEqual(`${scales}|${zoom}`, `${sent.join(",")}|${open.zoom}`);
  }

  @TestMethod
  public async keepsAPageMagnifiedWhenItsZoomStepsToNormal(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, "darwin").startAsync();
    const { contents, open } = harness;
    open.setZoom(1.1);
    contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ turn: -100 * Math.LN2 / 1.1, scale: 1, x: 60, y: 40, isNew: true, isInner: false }) });

    const zoom = open.stepZoom(-1);

    Assert.areEqual("1|1", `${zoom}|${contents.debugger.sent.filter(t => t.method === "Emulation.setPageScaleFactor").length}`);
  }

  @TestMethod
  public async magnifiesAroundThePlaceOfAPinchInAFrameWhereThePageShowsIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, "darwin").startAsync();
    await OpenWebViewTests.showFramesAsync(harness);
    const page = harness.contents.debugger;
    page.replies.set("Runtime.callFunctionOn", () => Promise.resolve({ result: { value: { x: 160, y: 240 } } }));
    page.sent.splice(0);

    page.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ turn: -100 * Math.LN2, x: 60, y: 40, isNew: true, isInner: true }) }, "other");
    await OpenWebViewTests.drainAsync();

    const read = (method: string, field: string): string => page.sent.filter(t => t.method === method).map(t => String(Reflect.get(t.params, field))).join("|");
    Assert.areEqual("child", read("DOM.getFrameOwner", "frameId"));
    Assert.areEqual("function() { return globalThis.noldovaFindPlace(this, 60, 40); }", read("Runtime.callFunctionOn", "functionDeclaration"));
    Assert.areEqual("noldovaHoldView(160, 240)|noldovaPlaceView(2)", read("Runtime.evaluate", "expression"));
    Assert.areEqual("2", read("Emulation.setPageScaleFactor", "pageScaleFactor"));
  }

  @TestMethod
  @TestData(1, 0)
  @TestData(1.25, 0)
  @TestData(1.5, 1)
  public async forgetsAPinchInAFrameWhosePlaceIsStillLookedForWhenItsModuleSetsTheZoomToNormal(factor: number, count: number): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HISTORY, "darwin").startAsync();
    await OpenWebViewTests.showFramesAsync(harness);
    harness.open.useZooms(new WebViewZooms(1.25));
    harness.open.setZoom(factor);
    const page = harness.contents.debugger;
    const place = Promise.withResolvers<object>();
    page.replies.set("Runtime.callFunctionOn", () => place.promise);
    page.sent.splice(0);
    page.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ turn: -100 * Math.LN2, x: 60, y: 40, isNew: true, isInner: true }) }, "other");
    await OpenWebViewTests.drainAsync();
    const isLookedFor = page.sent.some(t => t.method === "Runtime.callFunctionOn");

    harness.open.setZoom(factor);
    place.resolve({ result: { value: { x: 160, y: 240 } } });
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(`true|${count}`, `${isLookedFor}|${page.sent.filter(t => t.method === "Emulation.setPageScaleFactor").length}`);
  }

  @TestMethod
  public async opensAPageOfAnotherHostAtItsHostsZoomAndResetsToTheUsual(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const zooms: number[] = [];
    const show = (url: string): void => {
      harness.contents.show(url);
      zooms.push(harness.open.zoom);
    };

    zooms.push(harness.open.useZooms(new WebViewZooms(1.1, new Map([["example.com", 1.5]]))));
    show("https://example.com/");
    harness.open.setZoom(2);
    show("https://example.com/again");
    show("https://docs.example.com/");
    show("https://example.com/");
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("0", "Digit0", true));
    harness.open.useZooms(new WebViewZooms(0.9));
    show("https://example.org/");
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("0", "Digit0", true));

    Assert.areEqual("1,1.5,2,1.1,1.5,1.1", zooms.join(","));
    Assert.areEqual([
      "Zoom {\"factor\":1.5,\"bySite\":true}", "Zoom {\"factor\":2}", "Zoom {\"factor\":1.1,\"bySite\":true}", "Zoom {\"factor\":1.5,\"bySite\":true}", "Zoom {\"factor\":1.1}", "Zoom {\"factor\":0.9}"
    ].join("|"), harness.describe().split("|").filter(t => t.startsWith("Zoom")).join("|"));
    Assert.areEqual("zoom 1.5,zoom 2,zoom 1.1,zoom 1.5,zoom 1.1,zoom 0.9", harness.contents.calls.filter(t => t.startsWith("zoom")).join(","));
  }

  @TestMethod
  public async turnsADeclaredKeyIntoAKeyEventAndAShortcutIntoAPress(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");

    const prevented = [
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("r", "KeyR", true)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("r", "KeyR", true, "keyDown", true)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("r", "KeyR", true, "keyUp")),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("x", "KeyX", true))
    ];

    Assert.areEqual("true,true,false,true,false", prevented.join(","));
    Assert.areEqual("Key {\"name\":\"reload\"}", harness.describe());
    Assert.areEqual("k", harness.presses.join(","));
  }

  @TestMethod
  @TestData(true, "keyDown a,char a,keyUp a")
  @TestData(false, "keyDown k,keyDown a,char a,keyUp a")
  public async sendsTheKeysHeldForAShortcutsAnswerAndAShortcutTheWindowDidntRunToTheGuestAMoveBoundInTheWait(hasRun: boolean, sent: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    const held = [
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false, "keyUp"))
    ];
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    await harness.open.keepAsync();
    await harness.open.bindAsync(fresh, true);
    OpenWebViewTests.destroy(harness);

    harness.answers.forEach(t => t(hasRun));
    await Condition.waitAsync(() => fresh.inputs.length > 0);
    if (!hasRun)
      await OpenWebViewTests.reportDeclinedAsync(fresh);

    Assert.areEqual("true,true", held.join(","));
    Assert.areEqual(String.empty, harness.contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
    Assert.areEqual(sent, fresh.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async holdsTheKeysHeldForAShortcutsAnswerThatComesWhileTheViewHasNoGuestUntilTheNextBindGivesItOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    OpenWebViewTests.destroy(harness);

    harness.answers.forEach(t => t(false));
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    await harness.open.bindAsync(fresh, true);
    await Condition.waitAsync(() => fresh.inputs.length > 0);
    await OpenWebViewTests.reportDeclinedAsync(fresh);

    Assert.areEqual(String.empty, harness.contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
    Assert.areEqual("keyDown k,keyDown a,char a", fresh.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async dropsTheKeysHeldForAShortcutsAnswerWhenTheViewClosesBeforeANewGuestComes(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    OpenWebViewTests.destroy(harness);

    harness.answers.forEach(t => t(false));
    harness.open.close();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const isBound = await harness.open.bindAsync(fresh, true);

    Assert.isFalse(isBound);
    Assert.areEqual(String.empty, fresh.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async sendsTheKeysHeldForAShortcutsAnswerThatLandsMidBindOnlyOnceTheLastBoundGuestsPageIsReady(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    const first = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const second = new FakeWebView(9, 3, OpenWebViewHarness.PARTITION).contents;
    const firstEnabled = Promise.withResolvers<unknown>();
    const secondEnabled = Promise.withResolvers<unknown>();
    first.debugger.replies.set("Page.enable", () => firstEnabled.promise);
    second.debugger.replies.set("Page.enable", () => secondEnabled.promise);

    const firstBinding = harness.open.bindAsync(first, true);
    harness.answers.forEach(t => t(false));
    const whileFirstBinds = first.inputs.length;
    const secondBinding = harness.open.bindAsync(second, true);
    firstEnabled.resolve({});
    await firstBinding;
    const whileSecondBinds = first.inputs.length + second.inputs.length;
    secondEnabled.resolve({});
    await secondBinding;
    await Condition.waitAsync(() => second.inputs.length > 0);
    await OpenWebViewTests.reportDeclinedAsync(second);

    Assert.areEqual(0, whileFirstBinds);
    Assert.areEqual(0, whileSecondBinds);
    Assert.areEqual(String.empty, first.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
    Assert.areEqual("keyDown k,keyDown a,char a", second.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async holdsKeysTypedIntoANewGuestBehindTheKeysStillWaitingForItsPageSoTheyArriveInOrder(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const enabled = Promise.withResolvers<unknown>();
    fresh.debugger.replies.set("Page.enable", () => enabled.promise);

    const binding = harness.open.bindAsync(fresh, true);
    harness.answers.forEach(t => t(false));
    const isHeld = fresh.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false));
    const whileBinding = fresh.inputs.length;
    enabled.resolve({});
    await binding;
    await Condition.waitAsync(() => fresh.inputs.length > 0);
    await OpenWebViewTests.reportDeclinedAsync(fresh);
    const isPassed = fresh.prevent("before-input-event", OpenWebViewTests.input("c", "KeyC", false));

    Assert.isTrue(isHeld);
    Assert.areEqual(0, whileBinding);
    Assert.areEqual("keyDown k,keyDown a,char a,keyDown b,char b", fresh.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
    Assert.isFalse(isPassed);
  }

  @TestMethod
  @TestData("tells of it", "k|k|k,a,b", "true,false")
  @TestData("tells of it at once", "k,a|k,a,b|k,a,b", "false,false")
  @TestData("never tells of it", "k|k|k,a,b", "true,false")
  public async passesOnTheKeysAfterADeclinedShortcutInOrderOnceTheEngineTellsOfItOrASecondLater(how: string, expected: string, expectedHolds: string): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    const { contents } = harness;
    const type = (key: string, code: string): boolean => {
      const isHeld = contents.prevent("before-input-event", OpenWebViewTests.input(key, code, false));
      if (!isHeld)
        contents.inputs.push({ type: "keyDown", keyCode: key, modifiers: [] });
      return isHeld;
    };
    if (how === "tells of it at once")
      contents.onInput = () => {
        contents.onInput = () => undefined;
        OpenWebViewTests.reportCopy(contents, "k", "KeyK");
      };

    harness.answers.forEach(t => t(false));
    await OpenWebViewTests.drainAsync();
    const states = [OpenWebViewTests.readKeysDown(contents)];
    const holds = [type("b", "KeyB")];
    if (how === "tells of it")
      OpenWebViewTests.reportCopy(contents, "k", "KeyK");
    states.push(OpenWebViewTests.readKeysDown(contents));
    if (how === "never tells of it")
      harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    states.push(OpenWebViewTests.readKeysDown(contents));
    holds.push(type("c", "KeyC"));

    Assert.areEqual(expected, states.join("|"));
    Assert.areEqual(expectedHolds, holds.join(","));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async holdsAKeyThatComesWhileTheEngineStillTellsOfADeclinedShortcut(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    const { contents } = harness;
    let isHeld: boolean | null = null;
    contents.on("before-input-event", () => {
      if (!Object.isNull(isHeld))
        return;
      isHeld = false;
      isHeld = contents.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false));
    });
    contents.onInput = () => {
      contents.onInput = () => undefined;
      OpenWebViewTests.reportCopy(contents, "k", "KeyK");
    };

    harness.answers.forEach(t => t(false));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(true, isHeld);
    Assert.areEqual("k,a,b", OpenWebViewTests.readKeysDown(contents));
    Assert.isFalse(contents.prevent("before-input-event", OpenWebViewTests.input("c", "KeyC", false)));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async sendsTheKeysAfterADeclinedShortcutOnceWhenTheEngineTellsOfItAsTheWaitEnds(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    harness.answers.forEach(t => t(false));

    OpenWebViewTests.reportCopy(harness.contents, "k", "KeyK");
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("k,a", OpenWebViewTests.readKeysDown(harness.contents));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async passesADeclinedShortcutTheEngineTellsOfAfterTheWaitToThePageWithoutAskingTheWindowAgain(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    harness.answers.forEach(t => t(false));
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();

    const isHeld = OpenWebViewTests.reportCopy(harness.contents, "k", "KeyK");

    Assert.isFalse(isHeld);
    Assert.areEqual("k", harness.presses.join(","));
    Assert.areEqual("k,a", OpenWebViewTests.readKeysDown(harness.contents));
  }

  @TestMethod
  public async givesTheNextGuestTheKeysAfterADeclinedShortcutWhoseGuestWentBeforeItToldOfIt(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    harness.answers.forEach(t => t(false));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false));
    OpenWebViewTests.destroy(harness);
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    await harness.open.bindAsync(fresh, true);
    await Condition.waitAsync(() => fresh.inputs.length > 0);

    Assert.areEqual("k", OpenWebViewTests.readKeysDown(harness.contents));
    Assert.areEqual("a,b", OpenWebViewTests.readKeysDown(fresh));
    Assert.isFalse(fresh.prevent("before-input-event", OpenWebViewTests.input("c", "KeyC", false)));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async sendsNoKeyAfterADeclinedShortcutOnceTheViewClosed(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    harness.answers.forEach(t => t(false));

    const waiting = harness.waits.count(1000);
    harness.open.close();
    const afterClose = harness.waits.count(1000);
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1 0", `${waiting} ${afterClose}`);
    Assert.areEqual("k", OpenWebViewTests.readKeysDown(harness.contents));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async answersARelayedKeyHeldBehindADeclinedShortcutOnlyOnceItWentOut(isWatched: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync(isWatched);
    const answered: string[] = [];
    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 5000)
      .then(t => answered.push(OpenWebViewTests.describe(t)));
    await Condition.waitAsync(() => harness.contents.inputs.length > 0);
    harness.contents.inputs.splice(0);

    harness.answers.forEach(t => t(false));
    await OpenWebViewTests.drainAsync();
    const before = `${answered.length} ${OpenWebViewTests.readKeysDown(harness.contents)}`;
    await OpenWebViewTests.reportDeclinedAsync(harness.contents);
    await answering;

    Assert.areEqual("0 k", before);
    Assert.areEqual("1 {} none k,a", `${answered.join(",")} ${OpenWebViewTests.readKeysDown(harness.contents)}`);
  }

  @TestMethod
  @TestData(true, false)
  @TestData(true, true)
  @TestData(false, false)
  @TestData(false, true)
  public async failsARelayedKeyWhoseViewClosesBeforeItWentOut(isWatched: boolean, isDeclined: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync(isWatched);
    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 5000);
    await Condition.waitAsync(() => harness.contents.inputs.length > 0);
    harness.contents.inputs.splice(0);
    if (isDeclined)
      harness.answers.forEach(t => t(false));
    await OpenWebViewTests.drainAsync();

    harness.open.close();

    Assert.areEqual("1 null ViewClosed", OpenWebViewTests.describe(await answering));
    Assert.areEqual(isDeclined ? "k" : String.empty, OpenWebViewTests.readKeysDown(harness.contents));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async givesTheNextGuestNoRelayedKeyWhoseCallFailedWithTheGuestBefore(isWatched: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdRelayedKeyAsync(isWatched);
    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA" }, 5000);
    await Condition.waitAsync(() => harness.contents.inputs.length > 0);
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false));
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    await harness.open.bindAsync(fresh, true);
    harness.answers.forEach(t => t(true));
    await Condition.waitAsync(() => fresh.inputs.length > 0);

    Assert.areEqual("1 null Unavailable", OpenWebViewTests.describe(await answering));
    Assert.areEqual("b", OpenWebViewTests.readKeysDown(fresh));
  }

  @TestMethod
  public async holdsARepeatOfADeclinedShortcutThatComesBeforeTheEngineTellsOfItsCopy(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    const { contents } = harness;
    const repeat = (): boolean => contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true, "keyDown", true));
    harness.answers.forEach(t => t(false));

    const isHeld = repeat();
    await OpenWebViewTests.drainAsync();
    const before = OpenWebViewTests.readKeysDown(contents);
    await OpenWebViewTests.reportDeclinedAsync(contents);
    const after = OpenWebViewTests.readKeysDown(contents);
    const isCopyHeld = repeat();

    Assert.areEqual("true k k,a,k false", `${isHeld} ${before} ${after} ${isCopyHeld}`);
    Assert.areEqual("k", harness.presses.join(","));
  }

  @TestMethod
  @TestData("before the answer", true)
  @TestData("before the answer", false)
  @TestData("while the copy is awaited", true)
  @TestData("while the copy is awaited", false)
  @TestData("after the wait", true)
  @TestData("after the wait", false)
  @TestData("never", true)
  @TestData("never", false)
  public async asksTheWindowOfASecondPressOfADeclinedShortcutWheneverItWasReleased(released: string, isCopyToldOf: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    const { contents } = harness;
    const press = (type: string): boolean => contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true, type));
    const holds: boolean[] = [];
    if (released === "before the answer")
      holds.push(press("keyUp"), press("keyDown"));
    harness.answers.splice(0).forEach(t => t(false));
    if (released === "while the copy is awaited")
      holds.push(press("keyUp"), press("keyDown"));
    if (released === "never")
      holds.push(press("keyDown"));
    const beforeTheCopy = OpenWebViewTests.readKeysDown(contents);

    if (isCopyToldOf)
      OpenWebViewTests.reportCopy(contents, "k", "KeyK");
    else
      harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    if (released === "after the wait")
      press("keyUp");
    const isAsked = press("keyDown");
    const presses = harness.presses.join(",");
    harness.answers.forEach(t => t(false));
    const isSecondCopyPassed = !OpenWebViewTests.reportCopy(contents, "k", "KeyK");
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(holds.every(t => t));
    Assert.areEqual("k", beforeTheCopy);
    Assert.areEqual(released === "after the wait" ? "k,a,k" : "k,a,k,k", OpenWebViewTests.readKeysDown(contents));
    Assert.areEqual("true k,k true", `${isAsked} ${presses} ${isSecondCopyPassed}`);
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  @TestData(1, false)
  @TestData(2, false)
  @TestData(2, true)
  @TestData(3, false)
  @TestData(3, true)
  @TestData(4, false)
  @TestData(4, true)
  public async neverTakesAnEarlierCopyOfADeclinedShortcutForTheOneItWaitsForHoweverTheEarlierOnesWereToldOf(earlier: number, isLastToldFirst: boolean): Promise<void> {
    const fates = ["in time", "late", "never"];
    const cases = Array.from({ length: fates.length ** earlier }, (_, n) => Array.from({ length: earlier }, (_, i) => fates[Math.floor(n / fates.length ** i) % fates.length]));
    for (const fate of cases) {
      const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
      const { contents } = harness;
      const type = (key: string, code: string, isControl: boolean): boolean => contents.prevent("before-input-event", OpenWebViewTests.input(key, code, isControl));
      const report = (modifiers: readonly string[]): boolean => contents.prevent("before-input-event", { ...OpenWebViewTests.input("k", "KeyK", true), modifiers });
      const readCopies = (): readonly (readonly string[])[] => contents.inputs.filter(t => t.type === "keyDown" && t.keyCode === "k").map(t => t.modifiers);
      const hasB = (): boolean => OpenWebViewTests.readKeysDown(contents).endsWith(",b");
      const holds: boolean[] = [];
      for (const each of fate) {
        harness.answers.splice(0).forEach(t => t(false));
        if (each === "in time")
          holds.push(report(readCopies().at(-1) ?? []));
        harness.waits.elapse(1000);
        await OpenWebViewTests.drainAsync();
        type("k", "KeyK", true);
      }
      type("b", "KeyB", false);
      harness.answers.splice(0).forEach(t => t(false));
      const copies = readCopies();
      const late = copies.filter((_, index) => fate[index] === "late");

      holds.push(...(isLastToldFirst ? late.toReversed() : late).map(report));
      await OpenWebViewTests.drainAsync();
      const afterTheLateOnes = hasB();
      holds.push(report(copies.at(-1) ?? []));
      await OpenWebViewTests.drainAsync();
      const afterItsOwn = hasB();
      harness.waits.elapse(1000);
      await OpenWebViewTests.drainAsync();

      const name = fate.join(", ");
      Assert.areEqual(earlier + 1, copies.length, name);
      Assert.isFalse(holds.some(t => t), name);
      Assert.areEqual(`false ${fate.filter(t => t !== "in time").length < 3} true`, `${afterTheLateOnes} ${afterItsOwn} ${hasB()}`, name);
      Assert.areEqual(earlier + 1, harness.presses.length, name);
      Assert.areEqual(0, harness.waits.count(1000), name);
    }
  }

  @TestMethod
  public async asksTheWindowOfAFreshPressOfAShortcutInTheNextGuestThoughTheOneBeforeNeverToldOfItsCopy(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    harness.answers.forEach(t => t(false));
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    await harness.open.bindAsync(fresh, true);
    await Condition.waitAsync(() => fresh.inputs.length > 0);

    const isHeld = fresh.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));

    Assert.isTrue(isHeld);
    Assert.areEqual("k,k", harness.presses.join(","));
    Assert.areEqual("a", OpenWebViewTests.readKeysDown(fresh));
  }

  @TestMethod
  public async keepsTheOrderOfTwoDeclinedShortcutsAndTheKeysAfterThem(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    const { contents } = harness;
    harness.shortcuts.push("j");
    const type = (key: string, code: string, isControl: boolean): boolean => contents.prevent("before-input-event", OpenWebViewTests.input(key, code, isControl));
    const holds = [type("j", "KeyJ", true), type("b", "KeyB", false)];
    harness.answers.splice(0).forEach(t => t(false));
    await OpenWebViewTests.reportDeclinedAsync(contents);
    const first = OpenWebViewTests.readKeysDown(contents);
    contents.inputs.splice(0);

    holds.push(type("a", "KeyA", false), type("j", "KeyJ", true), type("b", "KeyB", false));
    harness.answers.splice(0).forEach(t => t(false));
    await OpenWebViewTests.drainAsync();
    const second = OpenWebViewTests.readKeysDown(contents);
    holds.push(OpenWebViewTests.reportCopy(contents, "j", "KeyJ"));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("true,true,false,true,true,false", holds.join(","));
    Assert.areEqual("k,a,j,b|j|j,b", [first, second, OpenWebViewTests.readKeysDown(contents)].join("|"));
    Assert.areEqual("k,j", harness.presses.join(","));
  }

  @TestMethod
  @TestData("Dead", false, false, "k,a")
  @TestData("Dead", true, false, String.empty)
  @TestData("Process", false, false, "k,a")
  @TestData("Process", true, false, String.empty)
  @TestData("e", false, true, "k,a")
  @TestData("e", true, true, String.empty)
  public async leavesAKeyThatComposesTextToThePageWhileOtherKeysWaitForAShortcut(key: string, isAnswerAwaited: boolean, isComposing: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();
    const { contents } = harness;
    const type = (name: string, code: string, event: string = "keyDown", composes: boolean = false): boolean =>
      contents.prevent("before-input-event", { ...OpenWebViewTests.input(name, code, false, event), isComposing: composes });
    if (!isAnswerAwaited)
      harness.answers.forEach(t => t(false));

    const isHeld = type(key, "KeyE", "keyDown", isComposing);
    const whenComposing = OpenWebViewTests.readKeysDown(contents);
    const later = [type(key, "KeyE", "keyUp", isComposing), type("Shift", "ShiftLeft"), type("e", "KeyE"), type("o", "KeyO")];
    if (isAnswerAwaited)
      harness.answers.forEach(t => t(false));
    await OpenWebViewTests.reportDeclinedAsync(contents);

    Assert.isFalse(isHeld);
    Assert.areEqual(expected, whenComposing);
    Assert.areEqual(isAnswerAwaited ? `false,true,${key !== "Dead"},true` : "false,false,false,false", later.join(","));
    Assert.areEqual(!isAnswerAwaited ? "k,a" : key === "Dead" ? "k,a,Shift,o" : "k,a,Shift,e,o", OpenWebViewTests.readKeysDown(contents));
    Assert.areEqual("k", harness.presses.join(","));
  }

  @TestMethod
  public async stillHoldsAShortcutPressedWhileAnInputMethodComposes(): Promise<void> {
    const harness = await OpenWebViewTests.holdKeyBehindShortcutAsync();

    const isHeld = harness.contents.prevent("before-input-event", { ...OpenWebViewTests.input("k", "KeyK", true), isComposing: true });

    Assert.isTrue(isHeld);
    Assert.areEqual("k", harness.presses.join(","));
  }

  @TestMethod
  public async sendsNothingHeldForAShortcutsAnswerWhenTheViewClosesMidBindAndTheNewPageThenBecomesReady(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const enabled = Promise.withResolvers<unknown>();
    fresh.debugger.replies.set("Page.enable", () => enabled.promise);

    const binding = harness.open.bindAsync(fresh, true);
    harness.answers.forEach(t => t(false));
    harness.open.close();
    enabled.resolve({});
    const isBound = await binding;

    Assert.isFalse(isBound);
    Assert.areEqual(String.empty, harness.contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
    Assert.areEqual(String.empty, fresh.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async sendsTheHeldKeysOnceTheRestoredPagesDocumentIsReadyThoughItsHistoryRestoreNeverSettles(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.contents.show("https://example.com/a");
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    const fresh = OpenWebViewTests.rendererless();
    fresh.restoreAnswer = () => new Promise(() => undefined);

    await harness.open.bindAsync(fresh, true);
    harness.answers.forEach(t => t(false));
    await OpenWebViewTests.drainAsync();
    const beforeDocument = fresh.inputs.length;
    harness.contents.emit("dom-ready");
    fresh.emit("dom-ready");
    await Condition.waitAsync(() => fresh.inputs.length > 0);
    await OpenWebViewTests.reportDeclinedAsync(fresh);
    fresh.emit("dom-ready");
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(fresh.calls.some(t => t.startsWith("restore ")));
    Assert.areEqual(0, beforeDocument);
    Assert.areEqual("keyDown k,keyDown a,char a", fresh.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async asksForTheLinkThePersonOpensInTheDeveloperToolsAsForAPagesOwnAndRefusesAnyOtherKindOfAddress(): Promise<void> {
    const refusing = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const asking = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();

    refusing.open.askNewWindow("https://example.com/new");
    asking.open.askNewWindow("https://example.com/new");
    asking.open.askNewWindow("file:///home/ada/notes.html");
    asking.open.askNewWindow("not an address");
    asking.open.askNewWindow(`https://example.com/${"a".repeat(40000)}`);

    Assert.areEqual("RequestRefused {\"request\":\"newWindow\",\"origin\":\"null\"}", refusing.describe());
    Assert.areEqual([
      "NewWindowRequested {\"address\":\"https://example.com/new\",\"hadRecentInput\":true,\"origin\":null,\"fromPress\":true,\"fromLink\":true}",
      "RequestRefused {\"request\":\"newWindow\",\"origin\":\"null\"}"
    ].join("|"), asking.describe());
  }

  @TestMethod
  public async asksForANewWindowOnlyWhenItsDeclaredAndTellsWhetherAPersonJustActed(): Promise<void> {
    const refusing = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const asking = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();

    const refused = refusing.contents.openWindow("https://example.com/new", "https://example.com/page");
    const first = asking.contents.openWindow("https://example.com/new", "https://example.com/page");
    asking.contents.inputInPage("mouseDown");
    asking.time = 4000;
    asking.contents.openWindow("https://example.com/other", String.empty, "background-tab");
    asking.contents.openWindow("https://example.com/third", String.empty, null);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("false,false", [refused?.isAllowed, first?.isAllowed].join(","));
    Assert.areEqual("RequestRefused {\"request\":\"newWindow\",\"origin\":\"null\"}", refusing.describe());
    Assert.areEqual([
      "NewWindowRequested {\"address\":\"https://example.com/new\",\"hadRecentInput\":false,\"origin\":\"https://example.com\",\"disposition\":\"foreground-tab\",\"fromPress\":false,\"fromLink\":false}",
      "NewWindowRequested {\"address\":\"https://example.com/other\",\"hadRecentInput\":true,\"origin\":null,\"disposition\":\"background-tab\",\"fromPress\":true,\"fromLink\":false}",
      "NewWindowRequested {\"address\":\"https://example.com/third\",\"hadRecentInput\":true,\"origin\":null,\"fromPress\":false,\"fromLink\":false}"
    ].join("|"), asking.describe());
  }

  @TestMethod
  public async givesThePersonsLatestPressInItsViewOneNewWindowForFiveSecondsAndNoneToAnotherView(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const other = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();

    harness.contents.inputInPage("mouseDown");
    harness.contents.inputInPage("rawKeyDown", "a");
    harness.time = 100;
    const first = await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/a");
    const twoPresses = [first, await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/b")];
    harness.contents.emit("input-event", {}, { type: "touchStart" });
    const inOtherView = await OpenWebViewTests.isFromPressAsync(other, "https://example.com/c");
    harness.time = 5101;
    const late = await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/d");
    harness.contents.inputInPage("mouseDown");
    harness.time = 10101;
    const atTheEdge = await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/e");

    Assert.areEqual("true,false|false|false|true", [twoPresses.join(","), inOtherView, late, atTheEdge].join("|"));
  }

  @TestMethod
  public async reportsAMenuThePersonAsksForAndNoneForAPressOrKeyTheModuleRelays(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const ask = (x: number): void =>
      harness.contents.emit("context-menu", {}, WebViewMenuParamsFixture.create({ x, mediaType: "video" }, {}, { isPaused: true }));
    const reply = (type: string, isMouse: boolean, x: number): (() => Promise<object>) => () => {
      if (isMouse)
        harness.contents.emit("before-mouse-event", {}, { type, button: "right", x: 4, y: 5 });
      else
        harness.contents.keyInFrame(type, "ContextMenu");
      ask(x);
      return Promise.resolve({});
    };
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, reply("mouseDown", true, 2));
    harness.contents.debugger.replies.set("Input.dispatchKeyEvent", reply("keyDown", false, 4));

    harness.contents.emit("before-mouse-event", {}, { type: "mouseDown", button: "right", x: 6, y: 8 });
    ask(1);
    const isPlayed = await harness.open.actOnMenuAsync(1, "PlayMedia", undefined);
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 1000);
    await OpenWebViewTests.drainAsync();
    ask(3);
    await harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyDown", key: "ContextMenu" }, 1000);
    await OpenWebViewTests.drainAsync();
    harness.contents.keyInFrame("keyDown", "ContextMenu");
    ask(5);

    const menus = harness.events.filter(t => t.kind === WebViewEventKind.ContextMenu).map(t => JsonReader.fromValue(t.details).readObject("menu"));
    Assert.areEqual("1,5", menus.map(t => t.readInteger("x")).join(","));
    Assert.isFalse(isPlayed);
    Assert.areEqual(1, harness.contents.isolated.filter(t => t.startsWith("noldova.media ") && t.includes("find(document, visualViewport.offsetLeft + 6 / visualViewport.scale, visualViewport.offsetTop + 8 / visualViewport.scale)")).length);
  }

  @TestMethod
  public async endsAMenuWhenItsFrameOrOneAroundItNavigatesAndNotWhenAnotherFrameDoes(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const old = harness.contents;
    const frame = new FakeWebViewMenuFrame(1, 3, new FakeWebViewMenuFrame(1, 2, new FakeWebViewMenuFrame(1, 1)));
    old.focusedFrame = frame;
    const url = "https://example.com/";
    const navigations: readonly ((routingId: number, processId: number) => void)[] = [
      (routingId, processId) => old.emit("did-frame-navigate", {}, url, 200, "OK", false, processId, routingId),
      (routingId, processId) => old.emit("did-navigate-in-page", {}, url, false, processId, routingId),
      (routingId, processId) => old.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", url, false, processId, routingId)
    ];
    const askThenAsync = (navigate: () => void): Promise<boolean> => {
      old.emit("context-menu", {}, WebViewMenuParamsFixture.create({ frame }, { canCopy: true }));
      navigate();
      return harness.open.actOnMenuAsync(OpenWebViewTests.lastMenuOf(harness), "Copy", undefined);
    };

    const answers: string[] = [];
    for (const navigate of navigations)
      for (const [processId, routingId] of [[1, 3], [1, 2], [1, 1], [1, 4], [2, 3]] as const)
        answers.push(String(await askThenAsync(() => navigate(routingId, processId))));
    const next = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);
    next.contents.focusedFrame = frame;
    await harness.open.bindAsync(next.contents);
    next.contents.emit("context-menu", {}, WebViewMenuParamsFixture.create({ frame }, { canCopy: true }));
    for (const navigate of navigations)
      navigate(3, 1);
    const isKept = await harness.open.actOnMenuAsync(OpenWebViewTests.lastMenuOf(harness), "Copy", undefined);

    Assert.areEqual(Array.from({ length: 3 }, () => "false,false,false,true,true").join(","), answers.join(","));
    Assert.isTrue(isKept);
  }

  @TestMethod
  public async runsAMenusActionOnItsPageUntilThatPageNavigatesCrashesOrIsReplaced(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const copyAsync = (): Promise<boolean> => harness.open.actOnMenuAsync(OpenWebViewTests.lastMenuOf(harness), "Copy", undefined);
    const unbound = await copyAsync();
    await harness.startAsync();
    const old = harness.contents;
    const ask = (): void => old.emit("context-menu", {}, WebViewMenuParamsFixture.create({}, { canCopy: true }));

    ask();
    const shown = await copyAsync();
    old.show("https://example.com/next");
    const navigated = await copyAsync();
    ask();
    old.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    const crashed = await copyAsync();
    ask();
    const next = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);
    await harness.open.bindAsync(next.contents);
    const replaced = await copyAsync();
    const reported = harness.events.length;
    ask();
    next.contents.emit("context-menu", {}, WebViewMenuParamsFixture.create({}, { canCopy: true }));
    const onNext = await copyAsync();
    next.contents.destroyed = true;
    const destroyed = await copyAsync();

    Assert.areEqual("false,true,false,false,false,true,false", [unbound, shown, navigated, crashed, replaced, onNext, destroyed].join(","));
    Assert.areEqual("1,1", [old, next.contents].map(t => t.calls.filter(u => u === "copy").length).join(","));
    Assert.areEqual(1, harness.events.slice(reported).filter(t => t.kind === WebViewEventKind.ContextMenu).length);
  }

  @TestMethod
  public async showsAMenuOnlyWhileNoAgentSentInputSinceThePersonAskedForIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const menu = (): void => harness.contents.emit("context-menu", {}, WebViewMenuParamsFixture.create({ isEditable: true }));
    const press = (button: string): void => harness.contents.emit("before-mouse-event", {}, { type: "mouseDown", button, x: 4, y: 5 });
    const relayPressAsync = async (button: string): Promise<void> => {
      harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => {
        press(button);
        return Promise.resolve({});
      });
      await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5, button }, 1000);
      await OpenWebViewTests.drainAsync();
    };
    const count = (): number => harness.events.filter(t => t.kind === WebViewEventKind.ContextMenu).length;

    await relayPressAsync("right");
    harness.contents.inputInPage("rawKeyDown", "a");
    menu();
    const afterAgent = count();
    press("right");
    await relayPressAsync("left");
    menu();
    const afterBoth = count();
    press("right");
    menu();
    const afterPerson = count();
    await relayPressAsync("right");
    menu();
    const afterAgentAgain = count();
    const isPasted = await harness.open.actOnMenuAsync(OpenWebViewTests.lastMenuOf(harness), "Paste", undefined);
    harness.contents.emit("input-event", {}, { type: "touchStart" });
    menu();
    const afterTouch = count();
    const reply = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => reply.promise);
    const sent = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 4, y: 5 }, 1000);
    await OpenWebViewTests.drainAsync();
    press("right");
    menu();
    const whileSending = count();
    reply.resolve({});
    await sent;
    await OpenWebViewTests.drainAsync();
    press("right");
    menu();

    Assert.areEqual("0,0,1,1,2,2,3", [afterAgent, afterBoth, afterPerson, afterAgentAgain, afterTouch, whileSending, count()].join(","));
    Assert.isFalse(isPasted);
  }

  @TestMethod
  public async endsAnOpenMenuOnceAnAgentTakesTheViewAndOnceThePersonTakesItBack(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const actAfterAsync = async (isControlled: boolean): Promise<string> => {
      harness.contents.emit("context-menu", {}, WebViewMenuParamsFixture.create({}, { canCopy: true }));
      await harness.open.setControlledAsync(isControlled);
      return `${String(await harness.open.actOnMenuAsync(OpenWebViewTests.lastMenuOf(harness), "Copy", undefined))} ${harness.inputs.filter(t => t === "MenuEnded").length}`;
    };

    const answers = [await actAfterAsync(false), await actAfterAsync(true), await actAfterAsync(true), await actAfterAsync(false)];

    Assert.areEqual("true 0,false 1,true 1,false 2", answers.join(","));
  }

  private static refusedInConsole(harness: OpenWebViewHarness, name: string): number {
    return harness.contents.isolated.filter(t => t.includes("console.warn(") && t.includes(`${JSON.stringify(`"${name}"`).slice(1, -1)} was refused`)).length;
  }

  private static lastMenuOf(harness: OpenWebViewHarness): number {
    return Math.max(1, ...harness.events.filter(t => t.kind === WebViewEventKind.ContextMenu).map(t => JsonReader.fromValue(t.details).readObject("menu").readInteger("number")));
  }

  @TestMethod
  public async allowsThreeMoreDownloadsOnceForEachPressOfThePersonsAndNoneForAHeldKeyOrAClickItRelays(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.open.downloads.choose(WebViewDownloads.ToDownloads);
    const take = (count: number): string => Array.from({ length: count }, () => WebViewDownloadVerdict.Start === harness.open.downloads.take(OpenWebViewTests.FILE) ? "taken" : "refused").join(",");
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => {
      harness.contents.mouseInFrame("mouseDown");
      return Promise.resolve({});
    });

    const unpressed = take(4);
    harness.time = 1000;
    harness.contents.mouseInFrame("mouseDown");
    harness.contents.mouseInFrame("mouseUp");
    const burst = take(5);
    harness.time = 2000;
    const secondBurst = take(5);
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 1000);
    await OpenWebViewTests.drainAsync();
    const relayed = take(1);
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false, "keyDown", true));
    const held = take(1);
    harness.time = 3000;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    const pressed = take(4);

    Assert.areEqual("taken,taken,taken,refused", unpressed);
    Assert.areEqual("taken,taken,taken,refused,refused", burst);
    Assert.areEqual("refused,refused,refused,refused,refused", secondBurst);
    Assert.areEqual("refused|refused", `${relayed}|${held}`);
    Assert.areEqual("taken,taken,taken,refused", pressed);
  }

  @TestMethod
  public async countsTheFileAnAddressLedToAsPressedOnceUntilThePersonMovesOnOrThePageDoes(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents, open } = harness;
    harness.session.addresses.set("example.com", ["93.184.215.14"]);
    open.setAllowedOrigins(["https://example.com"]);
    open.downloads.open(new WebViewDownloadRules(WebViewDownloads.ToDownloads, true), () => undefined);
    const goAsync = (countsAsPress?: boolean): Promise<JsonObject | null> => open.navigateAsync("https://example.com/latest", false, undefined, countsAsPress);
    const take = (url: string = OpenWebViewTests.FILE): string => {
      harness.time += 1000;
      return open.downloads.take(url);
    };

    await goAsync(true);
    await OpenWebViewTests.allowsAsync(open, { id: 1, url: "https://example.com/latest", webContentsId: 7, resourceType: "mainFrame" });
    open.noteRedirect({ id: 1, url: "https://example.com/latest", redirectURL: OpenWebViewTests.FILE });
    await OpenWebViewTests.allowsAsync(open, { id: 1, url: OpenWebViewTests.FILE, webContentsId: 7, resourceType: "mainFrame" });
    const redirected = [take(), take()];
    await goAsync();
    const uncounted = take("https://example.com/latest");
    await goAsync(true);
    contents.navigateFrame("https://example.com/next", true);
    const pageMoved = take("https://example.com/latest");
    await goAsync(true);
    contents.url = "https://example.com/latest";
    await open.actAsync(WebViewAction.Reload);
    const reloaded = take("https://example.com/latest");
    await goAsync(true);
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/latest", true);
    const failed = take("https://example.com/latest");

    Assert.areEqual("Start,Wait|Wait|Wait|Wait|Wait", [redirected.join(","), uncounted, pageMoved, reloaded, failed].join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async expiresTheDownloadsAPressAllowsFiveSecondsAfterItEvenWhileItsKeyIsHeld(isHeld: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.open.downloads.choose(WebViewDownloads.ToDownloads);
    const taken = [1, 2, 3, 4].map(() => WebViewDownloadVerdict.Start === harness.open.downloads.take(OpenWebViewTests.FILE));

    harness.time = 1000;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    taken.push(WebViewDownloadVerdict.Start === harness.open.downloads.take(OpenWebViewTests.FILE));
    harness.time = 4000;
    if (isHeld)
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false, "keyDown", true));
    harness.time = 6000;
    taken.push(WebViewDownloadVerdict.Start === harness.open.downloads.take(OpenWebViewTests.FILE));
    harness.time = 6001;
    taken.push(WebViewDownloadVerdict.Start === harness.open.downloads.take(OpenWebViewTests.FILE));

    Assert.areEqual("true,true,true,false|true,true,false", `${taken.slice(0, 4).join(",")}|${taken.slice(4).join(",")}`);
  }

  @TestMethod
  public async opensAPopUpOnlyForAPopupRequestOnThePersonsOwnPressWithoutNoopenerAndOneAtATime(): Promise<void> {
    const harness = await OpenWebViewTests.openWithPopUpsAsync();
    const plain = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    const ask = (target: OpenWebViewHarness, disposition: string = "new-window", features: string = "popup,width=480", url: string = "https://example.com/sign-in"): boolean => {
      target.time += 100;
      return target.contents.openWindow(url, "https://example.com/", disposition, features)?.isAllowed ?? false;
    };
    const press = (target: OpenWebViewHarness): void => {
      target.time += 100;
      target.contents.inputInPage("mouseDown");
    };
    const results: boolean[] = [];

    results.push(ask(harness));
    press(harness);
    results.push(ask(harness, "foreground-tab"));
    press(harness);
    results.push(ask(harness, "new-window", "popup, NoOpener"));
    press(harness);
    results.push(ask(harness, "new-window", "noreferrer=1"));
    press(harness);
    results.push(ask(harness, "new-window", " "));
    press(harness);
    results.push(ask(harness, "new-window", "popup", `https://example.com/${"a".repeat(32768)}`));
    press(harness);
    harness.time += 5001;
    results.push(ask(harness));
    press(plain);
    results.push(ask(plain));
    press(harness);
    const answer = harness.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup");
    const first = new FakePopUpWindow(31);
    answer?.open?.(first);
    results.push(answer?.isAllowed ?? false, ask(harness));
    press(harness);
    results.push(ask(harness));
    first.close();
    press(harness);
    results.push(ask(harness));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("false,false,false,false,false,false,false,false,true,false,false,true", results.join(","));
    Assert.areEqual(1, harness.popUps.length);
    Assert.isTrue(first === harness.popUps[0]);
  }

  @TestMethod
  public async asksTheModuleForAWindowInsteadOfAPopUpToASiteTheViewDoesNotAllowAndOpensAnEmptyOne(): Promise<void> {
    const harness = await OpenWebViewTests.openWithPopUpsAsync();
    const results: string[] = [];

    for (const url of ["https://elsewhere.example/sign-in", String.empty, "about:blank"]) {
      harness.contents.inputInPage("mouseDown");
      results.push(String(harness.contents.openWindow(url, "https://example.com/", "new-window", "popup")?.isAllowed));
    }
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("false,true,true", results.join(","));
    Assert.areEqual("NewWindowRequested {\"address\":\"https://elsewhere.example/sign-in\",\"hadRecentInput\":true,\"origin\":\"https://example.com\",\"disposition\":\"new-window\",\"fromPress\":true,\"fromLink\":false}",
      harness.describe().split("|").filter(t => t.startsWith("NewWindowRequested")).join("|"));
  }

  @TestMethod
  public async usesUpThePressForAPopUpThatClosedOrNeverOpened(): Promise<void> {
    const results: string[] = [];
    for (const opens of [true, false]) {
      const harness = await OpenWebViewTests.openWithPopUpsAsync();
      const ask = (): WindowOpenAnswer | undefined => harness.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup");
      harness.contents.inputInPage("mouseDown");
      const first = ask();
      if (opens) {
        const popUp = new FakePopUpWindow(51);
        first?.open?.(popUp);
        popUp.close();
      }
      results.push(`${first?.isAllowed},${ask()?.isAllowed}`);
    }

    Assert.areEqual("true,false|true,false", results.join("|"));
  }

  @TestMethod
  public async refusesAPopUpForContentsItsTabNoLongerShows(): Promise<void> {
    const harness = await OpenWebViewTests.openWithPopUpsAsync();
    harness.contents.inputInPage("mouseDown");

    harness.contents.emit("destroyed");
    const answer = harness.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup");

    Assert.isTrue(answer?.isAllowed === false);
    Assert.areEqual(0, harness.popUps.length);
  }

  @TestMethod
  public async givesNoPopUpForAPressThatInputTheModuleRelayedCameAfter(): Promise<void> {
    const harness = await OpenWebViewTests.openWithPopUpsAsync();
    const held = Promise.withResolvers<unknown>();
    const ask = (): boolean => harness.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.isAllowed ?? false;

    harness.time = 1000;
    harness.contents.inputInPage("mouseDown");
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 4, y: 5 }, 1000);
    const afterRelay = ask();
    harness.time = 2000;
    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => held.promise);
    const relaying = harness.open.sendAsync(2, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 6, y: 7 }, 1000);
    await Condition.waitAsync(() => harness.contents.debugger.methods().filter(t => t === OpenWebViewTests.MOUSE).length === 2);
    const whileRelaying = ask();
    held.resolve({});
    await relaying;
    harness.time = 3000;
    harness.contents.inputInPage("mouseDown");
    const ownPress = ask();

    Assert.areEqual("false,false,true", [afterRelay, whileRelaying, ownPress].join(","));
  }

  @TestMethod
  public async keepsItsPopUpsAddressOutOfItsEventsUntilItShowsAnotherPageWithoutOne(): Promise<void> {
    const harness = await OpenWebViewTests.openWithPopUpsAsync(new WebViewDeclaration(OpenWebViewTests.PAGE_CALLS.methods, ["Log.entryAdded", OpenWebViewTests.REQUESTED], [], true, [], [], null, null, true));
    const popUp = new FakePopUpWindow(45);
    const report = (url: string): number => {
      const before = harness.events.length;
      harness.contents.debugger.receive("Log.entryAdded", { entry: { text: `Failed at ${url}` } });
      return harness.events.length - before;
    };
    harness.time += 100;
    harness.contents.inputInPage("mouseDown");

    const before = report("https://example.com/sign-in?code=1");
    harness.contents.openWindow("https://example.com/sign-in?code=1", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    harness.open.notePopUpAddress("https://example.com/back?code=2");
    const during = [report("https://example.com/sign-in?code=1"), report("https://example.com/back?code=2"), report("https://example.com/other")];
    harness.contents.debugger.receive("Page.frameNavigated", { frame: { id: "main" } });
    const requested = ["pop-up", "main"].map(frameId => {
      const count = harness.events.length;
      harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId, url: "https://example.org/next?code=3" });
      return harness.events.length - count;
    });
    harness.contents.show("https://example.com/next");
    const stillOpen = report("https://example.com/back?code=2");
    popUp.close();
    const closed = report("https://example.com/back?code=2");
    harness.contents.show("https://example.com/last");

    Assert.areEqual(1, before);
    Assert.areEqual("0,0,1", during.join(","));
    Assert.areEqual("0,1", requested.join(","));
    Assert.areEqual("0,0,1", [stillOpen, closed, report("https://example.com/back?code=2")].join(","));
  }

  @TestMethod
  public async closesItsPopUpWithItsTabOrItsPageAndAPopUpThatOpensAfterwards(): Promise<void> {
    const closing = await OpenWebViewTests.openWithPopUpsAsync();
    const losing = await OpenWebViewTests.openWithPopUpsAsync();
    const late = await OpenWebViewTests.openWithPopUpsAsync();
    const gone = await OpenWebViewTests.openWithPopUpsAsync();
    const open = (harness: OpenWebViewHarness, popUp: FakePopUpWindow, isOpened: boolean = true): ((window: IPopUpWindow) => void) | null => {
      harness.time += 100;
      harness.contents.inputInPage("mouseDown");
      const answer = harness.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open ?? null;
      if (isOpened)
        answer?.(popUp);
      return answer;
    };
    const withTab = new FakePopUpWindow(41);
    const withPage = new FakePopUpWindow(42);
    const afterTab = new FakePopUpWindow(43);
    const alreadyGone = new FakePopUpWindow(44);

    open(closing, withTab);
    closing.open.close();
    open(losing, withPage);
    losing.contents.emit("destroyed");
    const opening = open(late, afterTab, false);
    late.open.close();
    opening?.(afterTab);
    open(gone, alreadyGone);
    alreadyGone.destroyed = true;
    gone.open.close();

    Assert.areEqual("1,1,1,0", [withTab, withPage, afterTab, alreadyGone].map(t => t.closes).join(","));
  }

  @TestMethod
  public async showsAPagesBoxInItsWindowAndGivesThePageThePersonsAnswer(): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    const answers = harness.answersToBoxes;

    const isShown = harness.open.answerBox(1, WebViewBoxOutcome.Shown, String.empty, false);
    harness.open.answerBox(1, WebViewBoxOutcome.Accepted, "Ideas", false);
    const isLate = harness.open.answerBox(1, WebViewBoxOutcome.Accepted, "Ideas", false);
    harness.askBox();
    harness.contents.cancelBoxes();

    Assert.areEqual("true,false", `${isShown},${isLate}`);
    Assert.areEqual("true Ideas,false ", answers.join(","));
    Assert.areEqual(["Box {\"box\":{\"id\":1,\"kind\":\"Confirm\",\"host\":\"example.com\",\"text\":\"Go on?\",\"preset\":\"\",\"offersStop\":false}}",
      "Box {\"box\":{\"id\":2,\"kind\":\"Confirm\",\"host\":\"example.com\",\"text\":\"Go on?\",\"preset\":\"\",\"offersStop\":true}}", "BoxEnded {\"id\":2}"].join("|"), harness.boxes.join("|"));
    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  @TestData("address")
  @TestData("back")
  @TestData("forward")
  @TestData("reload")
  public async answersAnOpenBoxBeforeThePersonsLoadAndShowsNoneUntilTheNextPageIsThere(way: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    harness.contents.history = ["https://example.com/first", "https://example.com/", "https://example.com/third"];
    harness.contents.index = 1;
    const calls = harness.contents.calls.length;
    const callsAtAnswers: number[] = [];
    harness.onBoxAnswer = () => callsAtAnswers.push(harness.contents.calls.length);

    await OpenWebViewTests.leaveAsync(harness, way, true);
    harness.askBox();
    const whileLeaving = harness.boxes.length;
    harness.contents.show("https://example.com/next");
    harness.askBox();

    Assert.areEqual(calls, callsAtAnswers[0]);
    Assert.areEqual(calls + 1, harness.contents.calls.length);
    Assert.areEqual("false ,false ", harness.answersToBoxes.join(","));
    Assert.areEqual("2 3", `${whileLeaving} ${harness.boxes.length}`);
    Assert.areEqual(true, harness.boxes.at(-1)?.includes("\"offersStop\":false"));
  }

  @TestMethod
  @TestData("stopped")
  @TestData("ended")
  @TestData("in page")
  @TestData("refused by the page")
  public async showsBoxesAgainWhenThePersonsLoadBringsNoNewPage(way: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    const { contents, open } = harness;
    await open.navigateAsync(way === "in page" ? "https://example.com/#next" : "https://example.com/next");
    if (way === "stopped") {
      contents.loading = true;
      await open.actAsync(WebViewAction.Stop);
    }
    if (way === "ended") {
      contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
      contents.emit("did-stop-loading");
    }
    if (way === "in page")
      contents.emit("did-navigate-in-page", {}, "https://example.com/#next", true, 7, 1);
    if (way === "refused by the page")
      contents.prevent("will-prevent-unload");
    const before = harness.boxes.length;
    harness.askBox();

    Assert.areEqual(before + 1, harness.boxes.length);
  }

  @TestMethod
  @TestData(WebViewAction.Back, "frame", false, "kept shown")
  @TestData(WebViewAction.Forward, "frame", false, "kept shown")
  @TestData(WebViewAction.Back, "frame", true, "kept shown")
  @TestData(WebViewAction.Back, "page's frame", false, "kept kept")
  @TestData(WebViewAction.Back, "page's frame", true, "kept kept")
  @TestData(WebViewAction.Back, "page, then frame", true, "kept shown")
  @TestData(WebViewAction.Reload, "frame", false, "kept kept")
  @TestData(WebViewAction.Reload, "frame", true, "kept kept")
  public async showsAPagesBoxesAgainOnceTheHostsBackOrForwardMovedOnlyAFrame(action: WebViewAction, way: string, isSameDocument: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    const { contents, open } = harness;
    const initiator = way === "page's frame" ? new FakeWebViewFrame(2, "https://example.com") : null;
    const shown: string[] = [];
    const ask = (): void => {
      const before = harness.boxes.length;
      harness.askBox();
      shown.push(harness.boxes.length > before ? "shown" : "kept");
    };
    contents.history = ["https://example.com/", "https://example.com/", "https://example.com/"];
    contents.index = 1;

    await open.actAsync(action);
    if (way === "page, then frame")
      contents.emit("did-start-navigation", { url: "https://example.com/", isMainFrame: true, isSameDocument: false, initiator: null });
    contents.emit("did-start-navigation", { url: "https://example.com/frame", isMainFrame: false, isSameDocument, initiator });
    ask();
    contents.emit("did-stop-loading");
    ask();

    Assert.areEqual(expected, shown.join(" "));
  }

  @TestMethod
  @TestData(false, "Box,BoxEnded,Box,BoxEnded")
  @TestData(true, "Box,BoxEnded,Box,Box")
  public async leavesThePageAgainWhenTheHostsBackStartsOnlyAfterThePageMovedItsFrame(isPages: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    const { contents, open } = harness;
    const first = "https://example.com/first";
    contents.history = [first, "https://example.com/"];
    contents.index = 1;

    await open.actAsync(WebViewAction.Back, undefined, true);
    contents.emit("did-start-navigation", { url: "https://example.com/frame#part", isMainFrame: false, isSameDocument: true });
    contents.emit("did-stop-loading");
    harness.askBox();
    contents.emit("did-start-navigation", { url: first, isMainFrame: true, isSameDocument: false, initiator: isPages ? new FakeWebViewFrame(1, "https://example.com") : null });
    open.answerBox(2, WebViewBoxOutcome.Hidden, String.empty, false);
    harness.askBox();

    Assert.areEqual(expected, harness.boxes.map(t => t.split(" ", 1).join(String.empty)).join(","));
  }

  @TestMethod
  @TestData("reload", true)
  @TestData("address", true)
  @TestData("same address", true)
  @TestData("reload", false)
  public async showsAPagesBoxesAgainOnlyAfterThePersonsLoadThoughThePageMovesWithinItselfMeanwhile(way: string, isPersons: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    const { contents, open } = harness;
    const own = "https://example.com/";
    const next = way === "address" ? "https://example.com/next" : own;
    OpenWebViewTests.turnBoxesOff(harness);

    await (way === "reload" ? open.actAsync(WebViewAction.Reload, undefined, isPersons) : open.navigateAsync(next, false, undefined, isPersons));
    contents.emit("did-navigate-in-page", {}, own, true, 7, 1);
    harness.askBox();
    const whileLeaving = harness.boxes.length;
    contents.show(next);
    harness.askBox();

    Assert.areEqual(isPersons ? "2 3" : "2 2", `${whileLeaving} ${harness.boxes.length}`);
    Assert.areEqual(isPersons, harness.boxes.at(-1)?.includes("\"offersStop\":false"));
  }

  @TestMethod
  public async showsAPagesBoxesAgainAfterThePersonsLoadThatHadToEndItsProcess(): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    harness.askBox();
    OpenWebViewTests.turnBoxesOff(harness);

    await OpenWebViewTests.leaveAsync(harness, "reload", true);
    await OpenWebViewTests.elapseStuckAsync(harness);
    harness.contents.emit("did-stop-loading");
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    await OpenWebViewTests.drainAsync();
    harness.contents.show("https://example.com/a");
    harness.askBox();

    Assert.areEqual("reload,stop,end process,reload", harness.contents.calls.join(","));
    Assert.areEqual(3, harness.boxes.length);
    Assert.areEqual(true, harness.boxes.at(-1)?.includes("\"offersStop\":false"));
  }

  @TestMethod
  public async showsBoxesAgainWhenThePersonsLoadIsRefusedAfterItEndedTheOpenBox(): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync();
    const ended = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => ended.promise);
    harness.contents.url = "https://example.com/";
    harness.askBox();

    const moving = harness.open.navigateAsync("https://example.com/next");
    await OpenWebViewTests.drainAsync();
    harness.askBox();
    const whileLeaving = `${harness.boxes.length} ${harness.answersToBoxes.length}`;
    harness.open.setAllowedOrigins([]);
    ended.resolve({});
    const answer = await moving;
    harness.askBox();

    Assert.areEqual("2 2", whileLeaving);
    Assert.areEqual("Refused", String(answer?.["kind"]));
    Assert.areEqual(3, harness.boxes.length);
  }

  @TestMethod
  @TestData(false, "2 3 3", "true,false,true", "")
  @TestData(true, "2 3 4", "true,false", "load https://example.com/third")
  public async showsBoxesAndHoldsTheFocusAgainWhenThePersonStopsALoadWhileItsPageIsLeft(asksAgain: boolean, boxes: string, holds: string, calls: string): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync();
    const ended = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => ended.promise);
    harness.contents.url = "https://example.com/";
    harness.contents.calls.length = 0;
    harness.askBox();
    const counts: number[] = [];

    const moving = harness.open.navigateAsync("https://example.com/next");
    await OpenWebViewTests.drainAsync();
    harness.askBox();
    counts.push(harness.boxes.length);
    const stop = await harness.open.actAsync(WebViewAction.Stop);
    harness.askBox();
    counts.push(harness.boxes.length);
    const next = asksAgain ? harness.open.navigateAsync("https://example.com/third") : null;
    await OpenWebViewTests.drainAsync();
    ended.resolve({});
    const answer = await moving;
    await next;
    harness.askBox();
    counts.push(harness.boxes.length);
    await OpenWebViewTests.clickAsync(harness, 2);

    Assert.areEqual(boxes, counts.join(" "));
    Assert.areEqual("Started Started", `${String(stop?.["kind"])} ${String(answer?.["kind"])}`);
    Assert.areEqual(holds, OpenWebViewTests.readHolds(harness.contents));
    Assert.areEqual(calls, harness.contents.calls.join(","));
  }

  @TestMethod
  @TestData(WebViewBoxOutcome.Accepted, 1)
  @TestData(WebViewBoxOutcome.Dismissed, 0)
  @TestData(WebViewBoxOutcome.Hidden, 0)
  public async reloadsThePageOfASentFormOnlyAfterThePersonsYesAndOnce(outcome: WebViewBoxOutcome, expected: number): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();

    const answer = await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.drainAsync();
    const before = OpenWebViewTests.countReloads(harness);
    await OpenWebViewTests.answerSendAgainAsync(harness, 1, outcome);
    harness.open.answerBox(1, outcome, String.empty, false);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.areEqual(0, before);
    Assert.areEqual(expected, OpenWebViewTests.countReloads(harness));
    Assert.areEqual("reload", harness.contents.calls.join(","));
    const asked = JSON.stringify({ box: { id: 1, kind: "SendAgain", host: "example.com", text: "", preset: "", offersStop: false } });
    Assert.areEqual(`Box ${asked}`, harness.boxes.join("|"));
  }

  @TestMethod
  @TestData("POST", 1)
  @TestData("GET", 0)
  public async asksAlsoWhileThePageOfASentFormStillLoads(method: string, expected: number): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const url = "https://example.com/sent";
    harness.contents.isFormPage = method === "POST";
    await harness.open.judgeRequestAsync({ id: 1, url, resourceType: "mainFrame", method });
    harness.contents.loading = true;
    harness.contents.show(url);

    await harness.open.actAsync(WebViewAction.Reload, undefined, true);

    Assert.areEqual(expected, harness.boxes.length);
    Assert.areEqual("reload", harness.contents.calls.join(","));
  }

  @TestMethod
  @TestData("GET", "POST", 1)
  @TestData("POST", "GET", 0)
  public async asksAlsoWhileTheErrorPageOfAFormThatFailedToLoadStillLoads(before: string, method: string, expected: number): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const url = "https://example.com/sent";
    await harness.open.judgeRequestAsync({ id: 1, url: "https://example.com/before", resourceType: "mainFrame", method: before });
    harness.contents.show("https://example.com/before");
    harness.contents.emit("did-stop-loading");
    harness.contents.isFormPage = method === "POST";
    await harness.open.judgeRequestAsync({ id: 2, url, resourceType: "mainFrame", method });
    harness.contents.loading = true;
    harness.contents.url = url;
    harness.contents.emit("did-fail-load", {}, -102, "ERR_CONNECTION_REFUSED", url, true);

    const answer = await harness.open.actAsync(WebViewAction.Reload, undefined, true);

    Assert.areEqual("Started", String(answer?.["kind"]));
    Assert.areEqual(expected, harness.boxes.length);
    Assert.areEqual("reload", harness.contents.calls.join(","));
  }

  @TestMethod
  @TestData("POST", false, false, "Started", "stop,reload", 1)
  @TestData("POST", true, true, "Started", "stop,reload", 1)
  @TestData("POST", true, false, "NoHistory", "", 0)
  @TestData("GET", false, false, "Started", "reload", 0)
  @TestData("GET", true, false, "Started", "reload", 0)
  public async stopsAnotherPagesLoadBeforeItAsksToSendTheFormOfThePageThatStillShows(method: string, isControlled: boolean, isPersons: boolean, kind: string, calls: string,
    expected: number): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const url = "https://example.com/sent";
    harness.contents.isFormPage = method === "POST";
    await harness.open.judgeRequestAsync({ id: 1, url, resourceType: "mainFrame", method });
    harness.contents.show(url);
    harness.contents.emit("did-stop-loading");
    harness.contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
    harness.contents.loading = true;
    harness.contents.stop = () => {
      harness.contents.calls.push("stop");
      harness.contents.loading = false;
      harness.contents.emit("did-stop-loading");
    };
    await harness.open.setControlledAsync(isControlled);

    const answer = await harness.open.actAsync(WebViewAction.Reload, undefined, isPersons);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kind, String(answer?.["kind"]));
    Assert.areEqual(expected, harness.boxes.length);
    Assert.areEqual(calls, harness.contents.calls.join(","));
  }

  @TestMethod
  @TestData(false, false, "Started", 1)
  @TestData(true, false, "NoHistory", 0)
  @TestData(true, true, "Started", 1)
  public async neverSendsAFormAgainForAnAgent(isControlled: boolean, isPersons: boolean, kind: string, boxes: number): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    await harness.open.setControlledAsync(isControlled);

    const answer = await harness.open.actAsync(WebViewAction.Reload, undefined, isPersons);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kind, String(answer?.["kind"]));
    Assert.areEqual(boxes, harness.boxes.length);
    Assert.areEqual(0, OpenWebViewTests.countReloads(harness));
  }

  @TestMethod
  @TestData("page")
  @TestData("address")
  @TestData("control")
  @TestData("destroyed")
  @TestData("rebind")
  @TestData("close")
  @TestData("rule")
  public async sendsNoFormAgainWhenThePageOrItsRuleChangesWhileItAsks(way: string): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    if (way === "page")
      harness.contents.show("https://example.com/sent");
    else if (way === "address")
      harness.contents.url = "https://example.com/sent#part";
    else if (way === "control")
      await harness.open.setControlledAsync(true);
    else if (way === "destroyed")
      harness.contents.destroyed = true;
    else if (way === "rebind")
      await harness.open.bindAsync(new FakeWebViewContents(8));
    else if (way === "close")
      harness.open.close();
    else
      harness.open.setAllowedOrigins([]);

    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Accepted);

    Assert.areEqual(0, OpenWebViewTests.countReloads(harness));
  }

  @TestMethod
  @TestData("address")
  @TestData("destroyed")
  @TestData("rebind")
  public async sendsNoFormAgainWhenThePageChangesAfterThePersonsYesBeforeTheLoad(way: string): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync();
    const ended = Promise.withResolvers<unknown>();
    harness.contents.isFormPage = true;
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.clickAsync(harness, 2);
    harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => ended.promise);

    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Accepted);
    if (way === "address")
      harness.contents.url = "https://example.com/second#part";
    else if (way === "destroyed")
      harness.contents.destroyed = true;
    else
      await harness.open.bindAsync(new FakeWebViewContents(8));
    ended.resolve({});
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(0, OpenWebViewTests.countReloads(harness));
  }

  @TestMethod
  @TestData("https://example.com/sent", true, 4)
  @TestData("https://example.com/sent", false, 3)
  @TestData("https://example.com/other", true, 3)
  public async showsAPagesBoxesAgainAfterThePersonsReloadSentItsForm(url: string, isPersons: boolean, expected: number): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const frame = new FakeWebViewFrame(1, "https://example.com");
    harness.askBox();
    OpenWebViewTests.turnBoxesOff(harness);
    await harness.open.actAsync(WebViewAction.Reload, undefined, isPersons);
    await OpenWebViewTests.answerSendAgainAsync(harness, 3, WebViewBoxOutcome.Accepted);

    const isRefused = harness.contents.navigateFrame(url, true, frame);
    harness.contents.show(url);
    harness.askBox();

    Assert.isFalse(isRefused);
    Assert.areEqual(1, OpenWebViewTests.countReloads(harness));
    Assert.areEqual(expected, harness.boxes.length);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async endsTheScriptOfAStuckPageBeforeItsFormIsSentAgainForThePerson(isPersons: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    harness.contents.onAsk = () => Promise.withResolvers<unknown>().promise;
    await harness.open.actAsync(WebViewAction.Reload, undefined, isPersons);
    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Accepted);
    const sent = OpenWebViewTests.countReloads(harness);

    await OpenWebViewTests.elapseStuckAsync(harness);

    Assert.areEqual(0, sent);
    Assert.areEqual(1, OpenWebViewTests.countReloads(harness));
    Assert.areEqual(1, harness.contents.debugger.methods().filter(t => t === "Runtime.terminateExecution").length);
    Assert.areEqual(1, harness.logs.filter(t => t.includes("ends its page's running script")).length);
    Assert.areEqual("reload", harness.contents.calls.join(","));
  }

  @TestMethod
  @TestData("Stop", false, "reload,stop")
  @TestData("Address", false, "reload,load https://example.com/next,stop,end process")
  @TestData("Address", true, "reload,load https://example.com/next")
  public async sendsNoFormOnceThePersonStopsOrGoesElsewhereWhileAStuckPageIsWaitedFor(way: string, isShared: boolean, calls: string): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    harness.contents.onAsk = () => Promise.withResolvers<unknown>().promise;
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Accepted);
    harness.contents.loading = true;
    harness.contents.isProcessShared = isShared;

    const asked = way === "Stop" ? harness.open.actAsync(WebViewAction.Stop, undefined, true)
      : harness.open.navigateAsync("https://example.com/next", false, undefined, true);
    await OpenWebViewTests.elapseStuckAsync(harness);
    await OpenWebViewTests.elapseStuckAsync(harness);
    await asked;

    Assert.areEqual(0, OpenWebViewTests.countReloads(harness));
    Assert.areEqual(calls, harness.contents.calls.join(","));
  }

  @TestMethod
  public async sendsNoFormWhileTheNameOfANewerAddressIsLookedUp(): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.contents.onAsk = () => Promise.withResolvers<unknown>().promise;
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Accepted);
    harness.contents.loading = true;
    harness.session.lookups.set("example.com", lookup.promise);

    const asked = harness.open.navigateAsync("https://example.com/next", false, undefined, true);
    await OpenWebViewTests.elapseStuckAsync(harness);
    await OpenWebViewTests.elapseStuckAsync(harness);
    const early = harness.contents.calls.join(",");
    lookup.resolve(["93.184.216.34"]);
    await asked;

    Assert.areEqual("reload", early);
    Assert.areEqual(0, OpenWebViewTests.countReloads(harness));
    Assert.areEqual("reload,load https://example.com/next", harness.contents.calls.join(","));
  }

  @TestMethod
  public async keepsTheProcessOfAStuckPageThatStillLoadsWhileItAsksToSendItsFormAgain(): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const url = "https://example.com/sent";
    const request: IWebViewRequest = { id: 1, url, resourceType: "mainFrame", method: "POST" };
    await harness.open.judgeRequestAsync(request);
    await harness.open.judgeResponseAsync({ ...request, statusCode: 200 });
    harness.contents.loading = true;
    harness.contents.show(url);
    harness.contents.onAsk = () => Promise.withResolvers<unknown>().promise;

    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.elapseStuckAsync(harness);
    await OpenWebViewTests.elapseStuckAsync(harness);

    Assert.areEqual(1, harness.boxes.length);
    Assert.areEqual("reload", harness.contents.calls.join(","));
  }

  @TestMethod
  public async countsAPagesOwnLoadAsItsOwnAfterThePageRefusedToBeLeftForItsForm(): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const url = "https://example.com/sent";
    harness.askBox();
    OpenWebViewTests.turnBoxesOff(harness);
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.answerSendAgainAsync(harness, 3, WebViewBoxOutcome.Accepted);
    harness.contents.prevent("will-prevent-unload");

    harness.contents.navigateFrame(url, true, new FakeWebViewFrame(1, "https://example.com"));
    harness.contents.show(url);
    harness.askBox();

    Assert.areEqual(1, OpenWebViewTests.countReloads(harness));
    Assert.areEqual(3, harness.boxes.length);
  }

  @TestMethod
  @TestData("start")
  @TestData("page")
  public async logsNothingWhenThePageGoesBecauseItsFormWasSentAgain(way: string): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    const reloaded = Promise.withResolvers<unknown>();
    harness.contents.onIsolated = () => reloaded.promise;
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Accepted);
    const lines = harness.logs.length;
    if (way === "page")
      harness.contents.show("https://example.com/sent");
    else
      harness.contents.emit("did-start-navigation", { url: "https://example.com/sent", isMainFrame: true, isSameDocument: false });

    reloaded.reject(new Error("The page has gone."));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(1, OpenWebViewTests.countReloads(harness));
    Assert.areEqual(lines, harness.logs.length);
  }

  @TestMethod
  public async showsThePagesBoxesAgainAfterANoAndAfterAFormThatCouldNotBeSentAgain(): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    harness.contents.onIsolated = () => Promise.reject(new Error("The page has gone."));
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Dismissed);
    harness.askBox();
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.answerSendAgainAsync(harness, 3, WebViewBoxOutcome.Accepted);
    harness.askBox();

    Assert.areEqual("SendAgain,Confirm,,SendAgain,Confirm", harness.boxes.map(t => /"kind":"(\w+)"/u.exec(t)?.[1] ?? String.empty).join(","));
    Assert.areEqual("false ", harness.answersToBoxes.join(","));
    Assert.isTrue(harness.logs.some(t => t.endsWith("couldn't send its page's form again: Error: The page has gone.")), harness.logs.join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async showsAPagesBoxesAgainAfterALinkThePersonPressedButNotAfterThePagesOwnLoad(isLink: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    const contents = harness.contents;
    const frame = new FakeWebViewFrame(1, "https://example.com");
    const next = "https://example.com/next";
    OpenWebViewTests.turnBoxesOff(harness);
    contents.inputInPage("mouseDown");
    contents.inputInPage("mouseUp");
    if (isLink)
      contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: next });

    contents.navigateFrame(next, true, frame, frame);
    contents.show(next);
    harness.askBox();

    Assert.areEqual(isLink ? 3 : 2, harness.boxes.length);
  }

  @TestMethod
  @TestData("close")
  @TestData("crash")
  @TestData("destroy")
  @TestData("control")
  @TestData("keep")
  @TestData("rebind")
  public async answersAnOpenBoxOnceWhenItsPageGoesOrAnAgentTakesIt(way: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    if (way === "close")
      harness.open.close();
    else if (way === "crash")
      harness.contents.emit("render-process-gone");
    else if (way === "destroy")
      harness.contents.emit("destroyed");
    else if (way === "control")
      await harness.open.setControlledAsync(true);
    else if (way === "keep")
      await harness.open.keepAsync();
    else
      await harness.open.bindAsync(new FakeWebViewContents(8));

    Assert.areEqual("false ", harness.answersToBoxes.join(","));
    Assert.areEqual("BoxEnded {\"id\":1}", harness.boxes.at(-1));
  }

  @TestMethod
  public async refusesABoxOfAnAgentsPageTellsBothPartsAndThePagesConsoleAndKeepsItsTextOut(): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    await harness.open.setControlledAsync(true);
    harness.events.length = 0;
    harness.contents.onIsolated = () => Promise.reject(new Error("The page has gone."));
    const before = harness.boxes.length;

    harness.askBox();
    await harness.open.setControlledAsync(false);
    harness.askBox();

    Assert.areEqual(before + 1, harness.boxes.length);
    Assert.isTrue(harness.describe().startsWith("RequestRefused {\"request\":\"box\",\"origin\":\"https://example.com\"}"));
    Assert.isTrue(harness.contents.isolated.some(t => t.includes("console.warn(\"alert(), confirm() or prompt() was refused.\")")));
    Assert.isFalse([...harness.contents.isolated, ...harness.logs, harness.describe()].some(t => t.includes("Go on?")));
  }

  @TestMethod
  public async answersNoForAPageItsViewLetGo(): Promise<void> {
    const harness = await OpenWebViewTests.openWithBoxAsync();
    await harness.open.bindAsync(new FakeWebViewContents(8));
    const before = harness.boxes.length;

    harness.askBox();
    harness.contents.cancelBoxes();
    harness.contents.prevent("will-prevent-unload");

    Assert.areEqual("false ,false ", harness.answersToBoxes.join(","));
    Assert.areEqual(before, harness.boxes.length);
  }

  @TestMethod
  public async leavesThePagesFullScreenBeforeItShowsABox(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.url = "https://example.com/";
    harness.contents.inputInPage("mouseDown");
    harness.open.askFullScreen(OpenWebViewTests.PAGE);
    harness.contents.emit("enter-html-full-screen");
    const before = harness.open.isFullScreen;

    harness.askBox();

    Assert.areEqual("true,false,1", [before, harness.open.isFullScreen, harness.boxes.length].join(","));
  }

  @TestMethod
  @TestData("control", false)
  @TestData("load", false)
  @TestData("close", false)
  @TestData("page", true)
  @TestData("ended", true)
  @TestData("refused", true)
  public async endsItsPopUpsBoxWithItsOwnAndShowsThePopUpsBoxesOnlyWhileItStays(way: string, isShownAgain: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithPopUpsAsync();
    const popUp = new FakePopUpWindow(45);
    const answers: boolean[] = [];
    harness.contents.url = "https://example.com/";
    popUp.contents.url = "https://example.com/sign-in";
    harness.time += 100;
    harness.contents.inputInPage("mouseDown");
    harness.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    popUp.contents.askBox(new WebViewBoxRequestFixture(), t => answers.push(t));

    if (way === "control")
      await harness.open.setControlledAsync(true);
    else if (way === "close")
      harness.open.close();
    else
      await harness.open.navigateAsync("https://example.com/next");
    if (way === "page")
      harness.contents.show("https://example.com/next");
    if (way === "ended") {
      harness.contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
      harness.contents.emit("did-stop-loading");
    }
    if (way === "refused")
      harness.contents.prevent("will-prevent-unload");
    const ended = popUp.questions[0]?.signal?.aborted;
    popUp.contents.askBox(new WebViewBoxRequestFixture(), t => answers.push(t));

    Assert.areEqual("true", String(ended));
    Assert.areEqual(isShownAgain ? "false" : "false,false", answers.join(","));
    Assert.areEqual(isShownAgain ? 2 : 1, popUp.questions.length);
  }

  @TestMethod
  public async givesThePopUpItsTabsAllowedSitesAsTheyAreNow(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.POP_UPS).startAsync();

    harness.open.setAllowedOrigins(["https://example.com"]);
    const first = harness.open.navigationPolicy;
    harness.open.setAllowedOrigins(["https://example.net"], true);
    const second = harness.open.navigationPolicy;

    Assert.areEqual("https://example.com|https://example.net", `${first.origins.join(",")}|${second.origins.join(",")}`);
    Assert.isNull(first.permission);
    Assert.isNotNull(second.permission);
  }

  @TestMethod
  public async countsThePersonsClickInAFrameOfAnotherSiteAsTheirRecentInputAndPressButNotAClickItRelaysThere(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();

    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => {
      harness.contents.mouseInFrame("mouseDown");
      return Promise.resolve({});
    });
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 1000);
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => {
      harness.contents.mouseInFrame("mouseUp");
      return Promise.resolve({});
    });
    await harness.open.sendAsync(2, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 4, y: 5 }, 1000);
    await OpenWebViewTests.drainAsync();
    harness.contents.openWindow("https://example.com/relayed");
    harness.time = 1000;
    harness.contents.mouseInFrame("mouseDown");
    harness.contents.mouseInFrame("mouseUp");
    harness.time = 1100;
    harness.contents.openWindow("https://example.com/a");
    harness.contents.openWindow("https://example.com/b");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual([
      "NewWindowRequested {\"address\":\"https://example.com/relayed\",\"hadRecentInput\":false,\"origin\":null,\"disposition\":\"foreground-tab\",\"fromPress\":false,\"fromLink\":false}",
      "NewWindowRequested {\"address\":\"https://example.com/a\",\"hadRecentInput\":true,\"origin\":null,\"disposition\":\"foreground-tab\",\"fromPress\":true,\"fromLink\":false}",
      "NewWindowRequested {\"address\":\"https://example.com/b\",\"hadRecentInput\":true,\"origin\":null,\"disposition\":\"foreground-tab\",\"fromPress\":false,\"fromLink\":false}"
    ].join("|"), harness.describe().split("|").filter(t => t.startsWith("NewWindowRequested")).join("|"));
  }

  @TestMethod
  public async countsThePersonsKeyInAFrameOfAnotherSiteAsTheirRecentInputAndPressButNotAKeyItRelaysThere(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();

    harness.contents.onInput = event => harness.contents.keyInFrame(event.type, event.keyCode);
    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "k", code: "KeyK" }, 1000);
    await OpenWebViewTests.drainAsync();
    harness.contents.openWindow("https://example.com/relayed");
    harness.time = 1000;
    harness.contents.keyInFrame("rawKeyDown", "k");
    harness.contents.keyInFrame("keyUp", "k");
    harness.time = 1100;
    harness.contents.openWindow("https://example.com/a");
    harness.contents.openWindow("https://example.com/b");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual([
      "NewWindowRequested {\"address\":\"https://example.com/relayed\",\"hadRecentInput\":false,\"origin\":null,\"disposition\":\"foreground-tab\",\"fromPress\":false,\"fromLink\":false}",
      "NewWindowRequested {\"address\":\"https://example.com/a\",\"hadRecentInput\":true,\"origin\":null,\"disposition\":\"foreground-tab\",\"fromPress\":true,\"fromLink\":false}",
      "NewWindowRequested {\"address\":\"https://example.com/b\",\"hadRecentInput\":true,\"origin\":null,\"disposition\":\"foreground-tab\",\"fromPress\":false,\"fromLink\":false}"
    ].join("|"), harness.describe().split("|").filter(t => t.startsWith("NewWindowRequested")).join("|"));
  }

  @TestMethod
  public async sendsAPressItsWindowCaughtStraightToItsBoundPageWhereItCountsAsThePersonsOnePress(): Promise<void> {
    const unbound = new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS);
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    harness.contents.onMouseEvent = event => harness.contents.inputInPage(event.type);

    unbound.open.deliverPress(OpenWebViewTests.press("mouseDown"));
    harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));
    harness.open.deliverPress(OpenWebViewTests.press("mouseUp"));
    harness.time = 100;
    const windows = [await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/a"), await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/b")];

    Assert.areEqual("0|mouseDown 50,60 left 1 shift,mouseUp 50,60 left 1 shift|true,false", [unbound.contents.mouseEvents.length,
      harness.contents.mouseEvents.map(t => `${t.type} ${t.x},${t.y} ${t.button} ${t.clickCount} ${t.modifiers.join("+")}`).join(","), windows.join(",")].join("|"));
  }

  @TestMethod
  public async dropsAPressTheWindowSendsOnBeforeTheViewHasItsPageAndHoldsNoInputOfAnAgent(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const unbound = new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS);
    const answer = Promise.withResolvers<unknown>();
    const reply = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => reply.promise);
    const relaying = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 1, y: 1, button: "left" }, 1000);
    await Condition.waitAsync(() => harness.contents.debugger.methods().includes(OpenWebViewTests.MOUSE));
    for (const order of [harness.pressOrder, unbound.pressOrder])
      order.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => answer.promise);
    unbound.open.deliverPress(OpenWebViewTests.press("mouseDown"));
    const isHeld = harness.contents.prevent("before-mouse-event", { type: "mouseUp", button: "left", clickCount: 1, x: 1, y: 1, globalX: 1, globalY: 1 });
    reply.resolve({});
    await relaying;

    Assert.areEqual("0,false", [unbound.contents.mouseEvents.length, isHeld].join(","));
  }

  @TestMethod
  @TestData("held", "agents")
  @TestData("agents", "held")
  @TestData("held", "persons")
  @TestData("persons", "held")
  @TestData("held", "windows")
  @TestData("windows", "held")
  @TestData("windows", "agents")
  @TestData("agents", "windows")
  @TestData("windows", "persons")
  @TestData("persons", "windows")
  @TestData("agents", "persons")
  @TestData("persons", "agents")
  public async tellsEachOfTwoMouseEventsApartInWhicheverOrderTheyCome(first: string, second: string): Promise<void> {
    const outcomes: string[] = [];
    for (const type of ["mouseDown", "mouseUp", "mouseMove"] as const)
      for (const hasMoved of [false, true])
        for (const [frameX, shift] of [[0, 0], [30, 0], [0, 12]] as const) {
          const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
          const crossing = new MouseCrossing(harness, type, hasMoved, frameX, shift);
          const kinds = [first, second].filter(t => t !== "windows" || type !== "mouseMove");
          await crossing.sendAsync(kinds);
          const wrong = kinds.filter(t => crossing.isDropped(t) !== (t === "held" && hasMoved && type !== "mouseUp"));
          if (wrong.length > 0)
            outcomes.push(`${type} ${hasMoved ? "moved" : "still"} ${frameX} ${shift}: ${wrong.join("+")}`);
        }

    Assert.areEqual(String.empty, outcomes.join(", "));
  }

  @TestMethod
  @TestData("mousePressed", true)
  @TestData("mouseReleased", false)
  public async holdsThePersonsPressBehindTheWindowsWhileAnAgentsOtherInputIsOnItsWay(command: string, isTakenForTheAgents: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const { contents } = harness;
    contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => Promise.withResolvers<unknown>().promise);
    void harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: command, x: 1, y: 2, button: "left" }, 1000);
    await Condition.waitAsync(() => contents.debugger.methods().includes(OpenWebViewTests.MOUSE));
    harness.pressOrder.noteWindow({ type: "mouseUp", button: "left", clickCount: 1, x: 250, y: 160 }, () => Promise.withResolvers<unknown>().promise);
    const press = { type: "mouseDown", clickCount: 1, x: 70, y: 80, globalX: 270, globalY: 180 };

    Assert.areEqual(`${!isTakenForTheAgents},true`, [contents.prevent("before-mouse-event", { ...press, button: "left" }), contents.prevent("before-mouse-event", { ...press, button: "right" })].join(","));
  }

  @TestMethod
  @TestData("mousePressed", "none", "sent")
  @TestData("mouseReleased", "input-event", "sent")
  @TestData("mousePressed", "input-event", "Unavailable")
  @TestData("mousePressed", "did-frame-navigate", "Unavailable")
  @TestData("mousePressed", "timeout", "TimedOut")
  public async givesAnAgentsMouseInputItsTurnAfterWhatWaitsOrTellsItsSenderThatItDidntGoIn(command: string, change: string, expected: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const { contents } = harness;
    const answer = Promise.withResolvers<unknown>();
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "right", clickCount: 1, x: 5, y: 5 }, () => answer.promise);
    const relaying = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: command, x: 1, y: 2, button: "left" }, 1000);
    await OpenWebViewTests.drainAsync();
    const isEarly = contents.debugger.methods().includes(OpenWebViewTests.MOUSE);
    if (change === "timeout")
      harness.waits.elapse(1000);
    else if (change !== "none")
      OpenWebViewTests.changePage(contents, change);
    await OpenWebViewTests.drainAsync();
    answer.resolve([]);
    const { failure } = await relaying;
    await OpenWebViewTests.drainAsync();
    const isSent = contents.debugger.methods().includes(OpenWebViewTests.MOUSE);

    Assert.areEqual(`false|${expected}|${expected === "sent"}`, [isEarly, failure?.kind ?? "sent", isSent].join("|"));
  }

  @TestMethod
  public async holdsThePersonsPressBehindOneOfTheWindowsButNotAnAgentsAndCountsItOnceWhenItGoesOn(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    harness.contents.onMouseEvent = event => void harness.contents.prevent("before-mouse-event", event);
    const answer = Promise.withResolvers<unknown>();
    const up = { type: "mouseUp", button: "left", clickCount: 1, x: 70, y: 80, globalX: 270, globalY: 180 };

    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => answer.promise);
    const isEnterHeld = harness.contents.prevent("before-mouse-event", { type: "mouseEnter", x: 70, y: 80 });
    const isHeld = harness.contents.prevent("before-mouse-event", up);
    harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));
    await OpenWebViewTests.drainAsync();
    const isHeldAfter = harness.contents.prevent("before-mouse-event", up);
    harness.time = 100;
    const windows = [await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/a"), await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/b")];

    Assert.areEqual("false,true,false|mouseDown 50,60,mouseUp 70,80|true,false", [[isEnterHeld, isHeld, isHeldAfter].join(","),
      harness.contents.mouseEvents.map(t => `${t.type} ${t.x},${t.y}`).join(","), windows.join(",")].join("|"));
  }

  @TestMethod
  @TestData("mouseDown")
  @TestData("mouseUp")
  public async givesThePageThePersonsNextInputThoughItComesBeforeTheHeldOneSentJustBefore(type: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    const answer = Promise.withResolvers<unknown>();
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => answer.promise);
    OpenWebViewTests.holdDrag(contents);
    answer.resolve([{ id: contents.id, x: 200, y: 100 }]);
    await Condition.waitAsync(() => contents.mouseEvents.length === 3);
    await OpenWebViewTests.drainAsync();
    const next = contents.prevent("before-mouse-event", { type, button: "left", clickCount: 1, x: 10, y: 20, globalX: 210, globalY: 120 });
    const sent = contents.mouseEvents.map(t => contents.prevent("before-mouse-event", { type: t.type, x: t.x, y: t.y, globalX: 200 + t.x, globalY: 100 + t.y }));

    Assert.areEqual("false|false,false,false", [next, sent.join(",")].join("|"));
  }

  @TestMethod
  public async givesThePageThePersonsNextInputThoughItComesBeforeThePressTheWindowSentOn(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160, globalX: 750, globalY: 660 }, () => Promise.withResolvers<unknown>().promise);
    harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));
    await OpenWebViewTests.drainAsync();
    const next = contents.prevent("before-mouse-event", { type: "mouseDown", button: "left", clickCount: 1, x: 10, y: 20, globalX: 710, globalY: 620 });
    const sent = contents.prevent("before-mouse-event", { type: "mouseDown", button: "left", clickCount: 1, x: 50, y: 60, globalX: 750, globalY: 660 });

    Assert.areEqual("false,false", [next, sent].join(","));
  }

  @TestMethod
  @TestData(true, 0.5, -25, "true,false,false|mouseDown 50,60 250,160,mouseDown 50,60 250,160,mouseUp 50,60 250,160")
  @TestData(true, 1, 40, "false,false|mouseDown 50,60 250,160,mouseUp 50,60 250,160")
  @TestData(false, 1, -250, "false,false|mouseDown 50,60 250,160,mouseUp 50,60 250,160")
  public async givesThePageWhatItSentThoughTheEngineNamesAnotherPlaceAndSendsNothingWithoutEnd(isEnded: boolean, scale: number, shift: number, expected: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    const dropped: boolean[] = [];
    contents.isMouseEnded = isEnded;
    contents.onMouseEvent = ({ type, button, x, y }) => {
      if (dropped.length < 10)
        dropped.push(contents.prevent("before-mouse-event", { type, button, clickCount: 1, x: x * scale, y: y * scale, globalX: 200 + x + shift, globalY: 100 + y }));
    };
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => Promise.withResolvers<unknown>().promise);
    contents.prevent("before-mouse-event", { type: "mouseUp", button: "left", clickCount: 1, x: 50 * scale, y: 60 * scale, globalX: 250, globalY: 160 });
    harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(expected, [dropped.join(","), contents.mouseEvents.map(t => `${t.type} ${t.x},${t.y} ${t.globalX},${t.globalY}`).join(",")].join("|"));
  }

  @TestMethod
  @TestData("still", "false,false,false", 200, 0)
  @TestData("moved", "true,true,true", 230, 0)
  @TestData("frame that is still", "false,false,false", 170, 30)
  @TestData("frame that moved", "true,true,true", 190, 30)
  public async givesThePageAHeldClickOnlyWhereThePersonMadeIt(_case: string, expected: string, viewX: number, frameX: number): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    const answer = Promise.withResolvers<unknown>();
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => answer.promise);
    OpenWebViewTests.holdDrag(contents);
    answer.resolve([{ id: contents.id, x: viewX, y: 100 }]);
    await Condition.waitAsync(() => contents.mouseEvents.length === 3);
    const dropped = contents.mouseEvents.map(t => contents.prevent("before-mouse-event", { type: t.type, x: t.x - frameX, y: t.y }));

    Assert.areEqual(expected, dropped.join(","));
  }

  @TestMethod
  @TestData(false, "true,true,true")
  @TestData(true, "true")
  public async dropsTheReleaseAndTheDragOfAHeldPressItDroppedThoughTheViewIsBackByThen(comesAtOnce: boolean, expected: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    const dropped: boolean[] = [];
    const come = (event: IWebViewMouseEvent): void => void dropped.push(contents.prevent("before-mouse-event", { type: event.type, x: dropped.length === 0 ? 40 : 70, y: 80 }));
    if (comesAtOnce)
      contents.onMouseEvent = come;
    const answer = Promise.withResolvers<unknown>();
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => answer.promise);
    OpenWebViewTests.holdDrag(contents);
    answer.resolve([{ id: contents.id, x: 200, y: 100 }]);
    await Condition.waitAsync(() => contents.mouseEvents.length === (comesAtOnce ? 1 : 3));
    if (!comesAtOnce)
      contents.mouseEvents.forEach(come);

    Assert.areEqual(expected, dropped.join(","));
  }

  @TestMethod
  @TestData("did-frame-navigate")
  @TestData("input-event")
  public async dropsAHeldClickOnceItsPageShowsAnotherDocumentOrScrolledAlsoOneOnItsWay(event: string): Promise<void> {
    const waiting = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const sent = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    for (const harness of [waiting, sent]) {
      const answer = Promise.withResolvers<unknown>();
      harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => answer.promise);
      OpenWebViewTests.holdDrag(harness.contents);
      if (harness === waiting)
        OpenWebViewTests.changePage(harness.contents, event);
      answer.resolve([{ id: harness.contents.id, x: 200, y: 100 }]);
    }
    await Condition.waitAsync(() => sent.contents.mouseEvents.length === 3);
    OpenWebViewTests.changePage(sent.contents, event);
    const dropped = sent.contents.mouseEvents.map(t => sent.contents.prevent("before-mouse-event", t));

    Assert.areEqual("0|true,true,true", [waiting.contents.mouseEvents.length, dropped.join(",")].join("|"));
  }

  @TestMethod
  @TestData("did-frame-navigate")
  @TestData("input-event")
  public async dropsAPressTheWindowSendsOnOnceItsReleaseWasDroppedAsThePageShowsAnotherDocumentOrScrolled(event: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => Promise.withResolvers<unknown>().promise);
    const held = [OpenWebViewTests.holdUp(contents)];
    OpenWebViewTests.changePage(contents, event);
    held.push(OpenWebViewTests.holdUp(contents));
    harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));

    Assert.areEqual("true,true|0", [held.join(","), contents.mouseEvents.length].join("|"));
  }

  @TestMethod
  public async dropsAPressTheWindowSendsOnWhenItsReleaseShowsThatTheViewMovedInBetween(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    const dropped: boolean[] = [];
    contents.onMouseEvent = event => void dropped.push(contents.prevent("before-mouse-event", event));
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 270, y: 160 }, () => Promise.withResolvers<unknown>().promise);
    OpenWebViewTests.holdUp(contents);
    harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));

    Assert.areEqual("true|mouseDown 50,60", [dropped.join(","), contents.mouseEvents.map(t => `${t.type} ${t.x},${t.y}`).join(",")].join("|"));
  }

  @TestMethod
  public async givesThePageTheReleaseOfAPressItHasThoughItScrolledAndItsViewMoved(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    const dropped: boolean[] = [];
    contents.onMouseEvent = event => void dropped.push(contents.prevent("before-mouse-event", event));
    const answer = Promise.withResolvers<unknown>();
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => Promise.withResolvers<unknown>().promise);
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "right", clickCount: 1, x: 5, y: 5 }, () => answer.promise);
    OpenWebViewTests.holdUp(contents);
    harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));
    OpenWebViewTests.changePage(contents, "input-event");
    answer.resolve([{ id: contents.id, x: 230, y: 100 }]);
    await Condition.waitAsync(() => dropped.length === 2);

    Assert.areEqual("false,false|mouseDown 50,60,mouseUp 40,80", [dropped.join(","), contents.mouseEvents.map(t => `${t.type} ${t.x},${t.y}`).join(",")].join("|"));
  }

  @TestMethod
  public async takesAPressForThePersonsOwnOnceTheHeldOneSentBeforeItEndedWithoutComingBack(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const { contents } = harness;
    contents.isMouseEnded = true;
    const answer = Promise.withResolvers<unknown>();
    harness.pressOrder.noteWindow({ type: "mouseDown", button: "left", clickCount: 1, x: 250, y: 160 }, () => answer.promise);
    OpenWebViewTests.holdDrag(contents);
    answer.resolve([{ id: contents.id, x: 200, y: 100 }]);
    await Condition.waitAsync(() => contents.mouseEvents.length === 3);
    await Promise.resolve();

    Assert.isFalse(contents.prevent("before-mouse-event", { type: "mouseDown", button: "left", clickCount: 1, x: 10, y: 20, globalX: 210, globalY: 120 }));
  }

  @TestMethod
  public async asksTheWindowToRefocusTheViewOnlyWhenThePressItSentLeftTheKeyboardOnTheWindowsOwnPage(): Promise<void> {
    const routed = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const caught = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const barriers: (() => void)[] = [];
    for (const harness of [routed, caught]) {
      harness.contents.onIsolated = () => new Promise(resolve => barriers.push(() => resolve(0)));
      harness.contents.isKeyboardOnHostValue = harness === caught;
      harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));
      harness.open.deliverPress(OpenWebViewTests.press("mouseUp"));
    }

    await Condition.waitAsync(() => barriers.length === 2);
    const beforeRenderer = [barriers.length, caught.inputs.filter(t => t === "Refocus").length];
    barriers.splice(0).forEach(t => t());
    await Condition.waitAsync(() => caught.inputs.includes("Refocus"));

    Assert.areEqual("2,0|0|1", [beforeRenderer.join(","), routed.inputs.filter(t => t === "Refocus").length, caught.inputs.filter(t => t === "Refocus").length].join("|"));
  }

  @TestMethod
  public async asksNoRefocusForAPressWhoseViewWasLeftBeforeItsRendererAnswered(): Promise<void> {
    const left = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const kept = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const barriers: (() => void)[] = [];
    for (const harness of [left, kept]) {
      harness.contents.onIsolated = () => new Promise(resolve => barriers.push(() => resolve(0)));
      harness.contents.isKeyboardOnHostValue = true;
      harness.open.deliverPress(OpenWebViewTests.press("mouseDown"));
      harness.open.deliverPress(OpenWebViewTests.press("mouseUp"));
    }

    await Condition.waitAsync(() => barriers.length === 2);
    left.open.close();
    barriers.splice(0).forEach(t => t());
    await Condition.waitAsync(() => kept.inputs.includes("Refocus"));

    Assert.areEqual(0, left.inputs.filter(t => t === "Refocus").length);
  }

  @TestMethod
  public async asksTheWindowToRefocusTheViewWhenThePressThePageGotEndsWithTheKeyboardOnTheWindowsOwnPage(): Promise<void> {
    const moved = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const kept = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    kept.contents.isKeyboardOnHostValue = true;

    for (const harness of [moved, kept]) {
      harness.contents.inputInPage("mouseDown");
      harness.contents.inputInPage("mouseUp");
    }
    await Condition.waitAsync(() => kept.inputs.includes("Refocus"));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("0|1|1,1", [moved.inputs.filter(t => t === "Refocus").length, kept.inputs.filter(t => t === "Refocus").length,
      [moved, kept].map(t => t.contents.isolated.filter(u => u === "main 0").length).join(",")].join("|"));
  }

  @TestMethod
  public async asksOneRefocusForAReleaseItSentThatThePageAlsoReports(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    harness.contents.isKeyboardOnHostValue = true;

    harness.open.deliverPress(OpenWebViewTests.press("mouseUp"));
    harness.contents.inputInPage("mouseUp");
    await Condition.waitAsync(() => harness.inputs.includes("Refocus"));
    await OpenWebViewTests.drainAsync();
    harness.contents.inputInPage("mouseUp");
    await Condition.waitAsync(() => harness.inputs.filter(t => t === "Refocus").length === 2);

    Assert.areEqual(2, harness.contents.isolated.filter(t => t === "main 0").length);
  }

  @TestMethod
  public async asksNoRefocusForTheReleaseOfAClickItRelaysButOneForThePersonsReleaseAfterIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.contents.isKeyboardOnHostValue = true;
    const reported: string[] = ["mouseDown", "mouseUp"];
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => {
      harness.contents.emit("input-event", {}, { type: reported.shift() });
      return Promise.resolve({});
    });

    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 1000);
    await harness.open.sendAsync(2, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 4, y: 5 }, 1000);
    await OpenWebViewTests.drainAsync();
    const afterRelay = harness.inputs.filter(t => t === "Refocus").length;
    harness.contents.inputInPage("mouseDown");
    harness.contents.inputInPage("mouseUp");
    await Condition.waitAsync(() => harness.inputs.includes("Refocus"));

    Assert.areEqual("0|1", [afterRelay, harness.inputs.filter(t => t === "Refocus").length].join("|"));
  }

  @TestMethod
  public async asksARefocusForTheNewPagesReleaseWhileTheReplacedPagesCheckStillWaits(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const old = harness.contents;
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const oldBarrier = Promise.withResolvers<unknown>();
    old.onIsolated = () => oldBarrier.promise;
    old.isKeyboardOnHostValue = true;
    fresh.isKeyboardOnHostValue = true;

    old.inputInPage("mouseUp");
    await Condition.waitAsync(() => old.isolated.includes("main 0"));
    old.destroyed = true;
    old.emit("destroyed");
    await harness.open.bindAsync(fresh);
    fresh.inputInPage("mouseUp");
    await Condition.waitAsync(() => harness.inputs.includes("Refocus"));
    oldBarrier.resolve(0);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1|1", [fresh.isolated.filter(t => t === "main 0").length, harness.inputs.filter(t => t === "Refocus").length].join("|"));
  }

  @TestMethod
  public async opensAnAddressWithALoginInAnAppWithoutAgentsAndTellsNobodyTheLogin(): Promise<void> {
    const harness = await OpenWebViewTests.createUnlimitedHarness().startAsync();
    const [whole, shown] = ["https://person:word@example.com/page", "https://example.com/page"];

    const typed = await harness.open.navigateAsync(whole, false, undefined, true, false, true);
    harness.contents.show(shown);
    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: whole });
    const isPrevented = harness.contents.navigateFrame(shown, true, new FakeWebViewFrame(1, "https://example.com"));
    const isAnswered = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: shown, resourceType: "mainFrame" });

    Assert.areEqual("Started,false,true", [String(typed?.["kind"]), isPrevented, isAnswered].join(","));
    Assert.isTrue(harness.contents.calls.includes(`load ${whole}`), harness.contents.calls.join());
    Assert.isTrue(harness.describe().includes(`LinkPressed {"address":"${shown}"}`), harness.describe());
    Assert.isFalse(harness.describe().includes("word"), harness.describe());
  }

  @TestMethod
  @TestData("a site that asks for a sign-in", 401, "true,true,false")
  @TestData("a proxy that asks for a sign-in", 407, "true,true,false")
  @TestData("a page", 200, "true,false,false")
  public async takesTheSignedAnswerToThePageThatAskedForASignIn(_name: string, statusCode: number, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.createUnlimitedHarness().startAsync();
    const page = { id: 1, url: "http://nas/", resourceType: "mainFrame", ip: "192.168.1.20" };
    await harness.open.navigateAsync(page.url, false, undefined, true, false, true);
    await OpenWebViewTests.allowsAsync(harness.open, page);

    const first = await harness.open.allowsResponseAsync({ ...page, statusCode });
    const signed = await harness.open.allowsResponseAsync({ ...page, statusCode: 200 });
    harness.open.noteRequestEnd(page.id, false);
    const afterEnd = await harness.open.allowsResponseAsync({ ...page, statusCode: 200 });

    Assert.areEqual(expected, [first, signed, afterEnd].join(","));
  }

  @TestMethod
  @TestData(0, 1)
  @TestData(1, 0)
  public async opensEachOfTwoWaitingViewsWithTheLoginItWasAskedWith(first: number, second: number): Promise<void> {
    const harnesses = [OpenWebViewTests.createUnlimitedHarness(), OpenWebViewTests.createUnlimitedHarness()];
    const shown = "https://example.com/page";
    const asked = ["first", "second"].map(t => `https://${t}:word@example.com/page`);
    const answers = harnesses.map((t, i) => t.open.navigateAsync(asked[i] ?? String.empty, false, undefined, true, false, true));

    await harnesses[first]?.startAsync();
    await harnesses[second]?.startAsync();
    await Promise.all(answers);
    const loads = harnesses.map(t => t.contents.calls.filter(u => u.startsWith("load https:")).join());
    await harnesses[0]?.open.navigateAsync(shown, false, undefined, true, false, true);

    Assert.areEqual(asked.map(t => `load ${t}`).join("|"), loads.join("|"));
    Assert.areEqual(`load ${shown}`, harnesses[0]?.contents.calls.at(-1));
  }

  @TestMethod
  public async opensAnAddressWithALoginOverTheKeptPagesAndSignsInOnlyThere(): Promise<void> {
    const saved = new WebViewSavedSession(new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: "saved" }], 0), null);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", saved, true, true, new SiteGate(), true, () => Promise.resolve());
    harness.open.setAllowedOrigins([], true);
    void harness.open.navigateAsync("https://example.com/a", true);
    const answer = harness.open.navigateAsync("https://person:word@example.com/b", false, undefined, true, false, true);

    await harness.startAsync();
    await answer;
    await Condition.waitAsync(() => harness.contents.calls.some(t => t.startsWith("restore")));

    Assert.isTrue(harness.contents.calls.includes("restore 1 https://example.com/a saved https://person:word@example.com/b "), harness.contents.calls.join());
    Assert.isFalse(harness.describe().includes("word"), harness.describe());
  }

  @TestMethod
  public async refusesOnlyAnAddressWithALoginWhenTheEngineTakesNone(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(), true, () => Promise.resolve(), false).startAsync();
    harness.open.setAllowedOrigins([], true);

    const refused = await harness.open.navigateAsync("https://person:word@example.com/page", false, undefined, true, false, true);
    const opened = await harness.open.navigateAsync("https://example.com/page", false, undefined, true, false, true);

    Assert.areEqual("Refused,Started", [refused, opened].map(t => String(t?.["kind"])).join(","));
    Assert.areEqual("load https://example.com/page", harness.contents.calls.filter(t => t.startsWith("load https:")).join(","));
  }

  @TestMethod
  public async refusesAnAddressWithALoginInAnAppWithAgents(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    harness.open.setAllowedOrigins([], true);

    const answer = await harness.open.navigateAsync("https://person:word@example.com/page", false, undefined, true, false, true);

    Assert.areEqual("Refused", answer?.["kind"]);
  }

  @TestMethod
  public async reportsOnlyThePressedAddressOnceWithoutWaitingForThePageOrFollowingItsRedirect(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    harness.open.setAllowedOrigins(["https://example.com"], true);
    const url = "https://example.com/go";
    const redirectURL = "https://example.com/landing";
    const main = new FakeWebViewFrame(1, "https://example.com");
    const page = { id: 1, url, resourceType: "mainFrame" };
    harness.events.length = 0;

    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: url });
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    harness.open.noteRedirect({ id: page.id, url, redirectURL });
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { ...page, url: redirectURL }));
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));

    Assert.areEqual(`LinkPressed {"address":"${url}"}`, harness.describe());
  }

  @TestMethod
  @TestData("mouseDown", "", "")
  @TestData("touchStart", "", "touchEnd")
  @TestData("rawKeyDown", "a", "")
  public async tellsThePersonsFirstInputInEachPageOnceWithTheOriginOfThePage(type: string, key: string, end: string): Promise<void> {
    const harness = await OpenWebViewTests.showUsedAsync();
    const press = (): void => {
      harness.contents.inputInPage(type, key);
      if (end.length > 0)
        harness.contents.inputInPage(end);
    };

    press();
    press();
    harness.contents.emit("did-navigate-in-page", {}, "https://example.com/a#part", true, 1, 1);
    press();
    const first = OpenWebViewTests.uses(harness);
    harness.contents.url = "https://pending.example/";
    harness.contents.emit("did-navigate", {}, "https://sub.example.net:8443/b?c=1");
    const loaded = OpenWebViewTests.uses(harness);
    press();
    harness.contents.url = "https://example.org./c";
    harness.contents.emit("did-navigate", {});
    press();

    Assert.areEqual("https://example.com", first);
    Assert.areEqual(first, loaded);
    Assert.areEqual("https://example.com,https://sub.example.net:8443,https://example.org.", OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async keepsAPageSilentUntilThePersonPressesOnItsSiteAlsoWhenItsModuleIsToldNoUse(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const silent: boolean[] = [harness.contents.isMuted];
    const show = (url: string): void => {
      harness.contents.show(url);
      silent.push(harness.contents.isMuted);
    };

    harness.contents.inputInPage("mouseDown");
    silent.push(harness.contents.isMuted);
    show("https://www.example.com/next");
    show("https://example.org/");
    show("https://example.com/back");
    harness.contents.inputInPage("mouseDown");
    show("https://example.com/again");
    show("file:///a.html");
    harness.contents.inputInPage("rawKeyDown", "a");
    silent.push(harness.contents.isMuted);
    show("file:///b.html");

    Assert.areEqual("true,false,false,true,false,false,true,false,true", silent.join(","));
    Assert.areEqual(String.empty, OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async letsAPageWhoseConnectionBrokeOffBeHeardAtThePersonsPressWithoutTellingItButNoSiteThatOnlyFailedToLoad(): Promise<void> {
    const harness = await OpenWebViewTests.showUsedAsync();
    const silent: boolean[] = [];
    const press = (): void => {
      harness.contents.inputInPage("mouseDown");
      silent.push(harness.contents.isMuted);
    };

    harness.contents.show("https://example.net/player");
    harness.contents.emit("did-fail-load", {}, -354, "ERR_CONTENT_LENGTH_MISMATCH", "https://example.net/player", true);
    silent.push(harness.contents.isMuted);
    press();
    harness.contents.show("https://example.net/next");
    silent.push(harness.contents.isMuted);
    harness.contents.show("https://example.org/a");
    harness.contents.showError("https://sub.example.com/failed");
    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://sub.example.com/failed", true);
    press();
    harness.contents.show("https://sub.example.com/failed");
    silent.push(harness.contents.isMuted);

    Assert.areEqual("true,false,false,true,true", silent.join(","));
    Assert.areEqual(String.empty, OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async keepsAPageSilentAfterARelayedClickUntilThePersonsOwn(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    harness.contents.debugger.replies.set("Input.dispatchMouseEvent", () => {
      harness.contents.inputInPage("mouseDown");
      return Promise.resolve({});
    });

    await harness.open.sendAsync(1, "Input.dispatchMouseEvent", { type: "mousePressed", x: 1, y: 1, button: "left", clickCount: 1 }, 1000);
    const relayed = harness.contents.isMuted;
    harness.contents.inputInPage("mouseDown");

    Assert.areEqual("true,false", [relayed, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public async tellsNoUseForARelayedTapOrATouchThatScrollsOrIsCancelledOrOutlivesItsPageButForALaterTap(): Promise<void> {
    const harness = await OpenWebViewTests.showUsedAsync();
    harness.contents.debugger.replies.set("Input.dispatchTouchEvent", () => {
      harness.contents.inputInPage("touchStart");
      harness.contents.inputInPage("touchEnd");
      return Promise.resolve({});
    });

    await harness.open.sendAsync(1, "Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 1, y: 1 }] }, 1000);
    harness.contents.inputInPage("touchStart");
    const started = OpenWebViewTests.uses(harness);
    harness.contents.inputInPage("gestureScrollBegin");
    harness.contents.inputInPage("touchEnd");
    harness.contents.inputInPage("touchStart");
    harness.contents.inputInPage("touchCancel");
    harness.contents.inputInPage("touchEnd");
    harness.contents.inputInPage("touchStart");
    harness.contents.inputInPage("gesturePinchBegin");
    harness.contents.inputInPage("touchEnd");
    harness.contents.inputInPage("touchEnd");
    const none = OpenWebViewTests.uses(harness);
    harness.contents.inputInPage("touchStart");
    harness.contents.show("https://example.org/next");
    harness.contents.inputInPage("touchEnd");
    const outlived = OpenWebViewTests.uses(harness);
    harness.contents.inputInPage("touchStart");
    harness.contents.inputInPage("touchEnd");

    Assert.areEqual(String.empty, [started, none, outlived].join(""));
    Assert.areEqual("https://example.org", OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async tellsNoUseForATapThatEndsWhileRelayedInputIsOnItsWayButForALaterTap(): Promise<void> {
    const harness = await OpenWebViewTests.showUsedAsync();
    harness.contents.debugger.replies.set("Input.dispatchKeyEvent", () => {
      harness.contents.inputInPage("touchEnd");
      harness.contents.inputInPage("rawKeyDown", "b");
      return Promise.resolve({});
    });

    harness.contents.inputInPage("touchStart");
    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "b" }, 1000);
    const during = OpenWebViewTests.uses(harness);
    harness.contents.inputInPage("touchStart");
    harness.contents.inputInPage("touchEnd");

    Assert.areEqual(String.empty, during);
    Assert.areEqual("https://example.com", OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async tellsNoUseInAReplacementGuestForATouchThatStartedInTheGuestBeforeButForATapInIt(): Promise<void> {
    const harness = await OpenWebViewTests.showUsedAsync();
    const next = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);
    next.contents.url = "https://example.org/shown";

    harness.contents.inputInPage("touchStart");
    await harness.open.bindAsync(next.contents);
    next.contents.inputInPage("touchEnd");
    const stray = OpenWebViewTests.uses(harness);
    next.contents.inputInPage("touchStart");
    next.contents.inputInPage("touchEnd");

    Assert.areEqual(String.empty, stray);
    Assert.areEqual("https://example.org", OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async tellsNoUseForKeysThatDoNothingAHeldKeyRelayedInputOrAModuleThatDoesNotAskForIt(): Promise<void> {
    const harness = await OpenWebViewTests.showUsedAsync();
    const other = await OpenWebViewTests.showAsync();

    other.contents.inputInPage("mouseDown");
    harness.contents.inputInPage("rawKeyDown", "Escape");
    harness.contents.inputInPage("rawKeyDown", "Shift");
    harness.contents.inputInPage("mouseUp");
    harness.contents.inputInPage("mouseMove");
    harness.contents.inputInPage("mouseWheel");
    harness.contents.emit("before-input-event", new FakePreventableEvent(), { type: "keyDown", key: "a", code: "KeyA", isAutoRepeat: true, control: false, meta: false, alt: false, shift: false });
    harness.contents.debugger.replies.set("Input.dispatchKeyEvent", () => {
      harness.contents.inputInPage("rawKeyDown", "b");
      return Promise.resolve({});
    });
    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "rawKeyDown", key: "b" }, 1000);

    Assert.areEqual(String.empty, OpenWebViewTests.uses(harness));
    Assert.areEqual(String.empty, OpenWebViewTests.uses(other));
    harness.contents.inputInPage("mouseDown");
    Assert.areEqual("https://example.com", OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async tellsNoUseOfAPageThatIsNotASitesOrFailedToLoadOrStopped(): Promise<void> {
    const harness = await OpenWebViewTests.showUsedAsync();

    harness.contents.show("about:blank");
    harness.contents.inputInPage("mouseDown");
    harness.contents.show("https://example.com/b");
    harness.contents.showError("https://example.org/failed");
    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.org/failed", true);
    harness.contents.inputInPage("mouseDown");
    harness.contents.show("https://example.com/c");
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    harness.contents.inputInPage("mouseDown");

    Assert.areEqual(String.empty, OpenWebViewTests.uses(harness));
  }

  @TestMethod
  public async ignoresAnUnmatchedOrExpiredLinkAndAFrameOfAnotherSite(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const url = "https://example.com/go";
    const main = new FakeWebViewFrame(1, "https://example.com");
    const child = new FakeWebViewFrame(2, "https://other.example.net", main);
    const report = (): void => harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: url });
    harness.open.setAllowedOrigins([main.origin, child.origin], true);

    report();
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "another", payload: url });
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: false });
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    report();
    Assert.isFalse(harness.contents.navigateFrame(main.origin, true, main));
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    report();
    Assert.isFalse(harness.contents.navigateFrame(url, true));
    report();
    Assert.isFalse(harness.contents.navigateFrame(url, true, main, null));
    report();
    Assert.isFalse(harness.contents.navigateFrame(url, false, child));
    Assert.isFalse(harness.contents.navigateFrame(url, true, main, child));
    report();
    harness.time = 5001;
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    report();
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));

    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  public async dropsThePressedLinkOnTheNextPressOrDocumentOrMainFrameFragmentChange(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const main = new FakeWebViewFrame(1, "https://example.com");
    const url = "https://example.com/a#section";
    harness.open.setAllowedOrigins([main.origin], true);
    const press = (): void => {
      harness.contents.inputInPage("mouseDown");
      harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: url });
    };
    const follow = (): void => {
      Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    };

    press();
    harness.contents.inputInPage("mouseDown");
    follow();
    press();
    harness.contents.show("https://example.com/next");
    follow();
    press();
    harness.contents.emit("did-navigate-in-page", {}, url, true, 1, 1);
    follow();
    Assert.isFalse(harness.describe().includes("LinkPressed"), harness.describe());

    press();
    harness.contents.emit("did-navigate-in-page", {}, "https://example.com/next", true, 1, 1);
    harness.contents.emit("did-navigate-in-page", {}, url, false, 1, 2);
    follow();
    Assert.isTrue(harness.describe().endsWith(`LinkPressed {"address":"${url}"}`), harness.describe());
  }

  @TestMethod
  public async reportsAPressedLinkOnceInAViewThatKeepsToItsOriginsAndARefusedOneOnlyAsRefused(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const main = new FakeWebViewFrame(1, "https://example.com");
    const url = "https://example.com/go";
    const elsewhere = "https://other.example.net/link";
    const press = (address: string): void => {
      harness.contents.inputInPage("mouseDown");
      harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: address });
    };
    harness.open.setAllowedOrigins([main.origin]);

    press(url);
    harness.open.setAllowedOrigins([main.origin, "https://example.org"]);
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    Assert.areEqual(`LinkPressed {"address":"${url}"}`, harness.describe());
    harness.events.length = 0;
    press(elsewhere);
    await OpenWebViewTests.isRefusedFromPressAsync(harness, elsewhere);

    Assert.isTrue(harness.describe().startsWith("NavigationRefused "), harness.describe());
    Assert.isFalse(harness.describe().includes("|") || harness.describe().includes("LinkPressed"), harness.describe());
  }

  @TestMethod
  public async dropsThePressedLinkWhenControlChangesEvenIfTheViewIsPublicAgain(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const main = new FakeWebViewFrame(1, "https://example.com");
    const url = "https://example.com/go";
    const origins = [main.origin];
    harness.open.setAllowedOrigins(origins, true);
    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: url });

    harness.open.setAllowedOrigins(origins);
    harness.open.setAllowedOrigins(origins, true);
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));
    harness.open.setAllowedOrigins(origins);
    harness.contents.inputInPage("mouseDown");
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: url });
    harness.open.setAllowedOrigins(origins, true);
    Assert.isFalse(harness.contents.navigateFrame(url, true, main));

    Assert.areEqual(String.empty, harness.describe());
  }

  @TestMethod
  public async marksARefusedPageNavigationAsFromPressOnlyWhenThePageRecordsThePersonsClickOnThatLinkAfterTheirOwnPress(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.contents.onLink = code => Promise.resolve(code.includes("https://other.example.net/link"));

    const withoutPress = await OpenWebViewTests.isRefusedFromPressAsync(harness, "https://other.example.net/link");
    harness.contents.inputInPage("mouseDown");
    const script = await OpenWebViewTests.isRefusedFromPressAsync(harness, "https://other.example.net/script");
    const link = await OpenWebViewTests.isRefusedFromPressAsync(harness, "https://other.example.net/link");
    harness.time = 5001;
    const late = await OpenWebViewTests.isRefusedFromPressAsync(harness, "https://other.example.net/link");

    Assert.areEqual("false,false,true,false", [withoutPress, script, link, late].join(","));
    Assert.areEqual(JSON.stringify([
      "globalThis.noldovaTakeLink?.(\"https://other.example.net/script\") === true",
      "globalThis.noldovaTakeLink?.(\"https://other.example.net/link\") === true"
    ]), JSON.stringify(harness.contents.links));
  }

  @TestMethod
  public async opensOneAppForOnePressOfThePersonInThePageItself(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, openedApps } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");

    contents.inputInPage("mouseDown");
    Assert.isTrue(contents.navigateFrame("mailto:ada@example.com", true, main));
    contents.navigateFrame("tel:+15550100", true, main);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("mailto:ada@example.com", openedApps.join("|"));
    Assert.areEqual("NavigationRefused {\"address\":\"tel:+15550100\",\"origin\":\"null\",\"isRedirect\":false,\"fromPress\":false}", harness.describe());
    harness.time += 100;
    contents.inputInPage("mouseDown");
    contents.navigateFrame("tel:+15550100", true, main);
    await OpenWebViewTests.drainAsync();
    Assert.areEqual("mailto:ada@example.com|tel:+15550100", openedApps.join("|"));
  }

  @TestMethod
  @TestData("no press")
  @TestData("an old press")
  @TestData("another frame's navigation")
  @TestData("an unknown frame's navigation")
  @TestData("an agent's press")
  @TestData("an agent's control")
  @TestData("a page without a site")
  @TestData("a refused kind")
  @TestData("a frame")
  public async opensNoAppFor(way: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    const inner = new FakeWebViewFrame(2, "https://frame.test", main);
    if (way === "a page without a site")
      contents.origin = "null";
    if (way !== "no press")
      contents.inputInPage("mouseDown");
    if (way === "an old press")
      harness.time += 5001;
    if (way === "an agent's control")
      await open.setControlledAsync(true);
    if (way === "an agent's press")
      await open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter" }, 1000);
    harness.events.length = 0;

    const initiator = way === "another frame's navigation" ? inner : way === "an unknown frame's navigation" ? null : main;
    const address = way === "a refused kind" ? "file:///etc/hosts" : "mailto:ada@example.com";
    Assert.isTrue(way === "a frame" ? contents.navigateFrame(address, false, inner) : contents.navigateFrame(address, true, main, initiator));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(String.empty, harness.openedApps.join("|"));
    Assert.areEqual(way === "a frame" ? "FrameNavigationRefused" : "NavigationRefused", harness.events.map(t => t.kind).join("|"));
  }

  @TestMethod
  public async opensNoAppForAModuleThatDoesNotAskForIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.origin = "https://example.com";

    harness.contents.inputInPage("mouseDown");
    harness.contents.navigateFrame("mailto:ada@example.com", true, new FakeWebViewFrame(1, "https://example.com"));
    await OpenWebViewTests.drainAsync();

    Assert.isNull(harness.open.appLinks);
    Assert.areEqual("NavigationRefused", harness.events.map(t => t.kind).join("|"));
  }

  @TestMethod
  @TestData("https://example.com/", false, false)
  @TestData("https://example.com/", true, true)
  @TestData("", true, true)
  @TestData("", false, false)
  @TestData("https://frame.test/", false, false)
  public async opensAnAppForANewWindowOnlyWhenThePersonPressedThatLinkInThePageItself(referrer: string, isLink: boolean, opens: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    harness.contents.onLink = () => Promise.resolve(isLink ? true : null);

    harness.contents.inputInPage("mouseDown");
    harness.contents.openWindow("mailto:ada@example.com", referrer);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(opens ? "mailto:ada@example.com" : String.empty, harness.openedApps.join("|"));
    Assert.areEqual(opens ? String.empty : "RequestRefused {\"request\":\"newWindow\",\"origin\":\"https://example.com\"}", harness.describe());
  }

  @TestMethod
  @TestData(true, "", "mailto:ada@example.com")
  @TestData(false, "AppLinkRequested {\"id\":\"1\",\"origin\":\"https://example.com\",\"scheme\":\"mailto\",\"app\":\"Example Meetings\"}", "")
  @TestData(null, "RequestRefused {\"request\":\"newWindow\",\"origin\":\"https://example.com\"}", "")
  public async asksForANewWindowsLinkThatAnotherPressLedTo(isSamePress: boolean | null, told: string, opened: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    harness.contents.onLink = () => Promise.resolve(isSamePress);

    harness.contents.inputInPage("mouseDown");
    harness.contents.openWindow("mailto:ada@example.com", "https://example.com/");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(told, harness.describe());
    Assert.areEqual(opened, harness.openedApps.join("|"));
  }

  @TestMethod
  public async asksForTheAppARedirectOfThePagesOwnNavigationLeadsTo(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    const request = { requestingUrl: "https://example.com/", isMainFrame: true, externalURL: "tel:+15550100" };
    const answers: boolean[] = [];

    contents.inputInPage("mouseDown");
    answers.push(open.followsExternalLink(request));
    contents.navigateFrame("https://example.com/go", true, main, new FakeWebViewFrame(2, "https://frame.test", main));
    answers.push(open.followsExternalLink(request));
    contents.navigateFrame("https://example.com/go", true, main);
    answers.push(open.followsExternalLink({ ...request, isMainFrame: false }), open.followsExternalLink({ requestingUrl: "https://example.com/", isMainFrame: true }),
      open.followsExternalLink(request), open.followsExternalLink(request));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("false,false,false,false,true,false", answers.join(","));
    Assert.areEqual(0, harness.openedApps.length);
    Assert.areEqual("AppLinkRequested {\"id\":\"1\",\"origin\":\"https://example.com\",\"scheme\":\"tel\",\"app\":\"Example Meetings\"}", harness.describe());
  }

  @TestMethod
  @TestData("nothing", true)
  @TestData("another frame's navigation", false)
  @TestData("the app's navigation", false)
  @TestData("the end of the load", false)
  @TestData("the next page", false)
  @TestData("an agent's control", false)
  @TestData("an agent's input", false)
  @TestData("an old press", false)
  public async asksForNoAppByARedirectOnceItsNavigationIsOverAfter(way: string, asks: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    contents.inputInPage("mouseDown");
    contents.navigateFrame("https://example.com/go", true, main);
    await OpenWebViewTests.drainAsync();

    if (way === "another frame's navigation")
      contents.navigateFrame("https://example.com/other", true, main, new FakeWebViewFrame(2, "https://frame.test", main));
    else if (way === "the app's navigation") {
      void open.navigateAsync("https://example.com/typed");
      await OpenWebViewTests.drainAsync();
    }
    else if (way === "the end of the load")
      contents.emit("did-stop-loading");
    else if (way === "the next page") {
      contents.show("https://example.com/go");
      contents.inputInPage("mouseDown");
    }
    else if (way === "an agent's control")
      await open.setControlledAsync(true);
    else if (way === "an agent's input")
      await open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter" }, 1000);
    else if (way === "an old press")
      harness.time += 5001;
    const isFollowed = open.followsExternalLink({ requestingUrl: "https://example.com/", isMainFrame: true, externalURL: "tel:+15550100" });
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(asks, isFollowed);
    Assert.areEqual(asks ? 1 : 0, harness.events.filter(t => t.kind === WebViewEventKind.AppLinkRequested).length);
    Assert.areEqual(0, harness.openedApps.length);
  }

  @TestMethod
  @TestData("that link", true)
  @TestData("that link after another place", true)
  @TestData("another place", false)
  @TestData("another place after that link", false)
  @TestData("another place after that link asked for another app", false)
  @TestData("another place after that link, pressed while an agent had control", false)
  @TestData("another place after that link, pressed before an agent had control", false)
  @TestData("another place while the app is looked up", false)
  @TestData("that link in a page that can't be read", false)
  public async opensAMailLinkAtOnceOnlyWhenThePersonPressed(way: string, opens: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    const page = new FakeLinkPage();
    contents.onLink = code => way === "that link in a page that can't be read" ? Promise.reject(new Error("The page is gone.")) : page.runAsync(code);
    const pressAsync = (isLink: boolean): Promise<void> => {
      harness.time += 100;
      page.time += 100;
      contents.inputInPage("mouseDown");
      if (isLink) {
        page.down();
        page.click("mailto:ada@example.com");
      }
      return OpenWebViewTests.drainAsync();
    };
    const followAsync = (address: string): Promise<void> => {
      contents.navigateFrame(address, true, main);
      return OpenWebViewTests.drainAsync();
    };

    if (way === "that link after another place")
      await pressAsync(false);
    if (way.endsWith("had control")) {
      const isWhile = way.includes("while");
      if (isWhile)
        await harness.open.setControlledAsync(true);
      await pressAsync(true);
      if (!isWhile)
        await harness.open.setControlledAsync(true);
      await harness.open.setControlledAsync(false);
    }
    else if (way.startsWith("another place after that link")) {
      await pressAsync(true);
      await followAsync(way.endsWith("app") ? "meetings:join" : "mailto:ada@example.com");
    }
    if (way === "another place while the app is looked up")
      harness.onFindApp = () => {
        contents.inputInPage("mouseDown");
        return Promise.resolve();
      };
    harness.events.length = 0;
    harness.openedApps.length = 0;
    await pressAsync(way.startsWith("that link") || way === "another place while the app is looked up");
    await followAsync("mailto:ada@example.com");

    Assert.areEqual(opens ? "mailto:ada@example.com" : String.empty, harness.openedApps.join("|"));
    Assert.areEqual(opens ? 0 : 1, harness.events.filter(t => t.kind === WebViewEventKind.AppLinkRequested).length);
  }

  @TestMethod
  @TestData(false, "mailto:ada@example.com")
  @TestData(true, "mailto:ada@example.com")
  @TestData(false, "meetings:join")
  @TestData(true, "meetings:join")
  public async opensAndAsksNothingForALinkWhoseLoadOrPageChangedWhileItsAppWasLookedUp(isRedirect: boolean, address: string): Promise<void> {
    const main = new FakeWebViewFrame(1, "https://example.com");
    const ways = new Map<string, (harness: OpenWebViewHarness) => unknown>([
      ["the person's stop", t => t.open.actAsync(WebViewAction.Stop)],
      ["the app's load", t => t.open.navigateAsync("https://example.com/typed")],
      ["the page's next load", t => t.contents.navigateFrame("https://example.com/other", true, main)],
      ["another frame's load of the page", t => t.contents.navigateFrame("https://example.com/other", true, main, new FakeWebViewFrame(2, "https://frame.test", main))],
      ["the start of a load", t => t.contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false })],
      ["the next page", t => t.contents.show("https://example.com/next")],
      ["an agent's control", t => t.open.setControlledAsync(true)],
      ["an agent's input", t => t.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter" }, 1000)],
      ["a crash", t => t.contents.emit("render-process-gone", {}, { reason: "crashed" })],
      ["the end of the view", t => {
        t.open.close();
      }]
    ]);
    for (const [way, change] of ways) {
      const harness = await OpenWebViewTests.openWithAppLinksAsync();
      const { contents, open } = harness;
      const found = Promise.withResolvers<void>();
      harness.onFindApp = () => found.promise;
      contents.inputInPage("mouseDown");
      if (isRedirect) {
        contents.navigateFrame("https://example.com/go", true, main);
        Assert.isTrue(open.followsExternalLink({ requestingUrl: "https://example.com/", isMainFrame: true, externalURL: address }), way);
      }
      else
        contents.navigateFrame(address, true, main);
      await OpenWebViewTests.drainAsync();

      void change(harness);
      await OpenWebViewTests.drainAsync();
      found.resolve();
      await OpenWebViewTests.drainAsync();

      Assert.areEqual(String.empty, harness.openedApps.join("|"), way);
      Assert.isFalse(harness.events.some(t => t.kind === WebViewEventKind.AppLinkRequested), way);
    }
  }

  @TestMethod
  public async opensAnAppForEveryPressHoweverManyCameBefore(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents } = harness;

    for (let index = 0; index < 102; index++) {
      harness.time += 100;
      contents.inputInPage("mouseDown");
      contents.navigateFrame("mailto:ada@example.com", true, new FakeWebViewFrame(1, "https://example.com"));
      await OpenWebViewTests.drainAsync();
    }

    Assert.areEqual(102, harness.openedApps.length);
  }

  @TestMethod
  public async opensAMailLinkOnceForAKeyThePersonHoldsDown(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents } = harness;
    const page = new FakeLinkPage();
    contents.onLink = code => page.runAsync(code);
    const pressAsync = async (isRepeat: boolean): Promise<void> => {
      harness.time += 100;
      page.time += 100;
      contents.prevent("before-input-event", OpenWebViewTests.input("Enter", "Enter", false, "keyDown", isRepeat));
      page.key("Enter", isRepeat);
      page.click("mailto:ada@example.com", 0);
      contents.navigateFrame("mailto:ada@example.com", true, new FakeWebViewFrame(1, "https://example.com"));
      await OpenWebViewTests.drainAsync();
    };

    await pressAsync(false);
    const once = `${harness.openedApps.length} ${harness.events.length}`;
    await pressAsync(true);
    await pressAsync(true);

    Assert.areEqual("1 0", once);
    Assert.areEqual(1, harness.openedApps.length);
    Assert.areEqual("NavigationRefused,NavigationRefused", harness.events.map(t => t.kind).join(","));
    await pressAsync(false);
    Assert.areEqual(2, harness.openedApps.length);
  }

  @TestMethod
  public async saysThatNoAppOpensTheLinkOrNothingOnceThePageHasLeft(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    harness.app = null;

    contents.inputInPage("mouseDown");
    contents.navigateFrame("meetings:join", true, main);
    await OpenWebViewTests.drainAsync();
    const missing = harness.describe();
    harness.events.length = 0;
    contents.inputInPage("mouseDown");
    contents.navigateFrame("meetings:join", true, main);
    contents.show("https://example.com/next");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("RequestRefused {\"request\":\"appMissing\",\"origin\":\"https://example.com\"}", missing);
    Assert.isFalse(harness.describe().includes("Refused"), harness.describe());
  }

  @TestMethod
  @TestData("the next page", "mailto:ada@example.com")
  @TestData("the next page", "meetings:join")
  @TestData("the end of an agent's control", "mailto:ada@example.com")
  @TestData("the end of an agent's control", "meetings:join")
  @TestData("an agent's control in between", "mailto:ada@example.com")
  @TestData("an agent's control in between", "meetings:join")
  public async countsNoPressFromBefore(way: string, address: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    if (way === "the end of an agent's control")
      await open.setControlledAsync(true);
    contents.inputInPage("mouseDown");

    if (way === "the next page")
      contents.show("https://example.com/next");
    else if (way === "an agent's control in between")
      await open.setControlledAsync(true);
    await open.setControlledAsync(false);
    harness.events.length = 0;
    contents.navigateFrame(address, true, new FakeWebViewFrame(1, "https://example.com"));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(String.empty, harness.openedApps.join("|"));
    Assert.areEqual("NavigationRefused", harness.events.map(t => t.kind).join("|"));
    harness.time += 100;
    contents.inputInPage("mouseDown");
    contents.navigateFrame("mailto:ada@example.com", true, new FakeWebViewFrame(1, "https://example.com"));
    await OpenWebViewTests.drainAsync();
    Assert.areEqual("mailto:ada@example.com", harness.openedApps.join("|"));
  }

  @TestMethod
  public async countsNoPressAgainOnceALaterOneWasUsed(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    contents.inputInPage("mouseDown");
    contents.navigateFrame("https://example.com/go", true, main);
    harness.time += 100;
    contents.onLink = () => Promise.resolve(true);
    contents.inputInPage("mouseDown");
    contents.openWindow("meetings:second", "https://example.com/");
    await OpenWebViewTests.drainAsync();
    const asked = harness.describe();

    const isOlderFollowed = open.followsExternalLink({ requestingUrl: "https://example.com/", isMainFrame: true, externalURL: "meetings:first" });
    contents.navigateFrame("meetings:third", true, main);
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(asked.includes("AppLinkRequested {\"id\":\"1\""), asked);
    Assert.isFalse(isOlderFollowed);
    Assert.areEqual(1, harness.events.filter(t => t.kind === WebViewEventKind.AppLinkRequested).length);
    Assert.isFalse(harness.describe().includes("AppLinkSettled"), harness.describe());
    Assert.isTrue(await open.appLinks?.answerAsync("1", true) ?? false);
    Assert.areEqual("meetings:second", harness.openedApps.join("|"));
  }

  @TestMethod
  public async keepsANewerPressForItsOwnLinkWhenAnOlderOnesRedirectAsks(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    contents.inputInPage("mouseDown");
    contents.navigateFrame("https://example.com/go", true, main);
    harness.time += 100;
    contents.inputInPage("mouseDown");

    const isOlderFollowed = open.followsExternalLink({ requestingUrl: "https://example.com/", isMainFrame: true, externalURL: "meetings:first" });
    await OpenWebViewTests.drainAsync();
    contents.navigateFrame("meetings:second", true, main);
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(isOlderFollowed);
    Assert.areEqual("AppLinkRequested 1,AppLinkSettled 1,AppLinkRequested 2", harness.events.map(t => `${t.kind} ${String(t.details["id"])}`).join(","));
    Assert.isTrue(await open.appLinks?.answerAsync("2", true) ?? false);
    Assert.areEqual("meetings:second", harness.openedApps.join("|"));
  }

  @TestMethod
  public async opensANewerPressesMailLinkAtOnceWhenAnOlderOnesRedirectAskedInBetween(): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    const main = new FakeWebViewFrame(1, "https://example.com");
    const page = new FakeLinkPage();
    contents.onLink = code => page.runAsync(code);
    const pressAsync = (address: string): Promise<void> => {
      harness.time += 100;
      page.time += 100;
      contents.inputInPage("mouseDown");
      page.down();
      page.click(address);
      return OpenWebViewTests.drainAsync();
    };
    await pressAsync("https://example.com/go");
    contents.navigateFrame("https://example.com/go", true, main);
    await pressAsync("mailto:ada@example.com");

    const isOlderFollowed = open.followsExternalLink({ requestingUrl: "https://example.com/", isMainFrame: true, externalURL: "meetings:first" });
    await OpenWebViewTests.drainAsync();
    contents.navigateFrame("mailto:ada@example.com", true, main);
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(isOlderFollowed);
    Assert.areEqual("AppLinkRequested,AppLinkSettled", harness.events.map(t => t.kind).join(","));
    Assert.areEqual("mailto:ada@example.com", harness.openedApps.join("|"));
  }

  @TestMethod
  @TestData("mailto:ada@example.com")
  @TestData("meetings:join")
  public async refusesALinkWhoseAppWasFoundTooLongAfterThePress(address: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    harness.onFindApp = () => {
      harness.time += 5001;
      return Promise.resolve();
    };

    harness.contents.inputInPage("mouseDown");
    harness.contents.navigateFrame(address, true, new FakeWebViewFrame(1, "https://example.com"));
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(String.empty, harness.openedApps.join("|"));
    Assert.areEqual("NavigationRefused", harness.events.map(t => t.kind).join("|"));
  }

  @TestMethod
  @TestData("Input.dispatchMouseEvent", { type: "mousePressed", x: 1, y: 1, button: "left" })
  @TestData("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter" })
  public async takesTheLinksQuestionAwayOnceWithAnAgentsInput(method: string, params: JsonObject): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    contents.inputInPage("mouseDown");
    contents.navigateFrame("meetings:join", true, new FakeWebViewFrame(1, "https://example.com"));
    await OpenWebViewTests.drainAsync();

    await open.sendAsync(1, method, params, 1000);
    await open.sendAsync(2, method, params, 1000);

    Assert.areEqual(1, harness.events.filter(t => t.kind === WebViewEventKind.AppLinkSettled).length);
    Assert.isFalse(await open.appLinks?.answerAsync("1", true) ?? true);
    Assert.areEqual(0, harness.openedApps.length);
  }

  @TestMethod
  @TestData("page", true)
  @TestData("control", true)
  @TestData("close", false)
  @TestData("crash", true)
  @TestData("load", true)
  @TestData("start", true)
  public async takesTheLinksQuestionAwayWithThePage(way: string, isTold: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithAppLinksAsync();
    const { contents, open } = harness;
    contents.inputInPage("mouseDown");
    contents.navigateFrame("meetings:join", true, new FakeWebViewFrame(1, "https://example.com"));
    await OpenWebViewTests.drainAsync();
    const asked = harness.describe();

    if (way === "page")
      contents.show("https://example.com/next");
    else if (way === "control")
      await open.setControlledAsync(true);
    else if (way === "crash")
      contents.emit("render-process-gone", {}, { reason: "crashed" });
    else if (way === "load")
      void open.navigateAsync("https://example.com/typed");
    else if (way === "start")
      contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
    else
      open.close();

    Assert.areEqual("AppLinkRequested {\"id\":\"1\",\"origin\":\"https://example.com\",\"scheme\":\"meetings\",\"app\":\"Example Meetings\"}", asked);
    Assert.isTrue(!isTold || harness.describe().includes("AppLinkSettled {\"id\":\"1\"}"), harness.describe());
    Assert.isFalse(await open.appLinks?.answerAsync("1", true) ?? true);
    Assert.areEqual(0, harness.openedApps.length);
  }

  @TestMethod
  public async keepsTheOrderOfRefusedPageNavigationsWhileOneWaitsForItsLinkSoANetworkRefusalComesAfterIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const record = Promise.withResolvers<unknown>();
    harness.contents.onLink = () => record.promise;

    harness.contents.inputInPage("mouseDown");
    harness.contents.navigateFrame("https://other.example.net/link", true);
    const refused = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://other.example.net/fetched", resourceType: "mainFrame" });
    await OpenWebViewTests.drainAsync();
    const waiting = harness.describe();
    record.resolve(true);
    await OpenWebViewTests.drainAsync();

    Assert.isFalse(refused);
    Assert.areEqual(String.empty, waiting);
    Assert.areEqual([
      "NavigationRefused {\"address\":\"https://other.example.net/link\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"fromPress\":true}",
      "NavigationRefused {\"address\":\"https://other.example.net/fetched\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"fromPress\":false}"
    ].join("|"), harness.describe());
  }

  @TestMethod
  public async saysASiteIsUnreachableOnlyWhileTheViewStillAllowsItOnceItsWaitingRefusalGoesOut(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://a.example.com", "https://b.example.com", "https://c.example.com"]);
    harness.session.addresses.set("a.example.com", ["127.0.0.1"]);
    harness.session.addresses.set("b.example.com", ["93.184.215.14"]);
    harness.session.addresses.set("c.example.com", ["127.0.0.1"]);
    const record = Promise.withResolvers<unknown>();
    harness.contents.onLink = () => record.promise;

    harness.contents.inputInPage("mouseDown");
    harness.contents.navigateFrame("https://other.example.net/link", true);
    const asked = { id: 2, url: "https://b.example.com/", resourceType: "mainFrame" };
    const allows = [
      await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://a.example.com/", resourceType: "mainFrame" }),
      await OpenWebViewTests.allowsAsync(harness.open, asked),
      await harness.open.allowsResponseAsync({ ...asked, ip: "127.0.0.1" }),
      await OpenWebViewTests.allowsAsync(harness.open, { id: 3, url: "https://c.example.com/", resourceType: "mainFrame" })
    ];
    harness.open.setAllowedOrigins(["https://c.example.com"]);
    record.resolve(true);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("false,true,false,false", allows.join(","));
    Assert.areEqual([
      "NavigationRefused {\"address\":\"https://other.example.net/link\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"fromPress\":true}",
      "NavigationRefused {\"address\":\"https://a.example.com/\",\"origin\":\"https://a.example.com\",\"isRedirect\":false,\"fromPress\":false}",
      "NavigationRefused {\"address\":\"https://b.example.com/\",\"origin\":\"https://b.example.com\",\"isRedirect\":false,\"fromPress\":false}",
      "NavigationRefused {\"address\":\"https://c.example.com/\",\"origin\":\"https://c.example.com\",\"isRedirect\":false,\"fromPress\":false,\"isUnreachable\":true}"
    ].join("|"), harness.describe().split("|").filter(t => t.startsWith("NavigationRefused ")).join("|"));
  }

  @TestMethod
  public async usesThePressOnAPageNavigationAllowedOrRefusedButNotOnAFramesSoOnlyAWindowAfterAFrameGetsIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);

    harness.contents.inputInPage("mouseDown");
    harness.contents.navigateFrame("https://example.com/frame", false);
    const afterFrame = await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/a");
    harness.contents.inputInPage("mouseDown");
    harness.contents.navigateFrame("https://example.com/next", true);
    const afterAllowed = await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/b");
    harness.contents.inputInPage("mouseDown");
    await OpenWebViewTests.isRefusedFromPressAsync(harness, "https://other.example.net/c");
    const afterRefused = await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/d");

    Assert.areEqual("true,false,false", [afterFrame, afterAllowed, afterRefused].join(","));
  }

  @TestMethod
  public async marksAWindowAsFromALinkOnlyWhenThePageRecordsThePersonsClickOnThatLinkAfterTheirOwnPress(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    harness.contents.onLink = code => Promise.resolve(code.includes("https://example.com/link"));

    const withoutPress = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/link");
    harness.contents.inputInPage("mouseDown");
    const script = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/script");
    const link = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/link");
    harness.time = 5001;
    const late = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/link");

    Assert.areEqual("false,false,true,false", [withoutPress, script, link, late].join(","));
    Assert.areEqual(JSON.stringify([
      "globalThis.noldovaTakeLink?.(\"https://example.com/script\") === true",
      "globalThis.noldovaTakeLink?.(\"https://example.com/link\") === true"
    ]), JSON.stringify(harness.contents.links));
  }

  @TestMethod
  public async asksThePageForNoLinkAfterARelayedPressAndReadsAFailedRecordAsNoLink(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    harness.contents.onLink = () => Promise.resolve(true);
    harness.contents.onInput = () => harness.contents.inputInPage("mouseDown");

    harness.contents.inputInPage("mouseDown");
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
    const relayed = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/a");
    const asked = JSON.stringify(harness.contents.links);
    harness.contents.inputInPage("mouseDown");
    harness.contents.onLink = () => Promise.reject(new Error("The page went away."));
    const failed = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/b");

    Assert.areEqual("false,false,2", [relayed, failed, harness.contents.links.length].join(","));
    Assert.areEqual(JSON.stringify(["globalThis.noldovaForgetLink?.()"]), asked);
  }

  @TestMethod
  public async asksThePageToForgetItsLinkClickAfterARelayedKeyEvenWhenThatFailsAndTakesALinkOnlyAfterThePersonsNextPress(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    harness.contents.onLink = code => code.includes("noldovaForgetLink") ? Promise.reject(new Error("The page went away.")) : Promise.resolve(true);

    harness.contents.inputInPage("mouseDown");
    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter" }, 1000);
    const relayed = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/a");
    const asked = JSON.stringify(harness.contents.links);
    harness.contents.inputInPage("rawKeyDown", "a");
    const own = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/b");

    Assert.areEqual("false,true", [relayed, own].join(","));
    Assert.areEqual(JSON.stringify(["globalThis.noldovaExpectKeys?.()", "globalThis.noldovaForgetLink?.()"]), asked);
  }

  @TestMethod
  public async takesNoLinkAfterARelayedInputThatCountsNoPressSuchAsATapGesture(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    harness.contents.onLink = () => Promise.resolve(true);

    harness.contents.inputInPage("mouseDown");
    await harness.open.sendAsync(1, "Input.synthesizeTapGesture", { x: 1, y: 1 }, 1000);
    const tapped = await OpenWebViewTests.isFromLinkAsync(harness, "https://example.com/a");

    Assert.isFalse(tapped);
    Assert.areEqual(JSON.stringify(["globalThis.noldovaForgetLink?.()"]), JSON.stringify(harness.contents.links));
  }

  @TestMethod
  public async tellsThePageOfEachKeyItRelaysBeforeSendingItAndSendsItWhenThePageCantBeTold(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    const asked: string[] = [];
    harness.contents.onLink = code => {
      asked.push(`${code} ${harness.contents.inputs.length}`);
      return code.includes("noldovaExpectKeys") && asked.length > 1 ? Promise.reject(new Error("The page went away.")) : Promise.resolve(undefined);
    };

    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter" }, 1000);
    await OpenWebViewTests.drainAsync();
    await harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter" }, 1000);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(JSON.stringify([
      "globalThis.noldovaExpectKeys?.() 0",
      "globalThis.noldovaForgetLink?.() 1",
      "globalThis.noldovaExpectKeys?.() 1",
      "globalThis.noldovaForgetLink?.() 2"
    ]), JSON.stringify(asked));
    Assert.areEqual("keyDown,keyUp", harness.contents.inputs.map(t => t.type).join(","));
  }

  @TestMethod
  public async tellsThePageOfARelayedKeyHeldBehindTheShortcutAgainWhenItSendsItLater(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    const asked: string[] = [];
    harness.contents.onLink = code => {
      asked.push(`${code} ${harness.contents.inputs.length}`);
      return Promise.resolve(undefined);
    };
    let isHolding = true;
    harness.contents.onInput = () => {
      if (isHolding)
        harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
      isHolding = false;
    };
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;

    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    const answering = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA" }, 1000);
    await Condition.waitAsync(() => harness.contents.inputs.length > 0);
    harness.answers.forEach(t => t(false));
    await OpenWebViewTests.drainAsync();
    await OpenWebViewTests.reportDeclinedAsync(harness.contents);
    await answering;

    Assert.areEqual(JSON.stringify([
      "globalThis.noldovaExpectKeys?.() 0",
      "globalThis.noldovaForgetLink?.() 1",
      "globalThis.noldovaExpectKeys?.() 2"
    ]), JSON.stringify(asked));
    Assert.areEqual("keyDown a,keyDown k,keyDown a,char a", harness.contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async takesNoLinkThatThePageReadsAfterARelayedInputWasSent(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    const take = Promise.withResolvers<unknown>();
    harness.contents.onLink = code => code.startsWith("globalThis.noldovaTakeLink") ? take.promise : Promise.resolve(undefined);

    harness.contents.inputInPage("mouseDown");
    harness.contents.openWindow("https://example.com/a");
    await OpenWebViewTests.drainAsync();
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    take.resolve(true);
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(harness.describe().endsWith('"fromLink":false}'), harness.describe());
  }

  @TestMethod
  public async asksADestroyedPageToForgetNoLinkWhenARelayedInputSettles(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();

    const sent = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA" }, 1000);
    harness.contents.destroyed = true;
    await sent;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(JSON.stringify(["globalThis.noldovaExpectKeys?.()"]), JSON.stringify(harness.contents.links));
  }

  @TestMethod
  public async keepsTheOrderOfWindowRequestsWhileOneWaitsForItsLinkAndDropsThoseOfAPageThatWentAway(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const record = Promise.withResolvers<unknown>();
    harness.contents.onLink = () => record.promise;

    harness.contents.inputInPage("mouseDown");
    harness.contents.openWindow("https://example.com/a");
    harness.time = 5001;
    harness.contents.openWindow("https://example.com/b");
    await OpenWebViewTests.drainAsync();
    const waiting = harness.describe();
    record.resolve(true);
    await OpenWebViewTests.drainAsync();
    const answered = harness.describe().split("|").map(t => t.slice(0, t.indexOf(",")));
    const gone = Promise.withResolvers<unknown>();
    harness.contents.onLink = () => gone.promise;
    harness.contents.inputInPage("mouseDown");
    harness.contents.openWindow("https://example.com/c");
    harness.contents.destroyed = true;
    harness.contents.emit("destroyed");
    gone.resolve(true);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(String.empty, waiting);
    Assert.areEqual(JSON.stringify(["NewWindowRequested {\"address\":\"https://example.com/a\"", "NewWindowRequested {\"address\":\"https://example.com/b\""]), JSON.stringify(answered));
    Assert.isTrue(harness.describe().split("|").at(0)?.endsWith('"fromLink":true}') === true, harness.describe());
    Assert.isFalse(harness.describe().includes("example.com/c"), harness.describe());
  }

  @TestMethod
  public async putsTheLinkRecordInEachPageItCommitsAndStopsLoadingEvenWhenThePageRefusesIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    harness.contents.onLink = () => Promise.reject(new Error("The frame was removed."));

    harness.contents.emit("did-navigate");
    harness.contents.emit("did-stop-loading");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(2, harness.contents.links.filter(t => t.startsWith("(() => { if (globalThis.noldovaTakeLink !== undefined) return;")).length);
  }

  @TestMethod
  public async givesEachPressOneNewWindowWhenEachPressIsFollowedByItsRequest(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const results: boolean[] = [];

    harness.contents.inputInPage("mouseDown");
    results.push(await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/a"));
    harness.contents.inputInPage("keyDown", "b");
    results.push(await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/b"));
    results.push(await OpenWebViewTests.isFromPressAsync(harness, "https://example.com/c"));

    Assert.areEqual("true,true,false", results.join(","));
  }

  @TestMethod
  public async givesNoNewWindowForEscapeOrAModifierKeyAlone(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NEW_WINDOWS).startAsync();
    const results: string[] = [];

    const keys = ["Escape", "Accel", "Alt", "AltGraph", "CapsLock", "Control", "Fn", "FnLock", "Hyper", "Meta", "NumLock", "ScrollLock", "Shift", "ShiftLevel5", "Super", "Symbol", "SymbolLock", "a"];
    for (const key of keys) {
      harness.time += 1000;
      harness.contents.inputInPage("rawKeyDown", key);
      results.push(`${key}:${await OpenWebViewTests.isFromPressAsync(harness, `https://example.com/${key}`)}`);
    }

    Assert.areEqual("Escape:false,Accel:false,Alt:false,AltGraph:false,CapsLock:false,Control:false,Fn:false,FnLock:false,Hyper:false,Meta:false,NumLock:false,"
      + "ScrollLock:false,Shift:false,ShiftLevel5:false,Super:false,Symbol:false,SymbolLock:false,a:true", results.join(","));
    Assert.isTrue(harness.describe().split("|").at(-2)?.includes("\"hadRecentInput\":true") === true, harness.describe());
  }

  @TestMethod
  public async refusesARequestOutsideItsOriginsAndAPageRedirectedToAResponseFromAPrivateAddress(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    const allowed = await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: "https://example.com/", resourceType: "mainFrame" });
    const outside = await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url: "https://other.example.net/", resourceType: "mainFrame" });
    harness.open.noteRedirect({ id: 3, url: "https://example.com/", redirectURL: "https://example.com/next", ip: "93.184.216.34" });
    const redirected = await OpenWebViewTests.allowsAsync(harness.open, { id: 3, url: "https://example.com/next", resourceType: "mainFrame" })
      && await harness.open.allowsResponseAsync({ id: 3, url: "https://example.com/next", resourceType: "mainFrame", ip: "10.0.0.2" });
    harness.open.noteRedirect({ id: 4, url: "https://example.com/", redirectURL: "https://example.com/later", ip: "93.184.216.34" });
    const publicRedirect = await OpenWebViewTests.allowsAsync(harness.open, { id: 4, url: "https://example.com/later", resourceType: "mainFrame" })
      && await harness.open.allowsResponseAsync({ id: 4, url: "https://example.com/later", resourceType: "mainFrame", ip: "93.184.216.34" });

    Assert.areEqual("true,false,false,true", [allowed, outside, redirected, publicRedirect].join(","));
    Assert.areEqual([
      "NavigationRefused {\"address\":\"https://other.example.net/\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"fromPress\":false}",
      "NavigationRefused {\"address\":\"https://example.com/next\",\"origin\":\"https://example.com\",\"isRedirect\":true,\"fromPress\":false,\"isUnreachable\":true}"
    ].join("|"), harness.describe());
  }

  @TestMethod
  public async saysThatAnAllowedSiteIsUnreachableAndNotThatOneOutsideItsOriginsIs(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["192.168.1.20"]);
    harness.session.addresses.set("other.example.net", ["192.168.1.20"]);
    const site = { id: 1, url: "https://example.com/", resourceType: "mainFrame" };

    const allowed = await OpenWebViewTests.allowsAsync(harness.open, site);
    const outside = await OpenWebViewTests.allowsAsync(harness.open, { ...site, id: 2, url: "https://other.example.net/" });
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const isAsked = await OpenWebViewTests.allowsAsync(harness.open, { ...site, id: 3 });
    harness.open.setAllowedOrigins(["https://other.example.net"]);
    const isAnswered = await harness.open.allowsResponseAsync({ ...site, id: 3, ip: "93.184.216.34" });

    Assert.areEqual("false,false,true,false", [allowed, outside, isAsked, isAnswered].join(","));
    Assert.areEqual([
      "NavigationRefused {\"address\":\"https://example.com/\",\"origin\":\"https://example.com\",\"isRedirect\":false,\"fromPress\":false,\"isUnreachable\":true}",
      "NavigationRefused {\"address\":\"https://other.example.net/\",\"origin\":\"https://other.example.net\",\"isRedirect\":false,\"fromPress\":false}",
      "NavigationRefused {\"address\":\"https://example.com/\",\"origin\":\"https://example.com\",\"isRedirect\":false,\"fromPress\":false}"
    ].join("|"), harness.describe());
  }

  @TestMethod
  public async refusesPermissionsTheContentsAskFor(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const certificate = harness.contents.prevent("certificate-error", "https://example.com", "ERR_CERT", {}, () => undefined);
    const login = harness.contents.prevent("login", { url: "https://example.com" }, {}, () => undefined);
    const nested = harness.contents.prevent("will-attach-webview");

    Assert.areEqual("false,true,true", [certificate, login, nested].join(","));
    Assert.areEqual("RequestRefused,RequestRefused,RequestRefused", harness.events.map(t => t.kind).join(","));
  }

  @TestMethod
  public async letsGoOfItsPageWhenItIsDestroyedAndHearsNothingMoreFromIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const old = harness.contents;
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    old.destroyed = true;
    old.emit("destroyed");
    const without = harness.open.contents;
    const sending = harness.open.sendAsync(4, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);
    const isBound = await harness.open.bindAsync(fresh);
    const send = await sending;
    old.emit("render-process-gone", {}, { reason: "crashed" });
    old.show("https://example.com/");
    old.debugger.lose();
    const isFramePrevented = old.navigateFrame("https://example.com/", true);
    old.emit("did-start-navigation", { url: "about:srcdoc", isMainFrame: true, isSameDocument: false });

    Assert.isNull(without);
    Assert.isTrue(isFramePrevented);
    Assert.areEqual("4 {} none", OpenWebViewTests.describe(send));
    Assert.isFalse(old.debugger.methods().includes(OpenWebViewTests.SCREENSHOT));
    Assert.isTrue(fresh.debugger.methods().includes(OpenWebViewTests.SCREENSHOT));
    Assert.isTrue(isBound);
    Assert.areEqual(8, harness.open.contents?.id);
    Assert.areEqual(String.empty, harness.describe());
    Assert.areEqual("1.3", fresh.debugger.versions.join(","));
  }

  @TestMethod
  public async refusesARequestForAPageDestroyedBeforeItWasLetGoOfWithoutAnOrigin(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.destroyed = true;

    harness.open.refuse("permission");

    Assert.areEqual("RequestRefused {\"request\":\"permission\",\"origin\":\"null\"}", harness.describe());
  }

  @TestMethod
  public async tellsEachRefusalAfterThePersonsPressOrANewLoadAtOnceAndTheOthersAtTheirSecondsEnd(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.contents.url = "https://example.com/page";
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => {
      harness.contents.mouseInFrame("mouseDown");
      return Promise.resolve({});
    });
    const refusedAsync = async (act: () => unknown): Promise<number> => {
      const before = harness.events.length;
      await act();
      harness.open.refuse("permission");
      harness.open.refuse("permission");
      return harness.events.slice(before).filter(t => t.kind === WebViewEventKind.RequestRefused).length;
    };
    const elapseAsync = async (): Promise<number> => {
      const before = harness.events.length;
      harness.waits.elapse(1000);
      await OpenWebViewTests.drainAsync();
      return harness.events.slice(before).filter(t => t.kind === WebViewEventKind.RequestRefused).length;
    };

    const counts = [
      await refusedAsync(() => undefined),
      await refusedAsync(() => harness.contents.mouseInFrame("mouseDown")),
      await refusedAsync(() => harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false))),
      await refusedAsync(() => harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false, "keyDown", true))),
      await refusedAsync(() => harness.contents.prevent("before-input-event", OpenWebViewTests.input("Shift", "ShiftLeft", false))),
      await refusedAsync(() => harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 5000)),
      await refusedAsync(() => harness.open.navigateAsync("https://example.com/next")),
      await elapseAsync(),
      await elapseAsync(),
      await refusedAsync(() => undefined),
      await refusedAsync(() => harness.contents.show("https://example.com/next")),
      await elapseAsync(),
      await refusedAsync(() => undefined)
    ];
    harness.contents.show("https://example.com/last");
    const last = await elapseAsync();

    Assert.areEqual("1,1,1,0,0,0,1,1,0,1,0,1,0,0", [...counts, last].join());
  }

  @TestMethod
  @TestData("render-process-gone")
  @TestData("destroyed")
  public async tellsNoRefusalItHeldBackOnceItsPageEnds(end: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.open.refuse("permission");
    harness.open.refuse("permission");

    harness.contents.emit(end, {}, { reason: "crashed" });
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(1, harness.events.filter(t => t.kind === WebViewEventKind.RequestRefused).length);
  }

  @TestMethod
  public async answersWithoutAPageThatNeedsOneAndLoadsTheLatestNavigationOnceOneBinds(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    const acted = await harness.open.actAsync(WebViewAction.Reload);
    const found = [await harness.open.findAsync("needle", false), await harness.open.stepFindAsync(true)];
    const zoom = harness.open.setZoom(2);
    const first = harness.open.navigateAsync("https://example.com/a");
    const second = harness.open.navigateAsync("https://example.com/b");
    await harness.open.bindAsync(harness.contents);

    Assert.isNull(acted);
    Assert.areEqual("null,null", found.map(t => JSON.stringify(t)).join(","));
    Assert.areEqual(2, zoom);
    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }]), JSON.stringify([await first, await second]));
    Assert.areEqual("zoom 2,load https://example.com/b", harness.contents.calls.join(","));
  }

  @TestMethod
  public async sendsACommandThatArrivesBeforeItsPageBindsOnceThePageIsAttached(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.contents.debugger.replies.set(OpenWebViewTests.SCREENSHOT, () => Promise.resolve({ data: "AA==" }));

    const answering = harness.open.sendAsync(4, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);
    const sentBefore = harness.contents.debugger.methods().join(",");
    await harness.open.bindAsync(harness.contents);

    Assert.areEqual(String.empty, sentBefore);
    Assert.areEqual("4 {\"data\":\"AA==\"} none", OpenWebViewTests.describe(await answering));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.enable,Target.setAutoAttach,Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Emulation.setFocusEmulationEnabled,Page.captureScreenshot", harness.contents.debugger.methods().join(","));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async endsACommandWaitingForItsPageWhenItsTimeRunsOutAndSendsNothingLater(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);

    const answering = harness.open.sendAsync(6, OpenWebViewTests.SCREENSHOT, { format: "png" }, 2500);
    harness.waits.elapse(2500);
    const answer = await answering;
    await harness.open.bindAsync(harness.contents);

    Assert.areEqual("6 null TimedOut", OpenWebViewTests.describe(answer));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.enable,Target.setAutoAttach,Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument", harness.contents.debugger.methods().join(","));
  }

  @TestMethod
  public async endsACommandWaitingForItsPageWhenItClosesAndSendsNothingLater(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);

    const answering = harness.open.sendAsync(9, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);
    harness.open.close();
    const answer = await answering;
    const isBound = await harness.open.bindAsync(harness.contents);

    Assert.areEqual("9 null ViewClosed", OpenWebViewTests.describe(answer));
    Assert.isFalse(isBound);
    Assert.areEqual(0, harness.contents.debugger.sent.length);
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async refusesACommandItsDeclarationDoesntAllowAtOnceWhileItWaitsForItsPage(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);

    const answer = await harness.open.sendAsync(2, OpenWebViewTests.SCREENSHOT, { format: "jpeg" }, 1000);

    Assert.areEqual("2 null NotAllowed", OpenWebViewTests.describe(answer));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async loadsOnlyANavigationThatArrivesWhileItsPageBindsAndNotTheOneWaitingFromBefore(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const enabled = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Page.enable", () => enabled.promise);

    const waiting = harness.open.navigateAsync("https://example.com/a");
    const binding = harness.open.bindAsync(harness.contents);
    const latest = await harness.open.navigateAsync("https://example.com/b");
    enabled.resolve({});

    Assert.isTrue(await binding);
    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }]), JSON.stringify([await waiting, latest]));
    Assert.areEqual("load https://example.com/b", harness.contents.calls.join(","));
  }

  @TestMethod
  public async loadsAPageThatCommitsWhileANewPageBindsOnlyOnce(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.contents.show("https://example.com/a");
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const enabled = Promise.withResolvers<unknown>();
    fresh.debugger.replies.set("Page.enable", () => enabled.promise);

    const binding = harness.open.bindAsync(fresh);
    await harness.open.navigateAsync("https://example.com/b");
    fresh.show("https://example.com/b");
    enabled.resolve({});

    Assert.isTrue(await binding);
    Assert.areEqual("load https://example.com/b", fresh.calls.join(","));
  }

  @TestMethod
  public async sendsACommandThatArrivesWhileItsPageAttachesAfterTheOnesThatWaitedForIt(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const enabled = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Page.enable", () => enabled.promise);

    const first = harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA" }, 1000);
    const binding = harness.open.bindAsync(harness.contents);
    const second = harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA" }, 1000);
    const sentWhileAttaching = harness.contents.debugger.methods().join(",");
    enabled.resolve({});
    const answers = await Promise.all([first, second]);

    Assert.isTrue(await binding);
    Assert.areEqual(["Runtime.addBinding", "Page.addScriptToEvaluateOnNewDocument", "Page.addScriptToEvaluateOnNewDocument", "Page.enable", "Target.setAutoAttach",
      "Page.setInterceptFileChooserDialog", "Page.addScriptToEvaluateOnNewDocument", "Runtime.addBinding", "Page.addScriptToEvaluateOnNewDocument"].join(","), sentWhileAttaching);
    Assert.areEqual("1 {} none|2 {} none", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual("keyDown,keyUp", harness.contents.inputs.map(t => t.type).join(","));
  }

  @TestMethod
  public async loadsOnlyANavigationWhoseAddressLookupLastsThroughTheAttachAndNotTheOneWaitingFromBefore(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.open.setAllowedOrigins(["https://example.com"]);
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);

    const waiting = harness.open.navigateAsync("https://example.com/a");
    const binding = harness.open.bindAsync(harness.contents);
    const latest = harness.open.navigateAsync("https://example.com/b");
    const attached = await harness.open.sendAsync(5, "Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA" }, 1000);
    lookup.resolve(["93.184.216.34"]);

    Assert.areEqual("5 {} none", OpenWebViewTests.describe(attached));
    Assert.isTrue(await binding);
    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }]), JSON.stringify([await waiting, await latest]));
    Assert.areEqual("load https://example.com/b", harness.contents.calls.join(","));
  }

  @TestMethod
  public async endsACommandWaitingForItsPageAsCrashedWhenThePageCrashesAndSendsNothingLater(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const enabled = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Page.enable", () => enabled.promise);

    const binding = harness.open.bindAsync(harness.contents);
    const answering = harness.open.sendAsync(7, OpenWebViewTests.SCREENSHOT, { format: "png" }, 1000);
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    const answer = await answering;
    enabled.resolve({});
    await binding;

    Assert.areEqual("7 null Crashed", OpenWebViewTests.describe(answer));
    Assert.isFalse(harness.contents.debugger.methods().includes(OpenWebViewTests.SCREENSHOT));
    Assert.areEqual(0, harness.waits.count(1000));
  }

  @TestMethod
  public async answersAWaitingNavigationWithNullWhenItClosesFirst(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);

    const waiting = harness.open.navigateAsync("about:blank");
    harness.open.close();

    Assert.isNull(await waiting);
    Assert.isNull(await harness.open.navigateAsync("about:blank"));
  }

  @TestMethod
  public async answersANavigationWithNullWhenItClosesWhileTheAddressResolves(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);

    const navigation = harness.open.navigateAsync("https://example.com/page");
    harness.open.close();

    Assert.isNull(await navigation);
    Assert.isFalse(harness.contents.calls.includes("load https://example.com/page"));
  }

  @TestMethod
  public async loadsItsLastAddressInANewPageAndLetsGoOfTheOldPagesProtocol(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    harness.contents.show("https://example.com/a");
    harness.contents.url = "about:blank";
    harness.contents.emit("did-navigate-in-page");

    await harness.open.bindAsync(fresh);

    Assert.areEqual(1, harness.contents.debugger.detaches);
    Assert.areEqual("load https://example.com/a", fresh.calls.join(","));
  }

  @TestMethod
  public async restoresTheHistoryItKeptInANewPageThatLoadedNothingInsteadOfLoadingItsAddressWhileItsDebuggerWaitsForThatPage(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = OpenWebViewTests.rendererless();

    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    const before = harness.open.isRestorable;
    const navigation = harness.open.bindAsync(fresh, true);

    Assert.isTrue(before);
    Assert.isTrue(await navigation);
    Assert.areEqual("restore 0 https://example.com/a state of https://example.com/a", fresh.calls.join(","));
    Assert.isFalse(harness.open.isRestorable);
  }

  @TestMethod
  public async startsANewPagesProcessAndRestoresItsHistoryOnlyOnceTheEngineHasThePrintRule(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const added = Promise.withResolvers<unknown>();
    fresh.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => added.promise);
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);

    const binding = harness.open.bindAsync(fresh, true);
    await OpenWebViewTests.drainAsync();
    const before = fresh.calls.join(",");
    const starts = fresh.processStarts;
    added.resolve({ identifier: "1" });
    await binding;

    Assert.areEqual(String.empty, before);
    Assert.areEqual(1, starts);
    Assert.areEqual(0, harness.contents.processStarts);
    Assert.areEqual("restore 0 https://example.com/a state of https://example.com/a", fresh.calls.join(","));
  }

  @TestMethod
  public async opensAViewAndLogsItWhenTheEngineRefusesTheRuleForDroppedFiles(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS);
    harness.contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument",
      params => Reflect.get(params, "worldName") === "noldova.files" ? Promise.reject(new Error("The engine refused the script.")) : Promise.resolve({}));
    await harness.startAsync();

    const answer = await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 4, y: 5 }, 1000);

    Assert.areEqual("1 {} none", OpenWebViewTests.describe(answer));
    Assert.areEqual("Web view 1 has a page or a frame that takes dropped files, or tells of none it refuses: Error: The engine refused the script.",
      harness.logs.filter(t => t.includes("dropped files")).join("|"));
  }

  @TestMethod
  @TestData("mainFrame", true, "{\"cancel\":false}")
  @TestData("subFrame", false, "{\"cancel\":false}")
  @TestData("mainFrame", false, "{\"cancel\":false,\"responseHeaders\":[\"Age\",\"content-security-policy\"]}")
  public async givesAPageThatLoadsBeforeTheEngineConfirmedThePrintRuleNoDialogs(resourceType: string, isTaken: boolean, expected: string): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    if (!isTaken)
      harness.contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument",
        params => Reflect.get(params, "worldName") === "noldova.prints" ? Promise.reject(new Error("refused")) : Promise.resolve({}));
    await harness.startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.contents.show("https://example.com/a");
    const response = { ...OpenWebViewTests.CUT_PAGE, resourceType, ip: "93.184.216.34", statusCode: 200, responseHeaders: { Age: ["1"] } };

    const { cancel, responseHeaders } = await harness.open.judgeResponseAsync(response);
    const bare = await harness.open.judgeResponseAsync({ ...OpenWebViewTests.CUT_PAGE, resourceType, ip: "93.184.216.34", statusCode: 200 });
    const refused = await harness.open.judgeResponseAsync({ ...response, ip: "10.0.0.5" });
    const document = await harness.open.judgeResponseAsync({ ...response, responseHeaders: { "Content-Type": ["application/pdf"] } });

    Assert.areEqual("{\"cancel\":false}", JSON.stringify(document));
    const isChanged = expected.includes("responseHeaders");
    Assert.areEqual(expected, JSON.stringify({ cancel, ...Object.isUndefined(responseHeaders) ? {} : { responseHeaders: Object.keys(responseHeaders) } }));
    Assert.areEqual(isChanged, !Object.isUndefined(bare.responseHeaders));
    Assert.areEqual("{\"cancel\":true}", JSON.stringify(refused));
    Assert.areEqual(isChanged ? 2 : 0, harness.logs.filter(t => t.includes("opens no dialogs until it is loaded again")).length);
  }

  @TestMethod
  public async givesAnAgentAPageThatWaitsForItsNextPageAtOnceButNoInputAndTheNextPageNoDialogs(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents, open } = harness;
    const added = Promise.withResolvers<unknown>();
    const load = OpenWebViewTests.CUT_PAGE;
    contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => added.promise);
    await open.judgeRequestAsync(load);

    const isHeld = await open.setControlledAsync(true);
    const press = { type: "keyUp", key: "a" };
    const refused = await open.sendAsync(1, "Input.dispatchKeyEvent", press, 1000);
    const answer = await open.judgeResponseAsync({ ...load, ip: "93.184.216.34", statusCode: 200 });
    added.resolve({ identifier: "3" });
    await OpenWebViewTests.drainAsync();
    const sent = await open.sendAsync(2, "Input.dispatchKeyEvent", press, 1000);

    Assert.isTrue(isHeld);
    Assert.areEqual("Unavailable,", [refused, sent].map(t => t.failure?.kind ?? String.empty).join(","));
    Assert.areEqual("content-security-policy", Object.keys(answer.responseHeaders ?? {}).join(","));
    Assert.isFalse(harness.logs.some(t => t.includes("did not answer in time")));
  }

  @TestMethod
  public async givesAnAgentNoPageWhoseServiceWorkersTheEngineKeepsRunningAndOneItLeavesOutToTheEnd(): Promise<void> {
    const skip = "Network.setBypassServiceWorker";
    const { contents, open } = await OpenWebViewTests.showAsync(WebViewDeclaration.fromJson({ methods: [{ name: "Network.disable" }, { name: skip, parameters: { bypass: {} } }] }));
    contents.debugger.replies.set(skip, () => Promise.reject(new Error("Broken")));
    const isRefused = !await open.setControlledAsync(true);
    contents.debugger.replies.delete(skip);

    const isHeld = await open.setControlledAsync(true);
    const from = contents.debugger.sent.length;
    const answers = [await open.sendAsync(1, "Network.disable", {}, 1000), await open.sendAsync(2, skip, { bypass: false }, 1000)];
    const passed = contents.debugger.methods().slice(from).filter(t => t.startsWith("Network."));
    await open.setControlledAsync(false);

    Assert.isTrue(isRefused);
    Assert.isTrue(isHeld);
    Assert.areEqual(",", answers.map(t => t.failure?.kind ?? String.empty).join(","));
    Assert.areEqual(String.empty, passed.join(","));
    Assert.areEqual("true,false,true,false", contents.debugger.sent.filter(t => t.method === skip).map(t => String(Reflect.get(t.params, "bypass"))).join(","));
  }

  @TestMethod
  public async keepsTheDialogsOfAPageWhoseAgentLetsGoWhileItLoads(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const { contents, open } = harness;
    const load = OpenWebViewTests.CUT_PAGE;
    await open.setControlledAsync(true);
    contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => new Promise(() => undefined));
    await open.judgeRequestAsync(load);

    await open.setControlledAsync(false);
    const answer = await open.judgeResponseAsync({ ...load, ip: "93.184.216.34", statusCode: 200 });

    Assert.areEqual("{\"cancel\":false}", JSON.stringify(answer));
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  public async leavesTheHistoryToTheNextPageWhenThePageThatWaitedForThePrintRuleIsReplaced(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const first = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const second = new FakeWebView(9, 3, OpenWebViewHarness.PARTITION).contents;
    const added = Promise.withResolvers<unknown>();
    first.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => added.promise);
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);

    const replaced = harness.open.bindAsync(first, true);
    const bound = harness.open.bindAsync(second, true);
    added.resolve({ identifier: "1" });
    await Promise.all([replaced, bound]);

    Assert.areEqual(String.empty, first.calls.join(","));
    Assert.areEqual("restore 0 https://example.com/a state of https://example.com/a", second.calls.join(","));
  }

  @TestMethod
  public async refusesTheRequestThatStartsAPagesProcessWithoutReportingIt(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const before = harness.describe();

    const answer = await harness.open.judgeRequestAsync({ ...OpenWebViewTests.CUT_PAGE, url: "http://start.invalid/" });
    const after = harness.describe();
    const other = await harness.open.judgeRequestAsync({ ...OpenWebViewTests.CUT_PAGE, url: "http://other.invalid/" });

    Assert.areEqual(JSON.stringify([{ cancel: true }, { cancel: true }]), JSON.stringify([answer, other]));
    Assert.areEqual(before, after);
    Assert.areNotEqual(after, harness.describe());
  }

  @TestMethod
  @TestData("93.184.216.34", "Started", "load https://example.org/b")
  @TestData("10.0.0.1", "Refused", "load https://example.com/a")
  public async keepsTheAddressAskedForLastWhenAnEarlierOnesLookupEndsAfterItUnlessTheLastIsRefused(address: string, answer: string, calls: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.session.addresses.set("example.org", [address]);

    const earlier = harness.open.navigateAsync("https://example.com/a");
    const last = await harness.open.navigateAsync("https://example.org/b");
    lookup.resolve(["93.184.216.34"]);
    const answered = await earlier;

    Assert.areEqual(answer, last?.["kind"]);
    Assert.areEqual("Started", answered?.["kind"]);
    Assert.areEqual(calls, harness.contents.calls.filter(t => t.startsWith("load ")).join(","));
  }

  @TestMethod
  @TestData("93.184.216.34", "Started", "load https://example.org/b")
  @TestData("10.0.0.1", "Refused", "load https://example.com/a")
  public async keepsTheAddressAskedForLastWhenTheEarlierOneWaitedForThePageAndItsLookupEndsAfterItUnlessTheLastIsRefused(address: string, answer: string, calls: string): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.session.addresses.set("example.org", [address]);

    const earlier = harness.open.navigateAsync("https://example.com/a");
    const binding = harness.open.bindAsync(harness.contents);
    await OpenWebViewTests.drainAsync();
    const last = await harness.open.navigateAsync("https://example.org/b");
    lookup.resolve(["93.184.216.34"]);
    const answered = await earlier;

    Assert.isTrue(await binding);
    Assert.areEqual(answer, last?.["kind"]);
    Assert.areEqual("Started", answered?.["kind"]);
    Assert.areEqual(calls, harness.contents.calls.filter(t => t.startsWith("load ")).join(","));
  }

  @TestMethod
  public async loadsTheAddressAskedForLastInTheNextPageWhenThePageWentAndAnEarlierOnesLookupEndedLast(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    const [first, second] = [Promise.withResolvers<readonly string[]>(), Promise.withResolvers<readonly string[]>()];
    harness.session.lookups.set("example.com", first.promise);
    harness.session.lookups.set("example.org", second.promise);
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    const earlier = harness.open.navigateAsync("https://example.com/earlier");
    const last = harness.open.navigateAsync("https://example.org/last");
    OpenWebViewTests.destroy(harness);
    second.resolve(["93.184.216.34"]);
    await OpenWebViewTests.drainAsync();
    first.resolve(["93.184.216.34"]);
    await OpenWebViewTests.drainAsync();
    await harness.open.bindAsync(fresh);

    Assert.areEqual("Started,Started", [await earlier, await last].map(t => t?.["kind"]).join(","));
    Assert.areEqual("load https://example.org/last", fresh.calls.filter(t => t.startsWith("load ")).join(","));
  }

  @TestMethod
  @TestData("93.184.216.34", "Started", "load https://example.com/earlier,load https://example.org/last")
  @TestData("10.0.0.1", "Refused", "load https://example.com/earlier")
  public async loadsTheAddressAskedForWhileThePageWasGoneAfterAnEarlierOneThatLoadedInTheNextPageUnlessItIsRefused(address: string, answer: string, calls: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.session.addresses.set("example.org", [address]);
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    const earlier = harness.open.navigateAsync("https://example.com/earlier");
    OpenWebViewTests.destroy(harness);
    const last = harness.open.navigateAsync("https://example.org/last");
    const binding = harness.open.bindAsync(fresh);
    await OpenWebViewTests.drainAsync();
    const before = fresh.calls.filter(t => t.startsWith("load ")).length;
    lookup.resolve(["93.184.216.34"]);

    Assert.areEqual(`Started,${answer}`, [await earlier, await last].map(t => t?.["kind"]).join(","));
    Assert.isTrue(await binding);
    Assert.areEqual(0, before);
    Assert.areEqual(calls, fresh.calls.filter(t => t.startsWith("load ")).join(","));
  }

  @TestMethod
  public async loadsAnAskedAddressWhoseLookupEndsAfterAnOpeningOneAskedLaterHasLoaded(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.session.addresses.set("example.org", ["93.184.216.34"]);

    const asked = harness.open.navigateAsync("https://example.com/asked");
    await harness.open.navigateAsync("https://example.org/opening", true);
    lookup.resolve(["93.184.216.34"]);
    await asked;

    Assert.areEqual("load https://example.org/opening,load https://example.com/asked", harness.contents.calls.filter(t => t.startsWith("load ")).join(","));
  }

  @TestMethod
  public async loadsAnAskedAddressWhoseLookupEndsAfterTheViewLoadedItsOwnAddressForAFailedRestore(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    const lookup = Promise.withResolvers<readonly string[]>();
    const restore = Promise.withResolvers<void>();
    harness.session.lookups.set("example.org", lookup.promise);
    const fresh = OpenWebViewTests.rendererless();
    fresh.restoreAnswer = () => restore.promise;
    fresh.url = String.empty;
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);

    await harness.open.bindAsync(fresh, true);
    const asked = harness.open.navigateAsync("https://example.org/asked");
    restore.reject(new Error("The page failed to load."));
    await Condition.waitAsync(() => fresh.calls.includes("load https://example.com/a"));
    lookup.resolve(["93.184.216.34"]);
    await asked;

    Assert.areEqual("load https://example.com/a,load https://example.org/asked", fresh.calls.filter(t => t.startsWith("load ")).join(","));
  }

  @TestMethod
  public async loadsItsAddressWhenItsRestoreFailsBeforeThePageCommittedAnythingButNotOnceItHas(): Promise<void> {
    const calls: string[] = [];
    for (const committed of [String.empty, "https://example.com/a"]) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      fresh.restoreAnswer = () => Promise.reject(new Error("The page failed to load."));
      fresh.url = committed;
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);

      await harness.open.bindAsync(fresh, true);
      await Condition.waitAsync(() => fresh.calls.length > 1 || committed !== String.empty);
      await harness.open.navigateAsync("https://example.com/c");
      calls.push(fresh.calls.map(t => t.split(" ")[0]).join(" "));
    }

    Assert.areEqual("restore load load|restore load", calls.join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async restoresNothingAndLoadsNothingOnceAHistoryActionStartedBeforeOrWhileItCheckedTheKeptAddress(isChecking: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    fresh.loading = true;
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);

    const binding = harness.open.bindAsync(fresh, true);
    if (isChecking)
      await OpenWebViewTests.drainAsync();
    const stopped = await harness.open.actAsync(WebViewAction.Stop);
    lookup.resolve(["93.184.216.34"]);
    const isBound = await binding;

    Assert.areEqual(JSON.stringify([true, { kind: "Started" }, "stop"]), JSON.stringify([isBound, stopped, fresh.calls.join(",")]));
  }

  @TestMethod
  public async loadsNotItsAddressWhenItsRestoreFailsAfterANavigationStarted(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = OpenWebViewTests.rendererless();
    let fail: (error: Error) => void = () => undefined;
    fresh.restoreAnswer = () => new Promise((_, reject) => {
      fail = reject;
    });
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    await harness.open.bindAsync(fresh, true);
    await harness.open.navigateAsync("https://example.com/c");

    fail(new Error("The restore was cut short."));
    await harness.open.navigateAsync("https://example.com/d");

    Assert.areEqual("restore 0,load https://example.com/c,load https://example.com/d", fresh.calls.map(t => t.split(" ").slice(0, 2).join(" ")).join(","));
  }

  @TestMethod
  public async loadsItsAddressRatherThanAHistoryKeptBeforeItsPageNavigatedAgain(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    await harness.open.keepAsync();
    harness.contents.show("https://example.com/b");
    OpenWebViewTests.destroy(harness);
    const isRestorable = harness.open.isRestorable;
    await harness.open.bindAsync(fresh, true);

    Assert.isFalse(isRestorable);
    Assert.areEqual("load https://example.com/b", fresh.calls.join(","));
  }

  @TestMethod
  public async loadsItsAddressAndDropsTheKeptHistoryInANewPageThatHasLoadedAPage(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    await harness.open.bindAsync(fresh);

    Assert.areEqual("load https://example.com/a", fresh.calls.join(","));
    Assert.isFalse(harness.open.isRestorable);
  }

  @TestMethod
  public async loadsANavigationAskedForWhileItHadNoPageRatherThanTheKeptHistory(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = OpenWebViewTests.rendererless();

    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    const navigation = harness.open.navigateAsync("https://example.com/c");
    await harness.open.bindAsync(fresh, true);

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(await navigation));
    Assert.areEqual("load https://example.com/c", fresh.calls.join(","));
  }

  @TestMethod
  public async restoresNoKeptHistoryWhoseAddressItMayNoLongerShow(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    harness.open.setAllowedOrigins([]);
    await harness.open.bindAsync(fresh, true);

    Assert.areEqual(String.empty, fresh.calls.join(","));
  }

  @TestMethod
  public async restoresNoKeptHistoryOnceItClosesOrWhenItsCurrentEntryIsntTheAddressItShowed(): Promise<void> {
    const unbound = new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const elsewhere = await OpenWebViewTests.showAsync();
    const closed = await OpenWebViewTests.showAsync();

    await unbound.open.keepAsync();
    elsewhere.contents.history = ["https://example.com/a", "https://example.com/b"];
    elsewhere.contents.index = 1;
    await elsewhere.open.keepAsync();
    OpenWebViewTests.destroy(elsewhere);
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    await elsewhere.open.bindAsync(fresh, true);
    await closed.open.keepAsync();
    OpenWebViewTests.destroy(closed);
    closed.open.close();

    Assert.isFalse(unbound.open.isRestorable);
    Assert.areEqual("load https://example.com/a", fresh.calls.join(","));
    Assert.isFalse(closed.open.isRestorable);
  }

  @TestMethod
  public async keepsNothingFromAPageThatShowsAnotherAddressThanItCommittedOrIsGoing(): Promise<void> {
    const elsewhere = await OpenWebViewTests.showAsync();
    const going = await OpenWebViewTests.showAsync();

    elsewhere.contents.url = "https://example.com/elsewhere";
    await elsewhere.open.keepAsync();
    OpenWebViewTests.destroy(elsewhere);
    going.contents.destroyed = true;
    await going.open.keepAsync();
    OpenWebViewTests.destroy(going);

    Assert.isFalse(elsewhere.open.isRestorable);
    Assert.isFalse(going.open.isRestorable);
  }

  @TestMethod
  public async scrollsARestoredPageThatCameBackAtTheTopOnceToWhereItWasButNotOneThatCameBackElsewhereOrWhereItWasOrWasKeptAtTheTop(): Promise<void> {
    const results: string[] = [];
    for (const [kept, shownX, shownY] of [[1200, 0, 0], [1200, 0, 300], [1200, 40, 1200], [0, 0, 0]] as const) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      OpenWebViewTests.scrolled(harness.contents, kept === 0 ? 0 : 40, kept);
      OpenWebViewTests.scrolled(fresh, shownX, shownY);
      fresh.onIsolated = () => Promise.reject(new Error("The page went away."));
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);

      await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      results.push(`${fresh.debugger.methods().filter(t => t === "Page.getLayoutMetrics").length} ${fresh.isolated.join(",")}:${harness.logs.join(",")}`);
    }

    Assert.areEqual([
      "1 1998 scrollTo(40, 1200):Web view 1 of browser was not scrolled back to (40, 1200): its scroll script failed (Error: The page went away.).",
      "1 :Web view 1 of browser was not scrolled back to (40, 1200): its restored page already showed (0, 300).",
      "1 :",
      "0 :"
    ].join("|"), results.join("|"));
  }

  @TestMethod
  public async putsTheTextARestoredPageStoodAtBackInItsPlaceAndGoesByTheScrollWhenThePageHasItNoMoreOrDidNotTellIt(): Promise<void> {
    const anchor = { tag: "p", check: 7, top: -4.5 };
    const results: string[] = [];
    for (const [told, answer, shown] of [[anchor, true, 300], [anchor, true, 1200], [anchor, false, 300], [anchor, null, 0], [null, true, 0], ["loading", true, 0]] as const) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      OpenWebViewTests.scrolled(harness.contents, 0, 1200);
      OpenWebViewTests.scrolled(fresh, 0, shown);
      harness.contents.loading = told === "loading";
      harness.contents.onIsolated = () => Promise.resolve(told);
      fresh.onIsolated = () => Object.isNull(answer) ? Promise.reject(new Error("The page went away.")) : Promise.resolve(answer);
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);

      await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      const scripts = fresh.isolated.map(t => t.includes(JSON.stringify(anchor)) ? "anchor" : t);
      results.push(`${scripts.join(",")}:${harness.logs.length}`);
    }

    Assert.areEqual("anchor:0|anchor:0|anchor:1|anchor,1998 scrollTo(0, 1200):1|1998 scrollTo(0, 1200):0|1998 scrollTo(0, 1200):0", results.join("|"));
  }

  @TestMethod
  public async scrollsNoRestoredPageBackOnceAnInputANavigationOrARedirectCameWhileItLoadedOrItsPageIsGoneOrUnreadButDoesAfterAPointerMove(): Promise<void> {
    const results: string[] = [];
    for (const step of ["mouseMove", "keyDown", "navigate", "redirect", "unread", "gone", "unreadAndGone", "close"]) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      let finish: () => void = () => undefined;
      fresh.restoreAnswer = () => new Promise(resolve => {
        finish = resolve;
      });
      OpenWebViewTests.scrolled(harness.contents, 0, 1200);
      OpenWebViewTests.scrolled(fresh, 0, 0);
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);
      await harness.open.bindAsync(fresh, true);

      if (step === "navigate")
        await harness.open.navigateAsync("https://example.com/c");
      else if (step === "redirect")
        fresh.restoredUrl = "https://example.com/elsewhere";
      else if (step === "unread" || step === "unreadAndGone")
        fresh.debugger.replies.set("Page.getLayoutMetrics", () => Promise.reject(new Error("The page went away.")));
      if (step === "gone" || step === "unreadAndGone")
        fresh.emit("destroyed");
      else if (step === "close")
        harness.open.close();
      else
        fresh.inputInPage(step);
      finish();
      await OpenWebViewTests.drainAsync();
      results.push(`${fresh.isolated.join(",")}:${harness.logs.join(",")}`);
    }

    const stopped = (reason: string): string => `:Web view 1 of browser was not scrolled back to (0, 1200): ${reason}.`;
    Assert.areEqual([
      "1998 scrollTo(0, 1200):",
      stopped("an input came while its page loaded"),
      stopped("a navigation came while its page loaded"),
      stopped("its page went to another address while it loaded"),
      stopped("its restored page did not answer where it was scrolled"),
      stopped("its page was replaced or closed while it loaded"),
      stopped("its page was replaced or closed while it loaded"),
      stopped("its page was replaced or closed while it loaded")
    ].join("|"), results.join("|"));
  }

  @TestMethod
  public async keepsNoScrollItCouldNotReadInTimeOrReadAsAPositionAndSoScrollsNothingBack(): Promise<void> {
    const results: string[] = [];
    const replies: (() => Promise<unknown>)[] = [
      () => new Promise(() => undefined),
      () => Promise.reject(new Error("The page went away.")),
      () => Promise.resolve({ cssLayoutViewport: { pageX: "0", pageY: 1200 } })
    ];
    for (const reply of replies) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      harness.contents.debugger.replies.set("Page.getLayoutMetrics", reply);
      OpenWebViewTests.scrolled(fresh, 0, 0);

      const keeping = harness.open.keepAsync();
      const waits = harness.waits.count(500);
      harness.waits.elapse(500);
      await keeping;
      OpenWebViewTests.destroy(harness);
      await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      results.push(`${waits} ${harness.waits.count(500)} ${fresh.isolated.join(",")}:${harness.logs.join(",")}`);
    }

    const unkept = "1 0 :Web view 1 of browser kept no scroll position: its page did not answer where it was scrolled within 500 ms, or answered no position, so it will not " +
      "be scrolled back once it moves.";
    Assert.areEqual([unkept, unkept, unkept].join("|"), results.join("|"));
  }

  @TestMethod
  public async scrollsARestoredPageThatLoadedBeforeItsViewHadASizeBackOnlyOnceItHasOneUnlessAnInputCameMeanwhileOrTheWaitFailedOrThePageWentAway(): Promise<void> {
    const results: string[] = [];
    for (const step of ["width", "height", "keyDown", "failed", "destroyed", "close", "replaced", "did-navigate", "render-process-gone"]) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      const sized = Promise.withResolvers<unknown>();
      OpenWebViewTests.scrolled(harness.contents, 0, 1200);
      fresh.debugger.replies.set("Page.getLayoutMetrics", () => Promise.resolve({
        cssLayoutViewport: { pageX: 0, pageY: 0, clientWidth: step === "width" ? 0 : 514, clientHeight: step === "width" ? 80 : 0 }
      }));
      fresh.onIsolated = () => sized.promise;
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);
      await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      const waiting = fresh.isolated.splice(0).map(t => t.includes("addEventListener('resize'") ? "waits" : t).join(",");

      fresh.debugger.replies.set("Page.getLayoutMetrics", () => Promise.resolve({ cssLayoutViewport: { pageX: 0, pageY: 0, clientWidth: 514, clientHeight: 80 } }));
      if (step === "keyDown")
        fresh.inputInPage(step);
      if (step === "failed")
        sized.reject(new Error("The page went away."));
      else if (step === "close")
        harness.open.close();
      else if (step === "replaced")
        await harness.open.bindAsync(new FakeWebView(9, 3, OpenWebViewHarness.PARTITION).contents);
      else if (["destroyed", "did-navigate", "render-process-gone"].includes(step))
        fresh.emit(step);
      else
        sized.resolve(undefined);
      await OpenWebViewTests.drainAsync();
      results.push(`${waiting};${fresh.isolated.join(",")}:${harness.logs.join(",")}`);
    }

    Assert.areEqual([
      "waits;1998 scrollTo(0, 1200):",
      "waits;1998 scrollTo(0, 1200):",
      "waits;:Web view 1 of browser was not scrolled back to (0, 1200): an input came while its page loaded.",
      "waits;:Web view 1 of browser was not scrolled back to (0, 1200): its restored page did not answer where it was scrolled.",
      "waits;:Web view 1 of browser was not scrolled back to (0, 1200): its page was replaced or closed while it loaded.",
      "waits;:Web view 1 of browser was not scrolled back to (0, 1200): its page was replaced or closed while it loaded.",
      "waits;:Web view 1 of browser was not scrolled back to (0, 1200): its page was replaced or closed while it loaded.",
      "waits;:Web view 1 of browser was not scrolled back to (0, 1200): a navigation came while its page loaded.",
      "waits;:Web view 1 of browser was not scrolled back to (0, 1200): its restored page did not answer where it was scrolled."
    ].join("|"), results.join("|"));
  }

  @TestMethod
  public async scrollsARestoredPageBackWhenItAnswersWhereItIsScrolledOnlyAfterTheKeepsLimit(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = OpenWebViewTests.rendererless();
    let answer: (value: unknown) => void = () => undefined;
    OpenWebViewTests.scrolled(harness.contents, 0, 1200);
    fresh.debugger.replies.set("Page.getLayoutMetrics", () => new Promise(resolve => {
      answer = resolve;
    }));
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);

    await harness.open.bindAsync(fresh, true);
    await OpenWebViewTests.drainAsync();
    const waits = harness.waits.count(500);
    harness.waits.elapse(500);
    await OpenWebViewTests.drainAsync();
    answer({ cssLayoutViewport: { pageX: 0, pageY: 0 } });
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("0 1998 scrollTo(0, 1200) 0", `${waits} ${fresh.isolated.join(",")} ${harness.logs.length}`);
  }

  @TestMethod
  public async scrollsARestoredPageBackWhenItsRestoreReportsAnErrorButItShowsTheKeptAddressAndNotWhenItShowsAnother(): Promise<void> {
    const results: string[] = [];
    for (const shown of ["https://example.com/a", "https://example.com/elsewhere"]) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      OpenWebViewTests.scrolled(harness.contents, 0, 1200);
      OpenWebViewTests.scrolled(fresh, 0, 0);
      fresh.restoreAnswer = () => {
        fresh.url = shown;
        return Promise.reject(new Error("ERR_FAILED (-2) loading 'https://example.com/a'"));
      };
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);

      await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      results.push(`${fresh.isolated.join(",")}:${harness.logs.join(",")}`);
    }

    Assert.areEqual([
      "1998 scrollTo(0, 1200):Web view 1 of browser restored its page with an error (Error: ERR_FAILED (-2) loading 'https://example.com/a') but shows the kept address, so it is " +
        "still scrolled back.",
      ":"
    ].join("|"), results.join("|"));
  }

  @TestMethod
  public async keepsTheScrollARestoredPageWasStillToBeScrolledBackToWhenItMovesAgainBeforeItLoaded(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = OpenWebViewTests.rendererless();
    const next = new FakeWebView(9, 3, OpenWebViewHarness.PARTITION).contents;
    next.debugger.replies.set("Page.enable", () => next.started.then(() => ({})));
    fresh.restoreAnswer = () => new Promise(() => undefined);
    OpenWebViewTests.scrolled(harness.contents, 0, 1200);
    OpenWebViewTests.scrolled(fresh, 0, 0);
    OpenWebViewTests.scrolled(next, 0, 0);
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    await harness.open.bindAsync(fresh, true);
    await OpenWebViewTests.drainAsync();
    fresh.url = "https://example.com/a";
    fresh.history = [fresh.url];
    fresh.index = 0;

    await harness.open.keepAsync();
    fresh.destroyed = true;
    fresh.emit("destroyed");
    await harness.open.bindAsync(next, true);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1998 scrollTo(0, 1200):Web view 1 of browser kept the scroll position (0, 1200) its restored page had not been scrolled back to yet, rather than where that " +
      "page showed.", `${next.isolated.join(",")}:${harness.logs.join(",")}`);
  }

  @TestMethod
  public async keepsWhereARestoredPageIsScrolledWhenItIsUsedNavigatedOrRedirectedBeforeItsScrollBackAndThenMovesAgain(): Promise<void> {
    const results: string[] = [];
    const changes: ((harness: OpenWebViewHarness, contents: FakeWebViewContents) => Promise<unknown>)[] = [
      (_harness, contents) => {
        contents.emit("input-event", {}, { type: "mouseWheel" });
        return Promise.resolve();
      },
      harness => harness.open.actAsync(WebViewAction.Reload),
      (_harness, contents) => {
        contents.url = "https://example.com/redirected";
        contents.history = [contents.url];
        contents.emit("did-navigate");
        return Promise.resolve();
      }
    ];
    for (const change of changes) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      const next = new FakeWebView(9, 3, OpenWebViewHarness.PARTITION).contents;
      next.debugger.replies.set("Page.enable", () => next.started.then(() => ({})));
      fresh.restoreAnswer = () => new Promise(() => undefined);
      OpenWebViewTests.scrolled(harness.contents, 0, 1200);
      OpenWebViewTests.scrolled(fresh, 0, 0);
      OpenWebViewTests.scrolled(next, 0, 0);
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);
      await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      fresh.url = "https://example.com/a";
      fresh.history = [fresh.url];
      fresh.index = 0;
      OpenWebViewTests.scrolled(fresh, 0, 300);
      await change(harness, fresh);

      await harness.open.keepAsync();
      fresh.destroyed = true;
      fresh.emit("destroyed");
      await harness.open.bindAsync(next, true);
      await OpenWebViewTests.drainAsync();
      results.push(`${next.isolated.join(",")}:${harness.logs.filter(t => t.includes("not been scrolled back to yet")).length}`);
    }

    Assert.areEqual("1998 scrollTo(0, 300):0|1998 scrollTo(0, 300):0|1998 scrollTo(0, 300):0", results.join("|"));
  }

  @TestMethod
  public async scrollsAPageWhoseRestoreReportsAnErrorBackOnlyOnceItStopsLoadingAndNotOnceTheViewCloses(): Promise<void> {
    const results: string[] = [];
    for (const isStopping of [true, false]) {
      const harness = await OpenWebViewTests.showAsync();
      const fresh = OpenWebViewTests.rendererless();
      OpenWebViewTests.scrolled(harness.contents, 0, 1200);
      OpenWebViewTests.scrolled(fresh, 0, 0);
      fresh.restoreAnswer = () => {
        fresh.url = "https://example.com/a";
        fresh.loading = true;
        return Promise.reject(new Error("ERR_ABORTED (-3) loading 'https://example.com/a'"));
      };
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);
      await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      const loading = fresh.isolated.join(",");
      harness.contents.emit("did-stop-loading");
      await OpenWebViewTests.drainAsync();
      const otherStopped = fresh.isolated.join(",");

      if (isStopping) {
        fresh.loading = false;
        fresh.emit("did-stop-loading");
      }
      else
        harness.open.close();
      await OpenWebViewTests.drainAsync();
      results.push(`${loading};${otherStopped};${fresh.isolated.join(",")}`);
    }

    Assert.areEqual(";;1998 scrollTo(0, 1200)|;;", results.join("|"));
  }

  @TestMethod
  public async scrollsBackToWhereItsLastKeepFoundThePageEvenWhenAnEarlierKeepsReadAnswersLater(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const fresh = OpenWebViewTests.rendererless();
    let answer: (value: unknown) => void = () => undefined;
    const answers: (() => Promise<unknown>)[] = [
      () => new Promise(resolve => {
        answer = resolve;
      }),
      () => Promise.resolve({ cssLayoutViewport: { pageX: 0, pageY: 1200 } })
    ];
    harness.contents.debugger.replies.set("Page.getLayoutMetrics", () => answers.shift()?.() ?? Promise.resolve({}));
    OpenWebViewTests.scrolled(fresh, 0, 0);

    const first = harness.open.keepAsync();
    await harness.open.keepAsync();
    answer({ cssLayoutViewport: { pageX: 0, pageY: 300 } });
    await first;
    OpenWebViewTests.destroy(harness);
    await harness.open.bindAsync(fresh, true);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1998 scrollTo(0, 1200)", fresh.isolated.join(","));
  }

  @TestMethod
  public async holdsThePagesFocusBeforeACallToThePageAndTellsTheWindowItEndedOnlyOnceThePagesRendererHasAnsweredARoundTripAfterIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    let reply: (value: unknown) => void = () => undefined;
    let roundTrip: (value: unknown) => void = () => undefined;
    const pressed = new Promise<void>(sent => {
      harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => new Promise(resolve => {
        reply = resolve;
        sent();
      }));
    });
    const reached = new Promise<void>(started => {
      harness.contents.onIsolated = () => {
        started();
        return new Promise(resolve => {
          roundTrip = resolve;
        });
      };
    });
    let isAnswered = false;

    const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 1000).finally(() => {
      isAnswered = true;
    });
    const whileSending = [...harness.inputs];
    await pressed;
    const order = harness.contents.debugger.sent.filter(t => t.method === OpenWebViewTests.FOCUS_EMULATION || t.method === OpenWebViewTests.MOUSE).map(t => `${t.method} ${JSON.stringify(t.params)}`);
    reply({});
    await reached;
    const whileRoundTrip = [[...harness.inputs], [...harness.contents.isolated], isAnswered];
    roundTrip(0);
    const answer = await answering;

    Assert.areEqual("[\"Start\"]", JSON.stringify(whileSending));
    Assert.areEqual(JSON.stringify([`${OpenWebViewTests.FOCUS_EMULATION} {"enabled":true}`, `${OpenWebViewTests.MOUSE} {"type":"mousePressed","x":4,"y":5}`]), JSON.stringify(order));
    Assert.areEqual(JSON.stringify([["Start"], ["main 0"], false]), JSON.stringify(whileRoundTrip));
    Assert.areEqual("1 {} none", OpenWebViewTests.describe(answer));
    Assert.areEqual("[\"Start\",\"End\"]", JSON.stringify(harness.inputs));
  }

  @TestMethod
  public async answersAPageCallWhoseEngineAnsweredBeforeTheRoundTripOnlyOnceTheMainFramesNavigationRequestWasReportedAndEndsTheWindowsNoticeAfterTheRoundTrip(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/" } });
    const release = OpenWebViewTests.holdRoundTrips(harness.contents);
    const engine = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => engine.promise);
    let reportedAtAnswer = -1;

    const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 4, y: 5 }, 1000).finally(() => {
      reportedAtAnswer = harness.events.length;
    });
    engine.resolve({});
    await OpenWebViewTests.drainAsync();
    const beforeRequest = reportedAtAnswer;
    harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "anchorClick", url: "https://example.com/next", disposition: "currentTab" });
    const answer = await answering;
    const inputsAtAnswer = [...harness.inputs];
    release();
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(-1, beforeRequest);
    Assert.areEqual(2, reportedAtAnswer);
    Assert.areEqual("1 {} none", OpenWebViewTests.describe(answer));
    Assert.areEqual("[\"Start\"]", JSON.stringify(inputsAtAnswer));
    Assert.areEqual("[\"Start\",\"End\"]", JSON.stringify(harness.inputs));
  }

  @TestMethod
  public async answersAPageCallWhoseMainFrameRequestedANavigationBeforeTheEngineAnsweredWithTheEnginesAnswerOnceItCame(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/" } });
    const release = OpenWebViewTests.holdRoundTrips(harness.contents);
    const engine = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => engine.promise);
    let isAnswered = false;

    const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 4, y: 5 }, 1000).finally(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    harness.contents.debugger.receive(OpenWebViewTests.STARTED, { frameId: "main", url: "https://example.com/next", loaderId: "2", navigationType: "differentDocument" });
    await OpenWebViewTests.drainAsync();
    const beforeEngine = isAnswered;
    engine.resolve({ handled: true });
    const answer = await answering;
    release();

    Assert.isFalse(beforeEngine);
    Assert.areEqual("1 {\"handled\":true} none", OpenWebViewTests.describe(answer));
  }

  @TestMethod
  public async answersAPageCallAtTheEnginesAnswerWhileTheMainFramesRequestedNavigationIsPendingUntilItCommitsStopsOrFails(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/" } });
    const release = OpenWebViewTests.holdRoundTrips(harness.contents);
    const ends: (() => void)[] = [
      () => harness.contents.show("https://example.com/next"),
      () => harness.contents.emit("did-stop-loading"),
      () => harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/next", true)
    ];
    const results: string[] = [];

    for (const [index, end] of ends.entries()) {
      harness.contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
      const beforeRequest = await OpenWebViewTests.isAnsweredBeforeRoundTripAsync(harness, index * 3 + 1);
      harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "scriptInitiated", url: "https://example.com/next", disposition: "currentTab" });
      const pending = await OpenWebViewTests.isAnsweredBeforeRoundTripAsync(harness, index * 3 + 2);
      end();
      const ended = await OpenWebViewTests.isAnsweredBeforeRoundTripAsync(harness, index * 3 + 3);
      results.push(`${beforeRequest} ${pending} ${ended}`);
      release();
      await OpenWebViewTests.drainAsync();
    }

    Assert.areEqual("false true false|false true false|false true false", results.join("|"));
  }

  @TestMethod
  public async answersPageCallsWhileTheMainFramesRequestedNavigationIsPendingWithoutTheFocusAndHoldsTheFocusOnceItsPageIsShown(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/" } });
    const release = OpenWebViewTests.holdRoundTrips(harness.contents);
    const focus = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => focus.promise);
    harness.contents.emit("did-start-navigation", { url: "https://example.com/next", isMainFrame: true, isSameDocument: false });
    harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "scriptInitiated", url: "https://example.com/next", disposition: "currentTab" });

    const countHolds = (): number => harness.contents.debugger.methods().filter(t => t === OpenWebViewTests.FOCUS_EMULATION).length;
    const first = await OpenWebViewTests.isAnsweredBeforeRoundTripAsync(harness, 1);
    const second = await OpenWebViewTests.isAnsweredBeforeRoundTripAsync(harness, 2);
    const whilePending = countHolds();
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/next" } });
    focus.resolve({});
    release();
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("true true", `${first} ${second}`);
    Assert.areEqual("0 1", `${whilePending} ${countHolds()}`);
  }

  @TestMethod
  public async sendsAPageCallWaitingForTheFocusOnceTheMainFrameRequestsANavigationAndWaitsForTheFocusOtherwise(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/" } });
    const release = OpenWebViewTests.holdRoundTrips(harness.contents);
    const focus = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => focus.promise);
    let isAnswered = false;

    const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000).finally(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    const whileFocusWaits = [isAnswered, harness.contents.debugger.methods().includes(OpenWebViewTests.MOUSE)];
    harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "scriptInitiated", url: "https://example.com/next", disposition: "currentTab" });
    await OpenWebViewTests.drainAsync();
    const onRequest = isAnswered;
    focus.resolve({});
    release();
    const answer = await answering;

    Assert.areEqual("[false,false] true", `${JSON.stringify(whileFocusWaits)} ${onRequest}`);
    Assert.areEqual("1 {} none", OpenWebViewTests.describe(answer));
  }

  @TestMethod
  public async waitsForTheRoundTripOfAPageCallWhenANavigationStartsInAnotherFrameOrSessionWithinTheDocumentOrBeforeTheMainFrameIsKnown(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    const release = OpenWebViewTests.holdRoundTrips(harness.contents);
    let isAnswered = false;

    const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 4, y: 5 }, 1000).finally(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "anchorClick", url: "https://example.com/next" });
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { type: "Navigation" });
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: 5, url: "https://example.com/" } });
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/" } });
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "child", parentId: "main", url: "https://example.com/frame" } });
    harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "child", reason: "anchorClick", url: "https://example.com/other" });
    harness.contents.debugger.receive(OpenWebViewTests.STARTED, { frameId: "main", url: "https://example.com/#part", loaderId: "1", navigationType: "sameDocument" });
    harness.contents.debugger.receive(OpenWebViewTests.STARTED, { frameId: "main", url: "https://example.com/", loaderId: "1", navigationType: "historySameDocument" });
    harness.contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "anchorClick", url: "https://example.com/next" }, "child-session");
    await OpenWebViewTests.drainAsync();
    const whileHeld = isAnswered;
    release();
    const answer = await answering;

    Assert.isFalse(whileHeld);
    Assert.areEqual("1 {} none", OpenWebViewTests.describe(answer));
  }

  @TestMethod
  public async learnsTheMainFrameFromTheModulesReadOfTheFrameTreeKeepingTheKnownOneWhenTheReadFailsOrNamesNoneAndNotForAPageItNoLongerShows(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    const trees: (() => Promise<unknown>)[] = [
      () => Promise.reject(new Error("Not attached.")),
      () => Promise.resolve([]),
      () => Promise.resolve({}),
      () => Promise.resolve({ frameTree: { frame: { id: 7 } } })
    ];
    const results: string[] = [];

    for (const [index, tree] of trees.entries()) {
      harness.contents.debugger.replies.set("Page.getFrameTree", tree);
      await harness.open.sendAsync(index + 1, "Page.getFrameTree", {}, 1000);
    }
    results.push(String(await OpenWebViewTests.isAnsweredOnRequestAsync(harness, harness.contents, 10)));
    harness.contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" }, childFrames: [] } }));
    await harness.open.sendAsync(11, "Page.getFrameTree", {}, 1000);
    harness.contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({}));
    await harness.open.sendAsync(12, "Page.getFrameTree", {}, 1000);
    results.push(String(await OpenWebViewTests.isAnsweredOnRequestAsync(harness, harness.contents, 13)));
    const late = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set("Page.getFrameTree", () => late.promise);
    void harness.open.sendAsync(14, "Page.getFrameTree", {}, 1000);
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    Assert.isTrue(await harness.open.bindAsync(fresh));
    late.resolve({ frameTree: { frame: { id: "main" } } });
    await OpenWebViewTests.drainAsync();
    results.push(String(await OpenWebViewTests.isAnsweredOnRequestAsync(harness, fresh, 15)));

    Assert.areEqual("false|true|false", results.join("|"));
  }

  @TestMethod
  public async letsThePersonsKeysReachThePageWhileACallToThePageIsOpenTheStatedLimit(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    let roundTrip: (value: unknown) => void = () => undefined;
    const reached = new Promise<void>(started => {
      harness.contents.onIsolated = () => {
        started();
        return new Promise(resolve => {
          roundTrip = resolve;
        });
      };
    });
    const before = harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));

    const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 4, y: 5 }, 1000);
    await reached;
    const during = [
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false)),
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("b", "KeyB", false, "keyUp"))
    ];
    roundTrip(0);
    await answering;

    Assert.areEqual("false|false,false", `${before}|${during.join(",")}`);
  }

  @TestMethod
  public async endsTheWindowsNoticeOfACallThatFailsOrWhoseRoundTripFailsOnlyOnceATimedOutCallLandsAndSendsNoneForKeysOrText(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.contents.debugger.replies.set("DOM.focus", () => Promise.reject(new Error("No node with that id.")));
    harness.contents.onIsolated = () => Promise.reject(new Error("The frame was removed."));

    const failed = await harness.open.sendAsync(1, "DOM.focus", { backendNodeId: 9 }, 1000);
    const roundTripFailed = await harness.open.sendAsync(2, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    let land: (value: unknown) => void = () => undefined;
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => new Promise(resolve => {
      land = resolve;
    }));
    harness.contents.onIsolated = () => Promise.resolve(0);
    const timing = harness.open.sendAsync(3, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
    harness.waits.elapse(1000);
    const timedOut = await timing;
    const afterTimeout = [...harness.inputs];
    const ended = new Promise<void>(resolve => {
      harness.onInput = () => {
        if (harness.inputs.length === 6)
          resolve();
      };
    });
    land({});
    await ended;
    await harness.open.sendAsync(4, "Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", modifiers: 0 }, 1000);
    await harness.open.sendAsync(5, "Input.insertText", { text: "a" }, 1000);

    Assert.areEqual("1 null Protocol|2 {} none|3 null TimedOut", [failed, roundTripFailed, timedOut].map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual(JSON.stringify(["Start", "End", "Start", "End", "Start"]), JSON.stringify(afterTimeout));
    Assert.areEqual(JSON.stringify(["Start", "End", "Start", "End", "Start", "End"]), JSON.stringify(harness.inputs));
    Assert.areEqual(3, harness.contents.isolated.length);
  }

  @TestMethod
  public async refusesAModulesFocusEmulationNamingTheRuleWhetherOrNotItIsDeclaredAndSendsNothing(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const undeclared = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    const answers = [
      await harness.open.sendAsync(1, OpenWebViewTests.FOCUS_EMULATION, { enabled: false }, 1000),
      await undeclared.open.sendAsync(2, OpenWebViewTests.FOCUS_EMULATION, { enabled: true }, 1000)
    ];

    Assert.areEqual("1 null NotAllowed|2 null NotAllowed", answers.map(t => OpenWebViewTests.describe(t)).join("|"));
    const rule = "The host owns focus emulation, so a module may not send Emulation.setFocusEmulationEnabled.";
    Assert.areEqual(`${rule}|${rule}`, answers.map(t => t.failure?.message ?? "none").join("|"));
    Assert.areEqual("[]", JSON.stringify([...harness.contents.debugger.sent, ...undeclared.contents.debugger.sent].filter(t => t.method === OpenWebViewTests.FOCUS_EMULATION)));
    Assert.areEqual("[]", JSON.stringify([...harness.inputs, ...undeclared.inputs]));
  }

  @TestMethod
  public async holdsThePagesFocusOnceForCallsToThePageNotForKeysOrTextReleasesItOnceAndHoldsItAgainAfterAReleaseAndForANewPageWhoseBindEndsTheOldPagesHold(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const emulations = (contents: typeof fresh): string => JSON.stringify(contents.debugger.sent.filter(t => t.method === OpenWebViewTests.FOCUS_EMULATION).map(t => t.params));
    const click = (call: number): Promise<WebViewAnswered> => harness.open.sendAsync(call, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);

    await harness.open.sendAsync(1, "Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", modifiers: 0 }, 1000);
    await harness.open.sendAsync(2, "Input.insertText", { text: "a" }, 1000);
    const beforePageCalls = emulations(harness.contents);
    await click(3);
    await click(4);
    harness.open.releaseFocus();
    harness.open.releaseFocus();
    await click(5);
    await harness.open.bindAsync(fresh);
    const detachedOnBind = harness.contents.debugger.detaches;
    harness.open.releaseFocus();
    await click(6);
    harness.open.releaseFocus();

    Assert.areEqual("[]", beforePageCalls);
    Assert.areEqual(JSON.stringify([{ enabled: true }, { enabled: false }, { enabled: true }]), emulations(harness.contents));
    Assert.areEqual(JSON.stringify([{ enabled: true }, { enabled: false }]), emulations(fresh));
    Assert.areEqual(1, detachedOnBind);
  }

  @TestMethod
  public async sendsACallToThePageWhenThePageRefusesTheHoldTriesTheHoldAgainNextTimeForgetsARefusedReleaseAndHoldsNothingOnACrashedPage(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const click = (call: number): Promise<WebViewAnswered> => harness.open.sendAsync(call, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
    harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => Promise.reject(new Error("Not supported.")));

    const refused = await click(1);
    harness.contents.debugger.replies.delete(OpenWebViewTests.FOCUS_EMULATION);
    const heldNext = await click(2);
    const releasing = new Promise<void>(reached => {
      harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => {
        reached();
        return Promise.reject(new Error("The page is gone."));
      });
    });
    harness.open.releaseFocus();
    await releasing;
    harness.contents.debugger.replies.delete(OpenWebViewTests.FOCUS_EMULATION);
    const heldAfterRelease = await click(3);
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    const afterCrash = await click(4);

    Assert.areEqual("1 {} none|2 {} none|3 {} none|4 null Crashed", [refused, heldNext, heldAfterRelease, afterCrash].map(t => OpenWebViewTests.describe(t)).join("|"));
    Assert.areEqual(JSON.stringify([{ enabled: true }, { enabled: true }, { enabled: false }, { enabled: true }]),
      JSON.stringify(harness.contents.debugger.sent.filter(t => t.method === OpenWebViewTests.FOCUS_EMULATION).map(t => t.params)));
    Assert.areEqual(3, harness.contents.debugger.sent.filter(t => t.method === OpenWebViewTests.MOUSE).length);
  }

  @TestMethod
  public async endsThePagesFocusHoldAndWaitsForItsAnswerBeforeEachLoadOfItsOwnAndHoldsItAgainForTheNextCall(): Promise<void> {
    const steps: string[] = [];
    for (const [name, moveAsync] of OpenWebViewTests.LOADS) {
      const harness = await OpenWebViewTests.holdFocusAsync();
      const ended = Promise.withResolvers<unknown>();
      harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => ended.promise);
      const calls = harness.contents.calls.length;

      const moving = moveAsync(harness.open);
      await OpenWebViewTests.drainAsync();
      const whileEnding = `${OpenWebViewTests.readHolds(harness.contents)} ${harness.contents.calls.length - calls}`;
      ended.resolve({});
      await moving;
      await OpenWebViewTests.clickAsync(harness, 2);
      const whileLoading = OpenWebViewTests.readHolds(harness.contents);
      harness.contents.emit("did-stop-loading");
      steps.push(`${name}: ${whileEnding}, ${harness.contents.calls.slice(calls).join(" ")}, ${whileLoading}, ${OpenWebViewTests.readHolds(harness.contents)}`);
    }

    Assert.areEqual([
      "address: true,false 0, load https://example.com/next, true,false, true,false,true",
      "back: true,false 0, back, true,false, true,false,true",
      "forward: true,false 0, forward, true,false, true,false,true",
      "reload: true,false 0, reload, true,false, true,false,true"
    ].join("|"), steps.join("|"));
  }

  @TestMethod
  public async loadsAfterAQuarterOfASecondWhenThePageDoesNotAnswerThatItsFocusHoldEnded(): Promise<void> {
    const started: string[] = [];
    for (const [name, moveAsync] of OpenWebViewTests.LOADS) {
      const harness = await OpenWebViewTests.holdFocusAsync();
      harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => new Promise(() => undefined));
      const calls = harness.contents.calls.length;

      const moving = moveAsync(harness.open);
      await OpenWebViewTests.drainAsync();
      const before = harness.contents.calls.length - calls;
      harness.waits.elapse(250);
      await moving;
      started.push(`${name} ${before} ${harness.contents.calls.length - calls}`);
    }

    Assert.areEqual("address 0 1|back 0 1|forward 0 1|reload 0 1", started.join("|"));
  }

  @TestMethod
  public async refusesALoadWhoseAddressIsNoLongerAllowedOnceTheFocusHoldEndedAndHoldsTheFocusForTheNextCall(): Promise<void> {
    const results: string[] = [];
    for (const [name, moveAsync] of OpenWebViewTests.LOADS) {
      const harness = await OpenWebViewTests.holdFocusAsync();
      const ended = Promise.withResolvers<unknown>();
      harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => ended.promise);
      const calls = harness.contents.calls.length;

      const moving = moveAsync(harness.open);
      await OpenWebViewTests.drainAsync();
      harness.open.setAllowedOrigins([]);
      ended.resolve({});
      const answer = await moving;
      await OpenWebViewTests.clickAsync(harness, 2);
      results.push(`${name} ${String(answer?.["kind"])} ${harness.contents.calls.length - calls} ${OpenWebViewTests.readHolds(harness.contents)}`);
    }

    Assert.areEqual(["address", "back", "forward", "reload"].map(t => `${t} Refused 0 true,false,true`).join("|"), results.join("|"));
  }

  @TestMethod
  public async movesOnTheNewPageWhenTheOldOneWasReplacedWhileItsFocusHoldEnded(): Promise<void> {
    const results: string[] = [];
    for (const isAllowed of [true, false]) {
      const harness = await OpenWebViewTests.holdFocusAsync();
      const ended = Promise.withResolvers<unknown>();
      harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => ended.promise);
      const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
      const calls = harness.contents.calls.length;

      const moving = harness.open.actAsync(WebViewAction.Back);
      await OpenWebViewTests.drainAsync();
      await harness.open.bindAsync(fresh);
      if (!isAllowed)
        harness.open.setAllowedOrigins([]);
      ended.resolve({});
      await moving;
      results.push(`${harness.contents.calls.slice(calls).filter(t => t === "back").length} ${OpenWebViewTests.readHolds(fresh)}`);
    }

    Assert.areEqual("0 |0 ", results.join("|"));
  }

  @TestMethod
  @TestData("GET", false)
  @TestData("POST", true)
  public async keepsANewDocumentFromReceivingThePreviousPagesBlur(method: string, timesOut: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync();
    const ended = Promise.withResolvers<unknown>();
    harness.contents.debugger.replies.set(OpenWebViewTests.FOCUS_EMULATION, () => ended.promise);
    const url = "https://example.com/linked";
    harness.contents.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
    const steps: string[] = [];

    const loading = harness.open.judgeRequestAsync({ id: 1, url, method, resourceType: "mainFrame" }).then(answer => steps.push(answer.cancel ? "refused" : "sent"));
    await OpenWebViewTests.drainAsync();
    steps.push(OpenWebViewTests.readHolds(harness.contents));
    if (timesOut)
      harness.waits.elapse(250);
    else
      ended.resolve({});
    await loading;

    Assert.areEqual("true,false|sent", steps.join("|"));
  }

  @TestMethod
  public async endsThePagesFocusHoldAsThePageStartsALoadItselfAndHoldsItForACallMeanwhileOnlyOnceTheNewestPageIsShown(): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync(OpenWebViewTests.NAVIGATIONS);
    const start = (loaderId: string, isSameDocument: boolean = false): void => {
      harness.contents.emit("did-start-navigation", { url: `https://example.com/${loaderId}`, isMainFrame: true, isSameDocument });
      harness.contents.debugger.receive(OpenWebViewTests.STARTED, { frameId: "main", url: `https://example.com/${loaderId}`, loaderId, navigationType: isSameDocument ? "sameDocument" : "differentDocument" });
    };
    const show = (loaderId: string): void => harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", loaderId, url: `https://example.com/${loaderId}` } });

    show("0");
    start("within", true);
    const within = OpenWebViewTests.readHolds(harness.contents);
    start("1");
    const started = OpenWebViewTests.readHolds(harness.contents);
    await OpenWebViewTests.clickAsync(harness, 2);
    start("2");
    show("1");
    const onEarlier = OpenWebViewTests.readHolds(harness.contents);
    show("2");
    const onNewest = OpenWebViewTests.readHolds(harness.contents);

    Assert.areEqual("true|true,false|true,false|true,false,true", [within, started, onEarlier, onNewest].join("|"));
  }

  @TestMethod
  @TestData("address")
  @TestData("reload")
  @TestData("back")
  @TestData("forward")
  public async namesTheLoadACallStartedInItsAnswerAndInTheStateOnceItsPageShows(kind: string): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();

    const first = await OpenWebViewTests.leaveAsync(harness, kind, true);
    const loading = OpenWebViewTests.readLoad(harness);
    OpenWebViewTests.showLoader(harness.contents, "call 1");
    const shown = OpenWebViewTests.readLoad(harness);
    OpenWebViewTests.startOwn(harness.contents, "link");
    OpenWebViewTests.showLoader(harness.contents, "link");
    const own = OpenWebViewTests.readLoad(harness);
    const second = await OpenWebViewTests.leaveAsync(harness, kind, true);
    OpenWebViewTests.showLoader(harness.contents, "call 2");

    Assert.areEqual("1 none 1 null 2 2", [first?.["load"], loading, shown, own, second?.["load"], OpenWebViewTests.readLoad(harness)].map(String).join(" "));
  }

  @TestMethod
  public async namesTheOlderLoadForItsPageThatShowsAfterANewerOneStartedAndNoneForAStop(): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();
    harness.contents.loading = true;

    await harness.open.navigateAsync("https://example.com/old");
    const newer = await harness.open.navigateAsync("https://example.com/new");
    OpenWebViewTests.showLoader(harness.contents, "call 1");
    const late = OpenWebViewTests.readLoad(harness);
    const stop = await harness.open.actAsync(WebViewAction.Stop);
    harness.contents.emit("did-stop-loading");

    Assert.areEqual("2 1 Started undefined 1", [newer?.["load"], late, stop?.["kind"], stop?.["load"], OpenWebViewTests.readLoad(harness)].map(String).join(" "));
  }

  @TestMethod
  @TestData("sameDocument", "main")
  @TestData("historySameDocument", "main")
  @TestData("historyDifferentDocument", "child")
  public async givesNoLoadToAMoveWithinThePageOrOfAFrameAlone(navigationType: string, frameId: string): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();
    await harness.open.navigateAsync("https://example.com/one");
    OpenWebViewTests.showLoader(harness.contents, "call 1");
    harness.contents.onNavigate = () => harness.contents.debugger.receive(OpenWebViewTests.STARTED, { frameId, url: "https://example.com/one#part", loaderId: "within", navigationType });

    const answer = await harness.open.navigateAsync("https://example.com/one#part");
    harness.contents.showInPage("https://example.com/one#part");

    Assert.areEqual("Started undefined 1", [answer?.["kind"], answer?.["load"], OpenWebViewTests.readLoad(harness)].map(String).join(" "));
  }

  @TestMethod
  public async namesTheLoadOfAnAddressThatFailedToOpenOnceItsErrorPageShows(): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();
    await harness.open.navigateAsync("https://example.com/one");
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", loaderId: "call 1", url: "chrome-error://chromewebdata/", unreachableUrl: "https://example.com/one" } });
    harness.contents.url = "https://example.com/one";

    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/one", true, 1, 1);

    Assert.areEqual("1", OpenWebViewTests.readLoad(harness));
  }

  @TestMethod
  public async keepsTheLoadOfAPageThatStaysWhileTheViewCannotHearTheEngineAndFindsThatOfOneThatCameMeanwhile(): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();
    await harness.open.navigateAsync("https://example.com/one");
    OpenWebViewTests.showLoader(harness.contents, "call 1");
    await harness.open.navigateAsync("https://example.com/two");
    const [enabled, tree] = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    harness.contents.debugger.replies.set("Page.enable", () => enabled.promise);
    harness.contents.debugger.replies.set("Page.getFrameTree", () => tree.promise);

    harness.contents.debugger.lose();
    harness.contents.title = "Renamed";
    harness.contents.emit("page-title-updated");
    const lost = OpenWebViewTests.readLoad(harness);
    harness.contents.show("https://example.com/two");
    const unheard = OpenWebViewTests.readLoad(harness);
    enabled.resolve({});
    await OpenWebViewTests.drainAsync();
    tree.resolve({ frameTree: { frame: { id: "main", loaderId: "call 2", url: "https://example.com/two" } } });
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1 none 2", `${lost} ${unheard} ${OpenWebViewTests.readLoad(harness)}`);
  }

  @TestMethod
  @TestData("error page", "call", "1")
  @TestData("error page", "link", "null")
  @TestData("error page", "unknown", "none")
  @TestData("blank page", "call", "1")
  @TestData("blank page", "link", "null")
  @TestData("blank page", "unknown", "none")
  public async givesAnAddressThatShowsAgainInANewPageItsOwnLoadNotThatOfThePageAfterIt(after: string, way: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();
    const { contents: first } = harness;
    if (way === "call") {
      await harness.open.navigateAsync("https://example.com/one");
      OpenWebViewTests.showLoader(first, "call 1");
    }
    if (way === "link") {
      OpenWebViewTests.startOwn(first, "link");
      OpenWebViewTests.showLoader(first, "link");
    }
    if (way === "unknown")
      first.show("https://example.com/plain");
    const address = first.url;
    const calls = first.calls.length;
    const later = await harness.open.navigateAsync("https://example.com/broken");
    first.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", loaderId: `call ${calls + 1}`, url: "chrome-error://chromewebdata/" } });
    if (after === "error page") {
      first.url = "https://example.com/broken";
      first.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/broken", true, 1, 1);
    }
    else
      first.show("about:blank");
    const shown = OpenWebViewTests.readLoad(harness);
    const { contents } = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);
    OpenWebViewTests.number(contents);
    harness.events.length = 0;

    await harness.open.bindAsync(contents);
    contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", loaderId: "call 1", url: address } });
    contents.show(address);

    Assert.areEqual(String(later?.["load"]), shown);
    Assert.areEqual(`load ${address}`, contents.calls.join(","));
    Assert.areEqual(expected, OpenWebViewTests.readLoad(harness));
  }

  @TestMethod
  @TestData("call 1", "1")
  @TestData("another", "none")
  @TestData("nothing", "none")
  @TestData("refused", "none")
  public async asksForTheFirstPageOfABrandNewViewSinceTheEngineNamesItOnlyThen(answer: string, expected: string): Promise<void> {
    const harness = OpenWebViewTests.saved();
    const { contents } = harness;
    OpenWebViewTests.number(contents);
    const enabled = Promise.withResolvers<unknown>();
    contents.debugger.replies.set("Page.enable", () => enabled.promise);
    const frame = { id: "main", url: "https://example.com/b", ...(answer === "nothing" ? {} : { loaderId: answer }) };
    contents.debugger.replies.set("Page.getFrameTree", () => answer === "refused" ? Promise.reject(new Error("Not attached.")) : Promise.resolve({ frameTree: { frame } }));
    harness.open.setAllowedOrigins(["https://example.com"]);

    const opening = harness.open.navigateAsync("https://example.com/b", true);
    const binding = harness.open.bindAsync(contents, true);
    await OpenWebViewTests.drainAsync();
    contents.emit("did-navigate", {}, "https://example.com/b");
    const early = OpenWebViewTests.readLoad(harness);
    enabled.resolve({});
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(`1 none ${expected}`, [(await opening)?.["load"], early, OpenWebViewTests.readLoad(harness)].join(" "));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async asksAgainForThePageThatCameWhileTheEngineWasLostAfterItNamedTheOneBefore(isErrorPage: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    const { contents } = harness;
    OpenWebViewTests.number(contents);
    const [first, second] = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    const answer = (enabled: Promise<unknown>, loaderId: string): void => {
      contents.debugger.replies.set("Page.enable", () => enabled);
      contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main", loaderId } } }));
    };
    harness.open.setAllowedOrigins(["https://example.com"]);
    answer(first.promise, "call 1");
    const opening = harness.open.navigateAsync("https://example.com/b", true);
    const binding = harness.open.bindAsync(contents, true);
    await OpenWebViewTests.drainAsync();
    contents.emit("did-navigate", {}, "https://example.com/b");
    first.resolve({});
    await Promise.all([opening, binding]);
    await OpenWebViewTests.drainAsync();
    const before = OpenWebViewTests.readLoad(harness);
    await harness.open.navigateAsync("https://example.com/next");

    answer(second.promise, "call 2");
    contents.debugger.lose();
    if (isErrorPage) {
      contents.showError("https://example.com/next");
      contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.com/next", true, 1, 1);
    }
    else
      contents.show("https://example.com/next");
    const unheard = OpenWebViewTests.readLoad(harness);
    second.resolve({});
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("1 none 2", `${before} ${unheard} ${OpenWebViewTests.readLoad(harness)}`);
  }

  @TestMethod
  public async givesTheLoadOnlyToTheAddressThatLoadedAmongThoseThatWaitedForThePage(): Promise<void> {
    const harness = new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.open.setAllowedOrigins(["https://example.com"]);
    OpenWebViewTests.number(harness.contents);
    const answers = ["opening", "older", "newer"].map(t => harness.open.navigateAsync(`https://example.com/${t}`, t === "opening"));

    await harness.open.bindAsync(harness.contents);
    OpenWebViewTests.showLoader(harness.contents, "call 1");

    Assert.areEqual("Started undefined,Started undefined,Started 1", (await Promise.all(answers)).map(t => `${String(t?.["kind"])} ${String(t?.["load"])}`).join(","));
    Assert.areEqual("load https://example.com/newer", harness.contents.calls.join(","));
    Assert.areEqual("1", OpenWebViewTests.readLoad(harness));
  }

  @TestMethod
  @TestData("call", "1")
  @TestData("link", "null")
  public async keepsTheLoadOfAPageThatShowsAgainInANewPageOfItsView(way: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();
    await harness.open.navigateAsync("https://example.com/one");
    OpenWebViewTests.showLoader(harness.contents, "call 1");
    if (way === "link") {
      OpenWebViewTests.startOwn(harness.contents, "link");
      OpenWebViewTests.showLoader(harness.contents, "link");
    }
    const { contents } = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);
    OpenWebViewTests.number(contents);

    await harness.open.bindAsync(contents);
    OpenWebViewTests.showLoader(contents, "call 1");

    Assert.areEqual(expected, OpenWebViewTests.readLoad(harness));
    Assert.areEqual(1, contents.calls.length);
  }

  @TestMethod
  public async namesTheReloadOfASentFormOnlyOnceThePersonLetsItGo(): Promise<void> {
    const harness = await OpenWebViewTests.openFormPageAsync();
    OpenWebViewTests.number(harness.contents);

    const answer = await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    await OpenWebViewTests.answerSendAgainAsync(harness, 1, WebViewBoxOutcome.Accepted);
    harness.contents.debugger.receive(OpenWebViewTests.STARTED, { frameId: "main", url: "https://example.com/sent", loaderId: "again", navigationType: "reload" });
    OpenWebViewTests.showLoader(harness.contents, "again");

    Assert.isTrue(Number.isSafeInteger(answer?.["load"]));
    Assert.areEqual(String(answer?.["load"]), OpenWebViewTests.readLoad(harness));
  }

  @TestMethod
  public async keepsTheLoadsNumberWhenItStartsAgainAfterTheEngineDroppedItForAnOlderPage(): Promise<void> {
    const harness = await OpenWebViewTests.showNumberedAsync();
    const { contents, open } = harness;
    const load = (id: number, page: string): IWebViewRequest => ({ id, url: `https://example.com/${page}`, resourceType: "mainFrame", method: "GET" });
    await open.navigateAsync("https://example.com/call-1");
    contents.loading = true;
    await open.judgeRequestAsync(load(1, "call-1"));
    await open.judgeResponseAsync({ ...load(1, "call-1"), statusCode: 200 });
    const answer = await open.navigateAsync("https://example.com/b");
    await open.judgeRequestAsync(load(2, "b"));
    OpenWebViewTests.showLoader(contents, "call 1");
    const late = OpenWebViewTests.readLoad(harness);

    open.noteRequestEnd(2, false, true);
    contents.loading = false;
    contents.emit("did-stop-loading");
    await OpenWebViewTests.drainAsync();
    OpenWebViewTests.showLoader(contents, "call 3");

    Assert.areEqual(3, contents.calls.filter(t => t.startsWith("load ")).length);
    Assert.areEqual("2 1 2", [answer?.["load"], late, OpenWebViewTests.readLoad(harness)].join(" "));
  }

  @TestMethod
  @TestData(false, true, "restore,load https://example.com/b")
  @TestData(false, false, "restore,load https://example.com/b")
  @TestData(true, true, "restore,load https://example.com/typed")
  @TestData(true, false, "restore,load https://example.com/typed")
  public async keepsTheLoadsNumberWhenAKeptHistoryCannotComeBackAndOnlyTheAddressLoads(isTyped: boolean, startsRestore: boolean, expected: string): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    contents.restoreAnswer = () => Promise.reject(new Error("The entries are invalid."));
    OpenWebViewTests.number(contents);
    const start = contents.onNavigate;
    contents.onNavigate = t => {
      if (startsRestore || t !== "restore")
        start(t);
    };

    const opening = harness.open.navigateAsync("https://example.com/b", true);
    const typed = isTyped ? harness.open.navigateAsync("https://example.com/typed", false, undefined, true) : opening;
    await harness.open.bindAsync(contents, true);
    await Condition.waitAsync(() => contents.calls.length > 1);
    OpenWebViewTests.showLoader(contents, startsRestore ? "call 2" : "call 1");

    Assert.areEqual(expected, contents.calls.map(t => t.startsWith("restore") ? "restore" : t).join(","));
    Assert.areEqual("1 1", `${String((await typed)?.["load"])} ${OpenWebViewTests.readLoad(harness)}`);
  }

  @TestMethod
  public async keepsTheLoadsNumberWhenItStartsAgainInANewProcessAfterAStuckPage(): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    OpenWebViewTests.number(harness.contents);

    const answer = await OpenWebViewTests.leaveAsync(harness, "address", true);
    await OpenWebViewTests.elapseStuckAsync(harness);
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    await OpenWebViewTests.drainAsync();
    OpenWebViewTests.showLoader(harness.contents, "call 2");

    Assert.areEqual("load https://example.com/b,stop,end process,load https://example.com/b", harness.contents.calls.join(","));
    Assert.areEqual("1 1", `${String(answer?.["load"])} ${OpenWebViewTests.readLoad(harness)}`);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async holdsThePagesFocusAgainAfterAMoveWithinItsDocumentAlsoWhileThePageStillLoads(isLoading: boolean): Promise<void> {
    const results: string[] = [];
    for (const moveAsync of [
      (open: OpenWebView) => open.actAsync(WebViewAction.Back),
      (open: OpenWebView) => open.actAsync(WebViewAction.Forward),
      (open: OpenWebView) => open.navigateAsync("https://example.com/second#part")
    ]) {
      const harness = await OpenWebViewTests.holdFocusAsync();
      harness.contents.loading = isLoading;
      await moveAsync(harness.open);
      harness.contents.emit("did-navigate-in-page", {}, "https://example.com/second#frame", false, 1, 2);
      const inFrame = harness.contents.loading ? await OpenWebViewTests.clickAsync(harness, 2).then(() => OpenWebViewTests.readHolds(harness.contents)) : "true,false";
      harness.contents.emit("did-navigate-in-page", {}, "https://example.com/second#part", true, 1, 1);
      await OpenWebViewTests.clickAsync(harness, 3);
      results.push(`${inFrame} ${OpenWebViewTests.readHolds(harness.contents)}`);
    }

    Assert.areEqual("true,false true,false,true|true,false true,false,true|true,false true,false,true", results.join("|"));
  }

  @TestMethod
  public async holdsThePagesFocusAgainAfterARefusedLinkOnAPageThatStillLoads(): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync();
    const { contents } = harness;
    contents.loading = true;
    contents.emit("did-start-navigation", { url: "https://example.org/", isMainFrame: true, isSameDocument: false });
    const isInFrame = contents.navigateFrame("https://example.org/", false);
    await OpenWebViewTests.clickAsync(harness, 2);
    const before = OpenWebViewTests.readHolds(contents);
    contents.emit("did-start-navigation", { url: "https://example.org/", isMainFrame: true, isSameDocument: false });
    contents.loading = false;
    contents.emit("did-stop-loading");
    contents.loading = true;
    const start = OpenWebViewTests.readHolds(contents);
    contents.emit("did-start-navigation", { url: "https://example.org/", isMainFrame: true, isSameDocument: false });
    const isRefused = contents.navigateFrame("https://example.org/", true);
    await OpenWebViewTests.clickAsync(harness, 3);

    Assert.areEqual("true true", `${isInFrame} ${isRefused}`);
    Assert.areEqual("true,false|true,false,true|true,false,true,false,true", `${before}|${start}|${OpenWebViewTests.readHolds(contents)}`);
  }

  @TestMethod
  @TestData("link", "https://example.com/next", true)
  @TestData("link", "https://example.com/next", false)
  @TestData("address", "https://example.com/next", true)
  @TestData("address", "https://example.com/next", false)
  @TestData("address", "https://example.com", true)
  @TestData("back", "https://example.com/first", true)
  @TestData("reload", "https://example.com/second", false)
  public async holdsThePagesFocusAgainAfterALoadIsRefusedAtItsRequestOnAPageThatStillLoads(kind: string, url: string, isRedirect: boolean): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync();
    const { contents, open, session } = harness;
    contents.loading = true;
    if (kind === "address")
      await open.navigateAsync(url);
    if (kind === "back")
      await open.actAsync(WebViewAction.Back);
    if (kind === "reload")
      await open.actAsync(WebViewAction.Reload);
    const address = new URL(url).href;
    contents.emit("did-start-navigation", { url: address, isMainFrame: true, isSameDocument: false });
    const page: IWebViewRequest = { id: 1, url: address, webContentsId: 7, resourceType: "mainFrame" };
    if (!isRedirect)
      session.addresses.set("example.com", ["10.0.0.1"]);
    const answers = [await OpenWebViewTests.allowsAsync(open, page)];
    if (isRedirect) {
      open.noteRedirect({ id: page.id, url: address, redirectURL: "https://example.org/" });
      answers.push(await OpenWebViewTests.allowsAsync(open, { ...page, url: "https://example.org/" }));
    }
    const before = OpenWebViewTests.readHolds(contents);
    await OpenWebViewTests.clickAsync(harness, 2);

    Assert.areEqual(isRedirect ? "true,false" : "false", answers.join(","));
    Assert.areEqual("true,false|true,false,true", `${before}|${OpenWebViewTests.readHolds(contents)}`);
  }

  @TestMethod
  public async refusesAPagesRequestBeforeTheViewHasItsWebContents(): Promise<void> {
    const { open } = new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS);
    open.setAllowedOrigins(["https://example.com"]);

    Assert.isFalse(await OpenWebViewTests.allowsAsync(open, { id: 1, url: "https://example.org/", resourceType: "mainFrame" }));
  }

  @TestMethod
  public async keepsThePagesFocusHoldOffWhenItLoadsADroppedAddressAgainUntilThatPageIsShown(): Promise<void> {
    const harness = await OpenWebViewTests.holdFocusAsync();
    const { contents, open } = harness;
    await open.navigateAsync("https://example.com/a");
    contents.loading = true;
    await open.navigateAsync("https://example.com/b");
    await OpenWebViewTests.clickAsync(harness, 2);
    contents.show("https://example.com/a");
    contents.loading = false;
    contents.emit("did-stop-loading");
    const again = `${contents.calls.filter(t => t === "load https://example.com/b").length} ${OpenWebViewTests.readHolds(contents)}`;
    contents.show("https://example.com/b");
    contents.emit("did-stop-loading");

    Assert.areEqual("2 true,false|true,false,true", `${again}|${OpenWebViewTests.readHolds(contents)}`);
  }

  @TestMethod
  public async endsACallToThePageWhoseGuestAMoveDestroysWhileItsCommandOrRoundTripIsPendingSoThePersonsLaterPressesAreNotTakenForTheCallsWhicheverGuestTheMoveBindsFirst(): Promise<void> {
    const results: string[] = [];
    for (const [isCommandPending, isBoundFirst] of [[false, false], [false, true], [true, false], [true, true]] as const) {
      const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
      const reached = new Promise<void>(started => {
        const pending = (): Promise<unknown> => {
          started();
          return new Promise(() => undefined);
        };
        if (isCommandPending)
          harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, pending);
        else
          harness.contents.onIsolated = pending;
      });
      const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
      await reached;
      const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
      await harness.open.keepAsync();
      if (isBoundFirst)
        await harness.open.bindAsync(fresh, true);
      OpenWebViewTests.destroy(harness);
      if (!isBoundFirst)
        await harness.open.bindAsync(fresh, true);
      await OpenWebViewTests.drainAsync();
      fresh.inputInPage("mouseDown");
      results.push(`${OpenWebViewTests.describe(await answering)} ${harness.inputs.join(",")}`);
    }

    Assert.areEqual(Array.from({ length: 4 }, () => "1 null Unavailable Start,End,Press").join("|"), results.join("|"));
  }

  @TestMethod
  public async endsEachCallToThePageOnceSoAGuestDestroyedWhileOneOfFourCallsIsOpenEndsOnlyThatOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    for (const call of [1, 2, 3])
      await harness.open.sendAsync(call, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    const reached = new Promise<void>(started => {
      harness.contents.onIsolated = () => {
        started();
        return new Promise(() => undefined);
      };
    });
    const answering = harness.open.sendAsync(4, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    await reached;

    OpenWebViewTests.destroy(harness);
    await answering;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("Start,End,Start,End,Start,End,Start,End", harness.inputs.join(","));
  }

  @TestMethod
  public async settlesTheInputOfACallWhoseCommandItsDestroyedGuestNeverAnswersSoThePersonsPressInACallOnTheNewGuestComesAsPress(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => new Promise(() => undefined));
    void harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
    await OpenWebViewTests.drainAsync();
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    await harness.open.bindAsync(fresh, true);
    await OpenWebViewTests.drainAsync();
    let roundTrip: (value: unknown) => void = () => undefined;
    const reached = new Promise<void>(started => {
      fresh.onIsolated = () => {
        started();
        return new Promise(resolve => {
          roundTrip = resolve;
        });
      };
    });

    const answering = harness.open.sendAsync(2, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    await reached;
    fresh.inputInPage("mouseDown");
    roundTrip(0);
    await answering;

    Assert.areEqual("Start,End,Start,Press,End", harness.inputs.join(","));
  }

  @TestMethod
  public async endsTheOldGuestsCallToThePageWhenAMoveBindsTheNewGuestFirstSoAPressOnTheNewGuestBeforeTheOldIsDestroyedIsThePersonsOwn(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const reached = new Promise<void>(started => {
      harness.contents.onIsolated = () => {
        started();
        return new Promise(() => undefined);
      };
    });
    void harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
    await reached;
    const fresh = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;

    await harness.open.bindAsync(fresh, true);
    await OpenWebViewTests.drainAsync();
    fresh.inputInPage("mouseDown");
    const between = harness.inputs.join(",");
    OpenWebViewTests.destroy(harness);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("Start,End,Press|Start,End,Press", [between, harness.inputs.join(",")].join("|"));
  }

  @TestMethod
  public async tellsTheWindowOfEachPressOfThePersonInThePageAlsoWhileACallToThePageIsOpenButNotOfTheRelaysOwnPress(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const roundTrips: ((value: unknown) => void)[] = [];
    harness.contents.onIsolated = () => new Promise(resolve => roundTrips.push(resolve));
    harness.contents.debugger.replies.set(OpenWebViewTests.MOUSE, () => {
      harness.contents.inputInPage("mouseDown");
      return Promise.resolve({});
    });

    harness.contents.inputInPage("mouseDown");
    const answering = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
    await Condition.waitAsync(() => roundTrips.length >= 1);
    for (const type of ["mouseDown", "mouseUp", "touchStart", "rawKeyDown"])
      harness.contents.inputInPage(type);
    await Condition.waitAsync(() => roundTrips.length === 2);
    roundTrips.splice(0).forEach(t => t(0));
    await answering;
    harness.contents.inputInPage("mouseDown");

    Assert.areEqual(JSON.stringify(["Press", "Start", "Press", "Press", "End", "Press"]), JSON.stringify(harness.inputs));
  }

  @TestMethod
  public async tellsTheWindowOfThePersonsPressThatLandsDuringARelayedPressOrMoveButNotOfThePressesTheRelaySent(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const emit = (types: readonly string[]): void => {
      for (const type of types)
        harness.contents.inputInPage(type);
    };
    const sendAsync = async (call: number, method: string, params: JsonObject, during: readonly string[], afterward: readonly string[] = []): Promise<void> => {
      harness.contents.debugger.replies.set(method, () => {
        emit(during);
        return Promise.resolve({});
      });
      let unsent = afterward;
      harness.contents.onIsolated = () => {
        emit(unsent);
        unsent = [];
        return Promise.resolve(0);
      };
      await harness.open.sendAsync(call, method, params, 1000);
    };

    await sendAsync(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, ["mouseDown", "mouseDown"]);
    await sendAsync(2, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, [], ["mouseDown"]);
    await sendAsync(3, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, ["mouseDown"]);
    await sendAsync(4, "Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [] }, ["touchStart"]);
    await sendAsync(5, "Input.synthesizeTapGesture", { x: 1, y: 1 }, ["mouseDown"]);

    Assert.areEqual(JSON.stringify(["Start", "Press", "End", "Start", "Press", "End", "Start", "Press", "End", "Start", "End", "Start", "End"]), JSON.stringify(harness.inputs));
  }

  @TestMethod
  public async takesEachTouchPointOfARelayedTouchForTheRelaysAndCountsNoPressOfThePersonsAsRecentWhileARelayedKeyIsUnanswered(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS_AND_WINDOWS).startAsync();
    const reply = (method: string, types: readonly string[]): void => {
      harness.contents.debugger.replies.set(method, () => {
        for (const type of types)
          harness.contents.inputInPage(type);
        return Promise.resolve({});
      });
    };
    reply("Input.dispatchTouchEvent", ["touchStart", "touchStart"]);
    reply("Input.dispatchKeyEvent", ["mouseDown"]);

    await harness.open.sendAsync(1, "Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }, 1000);
    await harness.open.sendAsync(2, "Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", modifiers: 0 }, 1000);
    harness.contents.openWindow("https://example.com/new");

    Assert.areEqual(JSON.stringify(["Start", "End"]), JSON.stringify(harness.inputs));
    Assert.isTrue(harness.describe().includes("\"hadRecentInput\":false"), harness.describe());
    Assert.isTrue(harness.describe().includes("\"fromPress\":false"), harness.describe());
  }

  @TestMethod
  public async takesOnlyTheNewPointsOfARelayedTouchForTheRelaysSoThePersonsPressWhileAFingerIsAddedToAHeldOneIsTold(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const sendAsync = async (call: number, type: string, touchPoints: readonly JsonObject[], during: readonly string[]): Promise<void> => {
      harness.contents.debugger.replies.set("Input.dispatchTouchEvent", () => {
        for (const event of during)
          harness.contents.inputInPage(event);
        return Promise.resolve({});
      });
      await harness.open.sendAsync(call, "Input.dispatchTouchEvent", { type, touchPoints: [...touchPoints] }, 1000);
    };

    await sendAsync(1, "touchStart", [{ id: 1, x: 1, y: 1 }], ["touchStart"]);
    await sendAsync(2, "touchStart", [{ id: 1, x: 1, y: 1 }, { id: 2, x: 2, y: 2 }], ["touchStart", "touchStart"]);
    await sendAsync(3, "touchEnd", [], []);
    await sendAsync(4, "touchStart", [{ id: 1, x: 1, y: 1 }], ["touchStart", "touchStart"]);

    Assert.areEqual(JSON.stringify(["Start", "End", "Start", "Press", "End", "Start", "End", "Start", "Press", "End"]), JSON.stringify(harness.inputs));
  }

  private static async linkAsync(harness: OpenWebViewHarness, name: string | null): Promise<void> {
    if (!Object.isNull(name)) {
      harness.time += 1000;
      harness.contents.emit("update-target-url", {}, name === String.empty ? name : `https://example.com/${name}`);
    }
    harness.waits.elapse(16);
    await yieldTurn();
  }

  private static holdPage(harness: OpenWebViewHarness): HeldPage {
    const held = new HeldPage();
    harness.filterCaller.answered = held.filter.promise;
    harness.filterCaller.cuts.set(OpenWebViewTests.CUT_PAGE.url, new WebViewCutAddress("https://example.com/"));
    harness.contents.debugger.replies.set("Network.setCookieControls", () => held.controls.promise);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);
    harness.open.setAllowedOrigins(["https://example.com"]);
    return held;
  }

  private static async replaceContentsAsync(harness: OpenWebViewHarness): Promise<FakeWebViewContents> {
    const { contents } = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION);
    await harness.open.bindAsync(contents);
    harness.events.length = 0;
    return contents;
  }

  private static readCookieControls(contents: FakeWebViewContents): string {
    return contents.debugger.sent.filter(t => t.method === "Network.setCookieControls").map(t => String(Reflect.get(t.params, "enableThirdPartyCookieRestriction"))).join(",");
  }

  private static async openRouterAsync(): Promise<OpenWebViewHarness> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    await harness.open.navigateAsync(OpenWebViewTests.ROUTER, false, undefined, true, false, true);
    const page = { id: 1, url: OpenWebViewTests.ROUTER, resourceType: "mainFrame", ip: "192.168.1.1" };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync(page));
    harness.contents.show(OpenWebViewTests.ROUTER);
    return harness;
  }

  private static async openNasAsync(): Promise<OpenWebViewHarness> {
    const harness = await OpenWebViewTests.createLocalHarness().startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("nas", ["192.168.1.20"]);
    await harness.open.navigateAsync("http://nas/", false, undefined, true, false, true);
    const page = { id: 1, url: "http://nas/", resourceType: "mainFrame", ip: "192.168.1.20" };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isTrue(await harness.open.allowsResponseAsync(page));
    harness.contents.show("http://nas/");
    return harness;
  }

  private static async leaveSiteAsync(harness: OpenWebViewHarness, site: string, way: string): Promise<string> {
    const lead = new WebViewPageLead("https://example.org", null);
    if (way === "restored") {
      const bound = harness.open.bindAsync(harness.contents, true);
      await harness.open.navigateAsync("about:blank", true);
      await bound;
      return site;
    }
    await harness.startAsync();
    await harness.open.navigateAsync(site, false, undefined, true, false, false, way === "load" ? null : lead);
    if (way === "load")
      return site;
    await OpenWebViewTests.allowsAsync(harness.open, { id: 1, url: site, resourceType: "mainFrame" });
    harness.contents.show(site);
    if (way === "download") {
      await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url: `${site}file`, resourceType: "mainFrame" });
      await harness.open.actAsync(WebViewAction.Reload, harness.open.personPolicy);
      return site;
    }
    if (way === "changed") {
      harness.contents.showInPage(`${site}changed`);
      await harness.open.actAsync(WebViewAction.Reload, harness.open.personPolicy);
      return `${site}changed`;
    }
    await OpenWebViewTests.allowsAsync(harness.open, { id: 2, url: `${site}next`, resourceType: "mainFrame" });
    harness.contents.show(`${site}next`);
    if (way === "back")
      await harness.open.actAsync(WebViewAction.Back, harness.open.personPolicy, true);
    return site;
  }

  private static createUnlimitedHarness(waitForPortsAsync: () => Promise<void> = () => Promise.resolve()): OpenWebViewHarness {
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(), true, waitForPortsAsync);
    harness.open.setAllowedOrigins([], true);
    for (const [name, addresses] of OpenWebViewTests.LOCAL_ADDRESSES)
      harness.session.addresses.set(name, [...addresses]);
    return harness;
  }

  private static createLocalHarness(saved: WebViewSavedSession | null = null): OpenWebViewHarness {
    return new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", saved, true, !Object.isNull(saved), new SiteGate(), true);
  }

  private static async moveAsAPageAppearsAsync(action: WebViewAction, isEarly: boolean, meanwhile: string): Promise<string> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const { contents } = harness;
    const next = new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents;
    const [first, second] = [Promise.withResolvers<string[]>(), Promise.withResolvers<string[]>()];
    const page = { id: 22, url: "https://third.example/", webContentsId: 7, resourceType: "mainFrame", method: "GET", statusCode: 200 };
    const answerAsync = async (): Promise<void> => {
      Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
      Assert.isTrue(await harness.open.allowsResponseAsync(page));
    };
    harness.open.setAllowedOrigins([], true);
    for (const [index, name] of ["third.example", "fourth.example"].entries())
      harness.session.addresses.set(name, [`93.184.216.${35 + index}`]);
    harness.session.lookups.set("slow.example", first.promise);
    for (const url of ["https://first.example/", "https://slow.example/one", page.url, "https://slow.example/two"])
      contents.show(url);
    contents.showEntry(-1);
    const { goBack, goForward } = contents;
    contents.goBack = () => {
      goBack.call(contents);
      contents.index -= 1;
    };
    contents.goForward = () => {
      goForward.call(contents);
      contents.index += 1;
    };
    contents.loading = true;
    contents.calls.length = 0;
    const listMoves = (): string => [...contents.calls, ...next.calls].filter(t => t === "back" || t === "forward").join(",");
    const addresses = [meanwhile.includes("refused") ? "127.0.0.1" : "93.184.216.34"];

    if (!isEarly)
      await answerAsync();
    const moving = [harness.open.actAsync(action)];
    await OpenWebViewTests.drainAsync();
    if (meanwhile.startsWith("two presses")) {
      harness.session.lookups.set("slow.example", second.promise);
      moving.push(harness.open.actAsync(action));
      await OpenWebViewTests.drainAsync();
    }
    if (isEarly)
      await answerAsync();
    harness.session.lookups.set("slow.example", Promise.resolve(addresses));
    first.resolve(addresses);
    await OpenWebViewTests.drainAsync();
    Assert.areEqual(String.empty, listMoves());

    if (meanwhile.startsWith("Stop"))
      await harness.open.actAsync(WebViewAction.Stop);
    if (meanwhile === "Reload")
      await harness.open.actAsync(WebViewAction.Reload);
    if (meanwhile.includes("a second press"))
      moving.push(harness.open.actAsync(action));
    if (meanwhile === "a newer address")
      await harness.open.navigateAsync("https://fourth.example/");
    if (meanwhile === "a site no longer allowed")
      harness.open.setAllowedOrigins(["https://third.example"], false);
    if (meanwhile.startsWith("another view")) {
      [next.history, next.index] = [[...contents.history], contents.index];
      next.showEntry(0);
      void harness.open.bindAsync(next);
      await OpenWebViewTests.drainAsync();
    }
    if (meanwhile.startsWith("another entry"))
      contents.history[contents.index + (action === WebViewAction.Back ? -1 : 1)] = "https://fourth.example/";
    if (meanwhile.endsWith("no page"))
      harness.waits.elapse(1_000);
    else
      contents.showEntry(0);
    await OpenWebViewTests.drainAsync();
    Assert.areEqual(0, harness.waits.count(1_000));
    second.resolve(addresses);
    const answers = await Promise.all(moving);
    return `${answers.map(t => String(t?.["kind"])).join(",")}; ${listMoves()}`;
  }

  private static async allowsAsync(open: OpenWebView, request: IWebViewRequest): Promise<boolean> {
    return !(await open.judgeRequestAsync(request)).cancel;
  }

  private static answerAccessKeys(harness: OpenWebViewHarness, evaluate: (frame: string) => Promise<unknown>): void {
    const debuggee = harness.contents.debugger;
    debuggee.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" }, childFrames: [{ frame: { id: "child" } }] } }));
    debuggee.replies.set("Page.createIsolatedWorld", params => Promise.resolve({ executionContextId: Reflect.get(params, "frameId") === "main" ? 1 : 2 }));
    debuggee.replies.set("Runtime.evaluate", params => {
      const frame = ["main", "child"][Number(Reflect.get(params, "contextId")) - 1];
      return Object.isUndefined(frame) ? Promise.reject(new Error("Cannot find context with specified id")) : evaluate(frame);
    });
  }

  private static async pressButtonAsync(harness: OpenWebViewHarness, type: string, button: string): Promise<void> {
    harness.contents.emit("before-mouse-event", {}, { type, button, x: 4, y: 5, globalX: 4, globalY: 5 });
    await OpenWebViewTests.drainAsync();
  }

  private static async clickButtonAsync(harness: OpenWebViewHarness, button: string): Promise<void> {
    await OpenWebViewTests.pressButtonAsync(harness, "mouseDown", button);
    await OpenWebViewTests.pressButtonAsync(harness, "mouseUp", button);
  }

  private static async tellHistoryAsync(harness: OpenWebViewHarness, press: string, isTaken: boolean, session: string = String.empty): Promise<void> {
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press, isTaken }) }, session);
    await OpenWebViewTests.drainAsync();
  }

  private static scroll(harness: OpenWebViewHarness, phase: string): void {
    harness.contents.emit("input-event", {}, { type: `gestureScroll${phase}` });
  }

  private static swipe(harness: OpenWebViewHarness, sideways: number, session: string = String.empty): void {
    const isInner = session !== String.empty;
    harness.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ sideways, down: 0, isFree: true, isInner }) }, session);
  }

  private static async showFramesAsync(harness: OpenWebViewHarness): Promise<void> {
    const { contents } = harness;
    contents.history = ["https://example.com/1", "https://example.com/2", "https://example.com/3"];
    contents.index = 1;
    contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 1 }));
    contents.debugger.replies.set("DOM.getFrameOwner", () => Promise.resolve({ backendNodeId: 4 }));
    contents.debugger.replies.set("DOM.resolveNode", () => Promise.resolve({ object: { objectId: "owner" } }));
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "main", url: "https://example.com/2" } });
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "child", parentId: "main", url: "https://other.example/" } }, "other");
    await OpenWebViewTests.drainAsync();
  }

  private static async pressAltAsync(harness: OpenWebViewHarness, key: string, code: string, isControl: boolean = false): Promise<boolean> {
    const isPrevented = harness.contents.prevent("before-input-event", { ...OpenWebViewTests.input(key, code, isControl), alt: true });
    await OpenWebViewTests.drainAsync();
    return isPrevented;
  }

  @TestMethod
  public async restoresASavedSessionInPlaceOfTheFirstNavigationOnceTheViewsOriginsAreKnown(): Promise<void> {
    const harness = OpenWebViewTests.saved(new ScrollPosition(0, 300));
    const contents = OpenWebViewTests.rendererless();
    OpenWebViewTests.scrolled(contents, 0, 0);

    const binding = harness.open.bindAsync(contents, true);
    await OpenWebViewTests.drainAsync();
    const before = contents.calls.join(",");
    harness.open.setAllowedOrigins(["https://example.com"]);
    const navigated = await harness.open.navigateAsync("https://example.com/home", true);
    const isBound = await binding;
    await Condition.waitAsync(() => contents.isolated.length > 0);
    const second = await harness.open.navigateAsync("https://example.com/next");

    Assert.areEqual(String.empty, before);
    Assert.isTrue(isBound);
    Assert.areEqual("{\"kind\":\"Started\",\"load\":1}|{\"kind\":\"Started\"}", `${JSON.stringify(navigated)}|${JSON.stringify(second)}`);
    Assert.areEqual("restore 1 https://example.com/a state a https://example.com/b state b,load https://example.com/next", contents.calls.join(","));
    Assert.isTrue(contents.isolated.join(",").includes("300"), contents.isolated.join(","));
    Assert.isFalse(harness.open.isSessionPending);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async keepsTheOpeningPolicyForBothTheSavedPageAndItsFallback(wasPublic: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    const contents = OpenWebViewTests.rendererless();
    harness.open.setAllowedOrigins([], wasPublic);
    const opening = harness.open.navigateAsync("https://example.com/home", true);

    harness.open.setAllowedOrigins([]);
    harness.open.setAllowedOrigins([], true);
    await harness.open.bindAsync(contents, true);

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "https://example.com" }), JSON.stringify(await opening));
    Assert.areEqual(String.empty, contents.calls.join(","));
  }

  @TestMethod
  public async holdsASavedSessionWhileSitesAreClosedAndLeavesItAsItWasWhenTheViewCloses(): Promise<void> {
    const harness = OpenWebViewTests.saved(null, new SiteGate(false, true));
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    const navigation = harness.open.navigateAsync("https://example.com/home", true);
    const binding = harness.open.bindAsync(contents, true);
    await Condition.waitAsync(() => harness.inputs.length === 2);

    harness.open.saveSession();
    harness.open.close();
    const answer = await navigation;
    await binding;

    Assert.isNull(answer);
    Assert.areEqual("SitesHeld,SitesHeld", harness.inputs.join(","));
    Assert.areEqual("stop", contents.calls.join(","));
    Assert.areEqual(0, harness.record.writes.length);
  }

  @TestMethod
  @TestData(true, "SitesHeld,SitesLeft")
  @TestData(false, "")
  public async loadsABlankPageInPlaceOfAHeldSavedSession(isHeldFirst: boolean, inputs: string): Promise<void> {
    const harness = OpenWebViewTests.saved(null, new SiteGate(false));
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    const asked: Promise<JsonObject | null>[] = [];
    if (!isHeldFirst)
      asked.push(harness.open.navigateAsync("about:blank"));
    const binding = harness.open.bindAsync(contents, true);
    if (isHeldFirst) {
      await Condition.waitAsync(() => harness.inputs.length === 1);
      asked.push(harness.open.navigateAsync("about:blank"));
    }
    const answers = await Promise.all(asked);
    await binding;

    Assert.areEqual("[{\"kind\":\"Started\"}]", JSON.stringify(answers));
    Assert.areEqual("load about:blank", contents.calls.join(","));
    Assert.areEqual(inputs, harness.inputs.join(","));
  }

  @TestMethod
  public async loadsABlankPageAtOnceAnsweringTheAddressesHeldBeforeItAndHoldsTheNextOne(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(false)).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);

    const held = ["https://example.com/a", "https://example.com/b"].map(t => harness.open.navigateAsync(t));
    const answers = await Promise.all([harness.open.navigateAsync("about:blank"), ...held]);
    void harness.open.navigateAsync("https://example.com/c");

    Assert.areEqual(JSON.stringify(answers.map(() => ({ kind: "Started" }))), JSON.stringify(answers));
    Assert.areEqual("load about:blank", harness.contents.calls.filter(t => t.startsWith("load")).join(","));
    Assert.areEqual("SitesHeld,SitesHeld,SitesLeft,SitesHeld", harness.inputs.join(","));
  }

  @TestMethod
  public async refusesWhatIsNoAddressAtOnceWhileSitesAreClosed(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(false)).startAsync();

    const answer = await harness.open.navigateAsync("not an address");

    Assert.areEqual("Refused", JsonReader.fromValue(answer).readString("kind"));
    Assert.areEqual(String.empty, harness.inputs.join(","));
    Assert.isFalse(harness.contents.calls.some(t => t.startsWith("load")));
  }

  @TestMethod
  public async endsAHeldNavigationWhenItsViewClosesWithoutLoadingAnything(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(false)).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);

    const navigation = harness.open.navigateAsync("https://example.com/a");
    harness.open.close();
    const answers = [await navigation, await harness.open.navigateAsync("https://example.com/b")];

    Assert.areEqual("[null,null]", JSON.stringify(answers));
    Assert.areEqual("SitesHeld", harness.inputs.join(","));
    Assert.isFalse(harness.contents.calls.some(t => t.startsWith("load")));
  }

  @TestMethod
  public async restoresASavedSessionForANavigationAskedBeforeItsPageCame(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const navigation = harness.open.navigateAsync("https://example.com/home", true);
    const contents = OpenWebViewTests.rendererless();

    await harness.open.bindAsync(contents, true);

    Assert.areEqual("{\"kind\":\"Started\",\"load\":1}", JSON.stringify(await navigation));
    Assert.areEqual("restore 1 https://example.com/a state a https://example.com/b state b", contents.calls.join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async loadsATypedAddressAfterAnAgentsCallRestoredTheSessionAndPassesOverOnlyTheOpeningNavigation(opensFirst: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    const answer = await harness.open.sendAsync(1, "Page.captureScreenshot", { format: "png" }, 1000);
    await binding;
    const opening = opensFirst ? await harness.open.navigateAsync("https://example.com/home", true) : null;
    const restored = contents.calls.join(",");
    const typed = await harness.open.navigateAsync("https://example.com/typed");
    const late = await harness.open.navigateAsync("https://example.com/home", true);

    Assert.isNull(answer.failure);
    Assert.areEqual(opensFirst ? "{\"kind\":\"Started\"}" : "null", JSON.stringify(opening));
    Assert.areEqual("restore 1 https://example.com/a state a https://example.com/b state b", restored);
    Assert.areEqual("{\"kind\":\"Started\"},{\"kind\":\"Started\"}", [typed, late].map(t => JSON.stringify(t)).join(","));
    Assert.areEqual(`${restored},load https://example.com/typed`, contents.calls.join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async loadsATypedAddressInsteadOfASessionItHasntRestoredYetWhetherTheOpeningNavigationCameBeforeOrAfterIt(opensFirst: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();

    const navigations = [opensFirst, !opensFirst].map(t => harness.open.navigateAsync(t ? "https://example.com/home" : "https://example.com/typed", t));
    await harness.open.bindAsync(contents, true);
    const answers = await Promise.all(navigations);

    Assert.areEqual("{\"kind\":\"Started\"},{\"kind\":\"Started\"}", answers.map(t => JSON.stringify(t)).join(","));
    Assert.areEqual("load https://example.com/typed", contents.calls.join(","));
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  public async keepsATypedAddressThatLoadedWhileTheOpeningNavigationStillLookedItsHostUp(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.org", lookup.promise);
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);

    const opening = harness.open.navigateAsync("https://example.org/home", true);
    await harness.open.navigateAsync("https://example.com/typed");
    lookup.resolve(["93.184.216.34"]);
    const answer = await opening;

    Assert.areEqual("{\"kind\":\"Started\"}", JSON.stringify(answer));
    Assert.areEqual("load https://example.com/typed", harness.contents.calls.join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async keepsATypedAddressThatLoadedWhileAnOpeningNavigationAskedBeforeThePageCameLookedItsHostUp(hasSession: boolean): Promise<void> {
    const harness = hasSession ? OpenWebViewTests.saved() : new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.org", lookup.promise);
    harness.session.addresses.set("example.net", ["93.184.216.34"]);
    harness.open.setAllowedOrigins(["https://example.org", "https://example.net"]);
    const contents = OpenWebViewTests.rendererless();

    const opening = harness.open.navigateAsync("https://example.org/home", true);
    const binding = harness.open.bindAsync(contents, true);
    await OpenWebViewTests.drainAsync();
    const typed = await harness.open.navigateAsync("https://example.net/typed");
    lookup.resolve(["93.184.216.34"]);
    const answers = [typed, await opening];
    await binding;

    Assert.areEqual("{\"kind\":\"Started\"},{\"kind\":\"Started\"}", answers.map(t => JSON.stringify(t)).join(","));
    Assert.areEqual("load https://example.net/typed", contents.calls.join(","));
  }

  @TestMethod
  @TestData(false, false, "load https://example.com/home")
  @TestData(false, true, "load https://example.com/home")
  @TestData(true, false, "restore 1 https://example.com/a state a https://example.com/b state b")
  @TestData(true, true, "restore 1 https://example.com/a state a https://example.com/b state b")
  public async refusesAnAddressByItselfAndStillOpensTheViewWhenBothWereAskedBeforeThePageCame(hasSession: boolean, opensFirst: boolean, calls: string): Promise<void> {
    const harness = hasSession ? OpenWebViewTests.saved() : new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();

    const navigations = [opensFirst, !opensFirst].map(t => harness.open.navigateAsync(t ? "https://example.com/home" : "https://example.org/typed", t));
    await harness.open.bindAsync(contents, true);
    const answers = await Promise.all(navigations);

    const refused = "{\"kind\":\"Refused\",\"origin\":\"https://example.org\"}";
    const started = hasSession ? "{\"kind\":\"Started\",\"load\":1}" : "{\"kind\":\"Started\"}";
    Assert.areEqual((opensFirst ? [started, refused] : [refused, started]).join(","), answers.map(t => JSON.stringify(t)).join(","));
    Assert.areEqual(calls, contents.calls.join(","));
  }

  @TestMethod
  @TestData(false, "first", "load https://example.com/home")
  @TestData(false, "last", "load https://example.com/home")
  @TestData(true, "first", "restore 1 https://example.com/a state a https://example.com/b state b")
  @TestData(true, "last", "restore 1 https://example.com/a state a https://example.com/b state b")
  @TestData(true, "none", "restore 1 https://example.com/a state a https://example.com/b state b")
  public async opensTheViewAllTheSameWhenTheAddressAskedBesideItIsRefusedOnlyAtItsSecondCheck(hasSession: boolean, opening: string, calls: string): Promise<void> {
    const harness = hasSession ? OpenWebViewTests.saved() : new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    const [first, second] = [Promise.withResolvers<readonly string[]>(), Promise.withResolvers<readonly string[]>()];
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.lookups.set("example.org", first.promise);
    harness.open.setAllowedOrigins([], true);
    const contents = OpenWebViewTests.rendererless();
    const openAsync = (): Promise<JsonObject | null> => harness.open.navigateAsync("https://example.com/home", true);

    const before = opening === "first" ? openAsync() : null;
    const typed = harness.open.navigateAsync("https://example.org/typed");
    const opened = opening === "last" ? openAsync() : before;
    const binding = harness.open.bindAsync(contents, true);
    await Condition.waitAsync(() => harness.session.lookedUp.includes("example.org"));
    harness.session.lookups.set("example.org", second.promise);
    first.resolve(["93.184.216.35"]);
    await Condition.waitAsync(() => harness.session.lookedUp.filter(t => t === "example.org").length > 1);
    second.resolve(["127.0.0.1"]);
    const answer = await typed;
    await binding;

    Assert.areEqual("Refused https://example.org", `${String(answer?.["kind"])} ${String(answer?.["origin"])}`);
    Assert.areEqual(opening === "none" ? "undefined" : "Started", String((await opened)?.["kind"]));
    await OpenWebViewTests.drainAsync();
    Assert.areEqual(calls, contents.calls.join(","));
  }

  @TestMethod
  @TestData("a newer refused address", "Refused", "Refused", "Started", "restore 1 https://example.com/a state a https://example.com/b state b")
  @TestData("a newer address", "Refused", "Started", "Started", "load https://newer.example/")
  @TestData("the view's end", "Refused", "undefined", "undefined", "")
  public async answersWhatElseIsAskedWhenAnAddressIsRefusedOnlyAtItsSecondCheck(meanwhile: string, typedKind: string, newerKind: string, openedKind: string, calls: string): Promise<void> {
    const harness = OpenWebViewTests.saved();
    const [first, second, third] = [Promise.withResolvers<readonly string[]>(), Promise.withResolvers<readonly string[]>(), Promise.withResolvers<readonly string[]>()];
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.lookups.set("example.org", first.promise);
    harness.session.lookups.set("newer.example", third.promise);
    harness.open.setAllowedOrigins([], true);
    const contents = OpenWebViewTests.rendererless();

    const typed = harness.open.navigateAsync("https://example.org/typed");
    const opened = harness.open.navigateAsync("https://example.com/home", true);
    const binding = harness.open.bindAsync(contents, true);
    await Condition.waitAsync(() => harness.session.lookedUp.includes("example.org"));
    harness.session.lookups.set("example.org", second.promise);
    first.resolve(["93.184.216.35"]);
    await Condition.waitAsync(() => harness.session.lookedUp.filter(t => t === "example.org").length > 1);
    const newer = meanwhile === "the view's end" ? null : harness.open.navigateAsync("https://newer.example/");
    if (Object.isNull(newer))
      harness.open.close();
    second.resolve(["127.0.0.1"]);
    const answer = await typed;
    await OpenWebViewTests.drainAsync();
    const callsBefore = contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).join(",");
    third.resolve([meanwhile === "a newer address" ? "93.184.216.36" : "127.0.0.1"]);

    Assert.areEqual(typedKind, String(answer?.["kind"]));
    Assert.areEqual(newerKind, String((await newer)?.["kind"]));
    Assert.areEqual(openedKind, String((await opened)?.["kind"]));
    await binding;
    await OpenWebViewTests.drainAsync();
    Assert.areEqual("", callsBefore, "The saved page opens before the newer address is answered.");
    Assert.areEqual(calls, contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).join(","));
  }

  @TestMethod
  @TestData(false, "127.0.0.1", "Refused", "undefined", "restore 1 https://example.com/a state a https://example.com/b state b")
  @TestData(true, "127.0.0.1", "Refused", "Started", "load https://older.example/")
  @TestData(false, "93.184.216.35", "Started", "undefined", "load https://example.org/typed")
  @TestData(true, "93.184.216.35", "Started", "Started", "load https://example.org/typed")
  public async keepsAnOpeningRequestThatArrivesAtAnAddressesSecondCheckWithTheKeptSession(hasOlder: boolean, second: string, typedKind: string, olderKind: string, calls: string): Promise<void> {
    const harness = OpenWebViewTests.saved();
    const [first, last] = [Promise.withResolvers<readonly string[]>(), Promise.withResolvers<readonly string[]>()];
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.session.addresses.set("older.example", ["93.184.216.36"]);
    harness.session.lookups.set("example.org", first.promise);
    harness.open.setAllowedOrigins([], true);
    const contents = OpenWebViewTests.rendererless();

    const older = hasOlder ? harness.open.navigateAsync("https://older.example/") : null;
    const typed = harness.open.navigateAsync("https://example.org/typed");
    const binding = harness.open.bindAsync(contents, true);
    await Condition.waitAsync(() => harness.session.lookedUp.includes("example.org"));
    harness.session.lookups.set("example.org", last.promise);
    first.resolve(["93.184.216.35"]);
    await Condition.waitAsync(() => harness.session.lookedUp.filter(t => t === "example.org").length > 1);
    const opened = harness.open.navigateAsync("https://example.com/home", true);
    await OpenWebViewTests.drainAsync();
    const callsBefore = contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).join(",");
    last.resolve([second]);
    const answers = [await typed, await older, await opened];
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(String.empty, callsBefore);
    Assert.areEqual(`${typedKind},${olderKind},Started`, answers.map(t => String(t?.["kind"])).join(","));
    Assert.areEqual(calls, contents.calls.filter(t => t.startsWith("load ") || t.startsWith("restore")).join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async refusesTheOnlyAddressAskedBeforeThePageCameAndLoadsNothingWhenItMayNotOpenASavedOneEither(hasSession: boolean): Promise<void> {
    const harness = hasSession ? OpenWebViewTests.saved() : new OpenWebViewHarness(OpenWebViewTests.DECLARATION);
    harness.open.setAllowedOrigins(["https://example.net"]);

    const typed = harness.open.navigateAsync("https://example.org/typed");
    const isBound = await harness.open.bindAsync(harness.contents, true);

    Assert.isTrue(isBound);
    Assert.areEqual("{\"kind\":\"Refused\",\"origin\":\"https://example.org\"}", JSON.stringify(await typed));
    Assert.areEqual(String.empty, harness.contents.calls.join(","));
  }

  @TestMethod
  public async restoresTheSessionWhenAnAddressIsRefusedBeforeItAndPassesOverTheLaterOpeningNavigation(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    const refused = await harness.open.navigateAsync("https://example.org/typed");
    await binding;
    const opening = await harness.open.navigateAsync("https://example.com/home", true);

    Assert.areEqual("{\"kind\":\"Refused\",\"origin\":\"https://example.org\"},{\"kind\":\"Started\"}", [refused, opening].map(t => JSON.stringify(t)).join(","));
    Assert.areEqual("restore 1 https://example.com/a state a https://example.com/b state b", contents.calls.join(","));
  }

  @TestMethod
  public async loadsTheNewestAddressAskedWhileAnEarlierOneLookedItsHostUpBeforeTheSessionWasRestored(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.org", lookup.promise);
    harness.open.setAllowedOrigins(["https://example.com", "https://example.org"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    const first = harness.open.navigateAsync("https://example.org/first");
    await OpenWebViewTests.drainAsync();
    const second = harness.open.navigateAsync("https://example.com/second");
    lookup.resolve(["93.184.216.34"]);
    const answers = await Promise.all([first, second]);
    await binding;

    Assert.areEqual("{\"kind\":\"Started\"},{\"kind\":\"Started\"}", answers.map(t => JSON.stringify(t)).join(","));
    Assert.areEqual("load https://example.com/second", contents.calls.join(","));
  }

  @TestMethod
  @TestData("https://example.org", "https://example.org/home", "load https://example.org/home")
  @TestData("https://example.net", "https://example.org/home", "")
  public async loadsTheAskedPageInsteadOfASavedOneTheViewMayNotOpenNowOrNothingWhenNeitherMay(origin: string, asked: string, calls: string): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.session.addresses.set("example.org", ["93.184.216.34"]);
    harness.open.setAllowedOrigins([origin]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    await harness.open.navigateAsync(asked, true);
    const isBound = await binding;

    Assert.isTrue(isBound);
    Assert.areEqual(calls, contents.calls.join(","));
    Assert.areEqual("Web view 1 of browser did not restore its kept session, as its page is not one the view may open now.", harness.logs.join("|"));
    Assert.areEqual("none", harness.record.lastWrite);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async leavesNoHistoryBehindOnceItWasTakenOutBeforeItLoadedAndTheNextPageFailed(isCleared: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    contents.loadFailure = new Error("ERR_FAILED");

    const before = harness.open.copyLastSession();
    harness.open.removeKept(isCleared ? null : new WebViewSessionRemoval(["example.com"], []));
    const binding = harness.open.bindAsync(contents, true);
    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;
    await OpenWebViewTests.drainAsync();
    contents.destroyed = true;

    Assert.areEqual("https://example.com/b", before?.history.currentUrl);
    Assert.isNull(harness.open.copyLastSession());
  }

  @TestMethod
  public async showsTheViewEvenWhenTheBlankPageInPlaceOfAClearedSessionDoesntLoad(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.net"]);
    const contents = OpenWebViewTests.rendererless();
    contents.loadFailure = new Error("ERR_ABORTED");
    harness.open.removeKept(null);
    const binding = harness.open.bindAsync(contents, true);

    await harness.open.navigateAsync("https://example.org/home", true);
    const isBound = await binding;
    await OpenWebViewTests.drainAsync();

    Assert.isTrue(isBound);
    Assert.areEqual("load about:blank", contents.calls.join(","));
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async keepsARefusedSessionUntilAnOpeningNavigationMayOpenItsPageAlsoInThePageThatReplacesTheFirst(isReplaced: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.net"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);
    const refused = [await harness.open.navigateAsync("https://example.com/home", true), await harness.open.navigateAsync("https://example.com/home", true)];
    await binding;
    const shown = isReplaced ? OpenWebViewTests.rendererless(9) : contents;
    const isBound = await harness.open.bindAsync(shown, true);
    const pending = harness.open.isSessionPending;

    harness.open.setAllowedOrigins(["https://example.com"]);
    const started = await harness.open.navigateAsync("https://example.com/home", true);

    Assert.areEqual("Refused,Refused,Started", [...refused, started].map(t => t?.["kind"]).join(","));
    Assert.areEqual("true,true,false", [isBound, pending, harness.open.isSessionPending].join(","));
    Assert.areEqual("restore 1 https://example.com/a state a https://example.com/b state b", shown.calls.join(","));
    Assert.areEqual("Web view 1 of browser did not restore its kept session, as its page is not one the view may open now.", harness.logs.join("|"));
  }

  @TestMethod
  public async loadsAnAddressInsteadOfARefusedSessionWhichIsUsedUpThen(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.net"]);
    harness.session.addresses.set("example.net", ["93.184.216.35"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);
    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;

    const typed = await harness.open.navigateAsync("https://example.net/typed");
    harness.open.setAllowedOrigins(["https://example.com"]);
    const opening = await harness.open.navigateAsync("https://example.com/home", true);

    Assert.areEqual("Started,Started", [typed, opening].map(t => t?.["kind"]).join(","));
    Assert.areEqual("load https://example.net/typed", contents.calls.join(","));
    Assert.isFalse(harness.open.isSessionPending);
  }

  @TestMethod
  @TestData("https://example.net/typed", "restore 2 https://example.com/a state a https://example.com/b state b https://example.net/typed ")
  @TestData("https://example.com/b", "restore 1 https://example.com/a state a https://example.com/b ")
  public async loadsAnAddressThePersonAsksForOnTopOfARefusedSession(asked: string, calls: string): Promise<void> {
    const { harness, contents } = await OpenWebViewTests.refuseSavedAsync();

    const typed = await harness.open.navigateAsync(asked, false, undefined, true);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("Started", String(typed?.["kind"]));
    Assert.areEqual(calls, contents.calls.join(","));
    Assert.isFalse(harness.open.isSessionPending);
    Assert.areEqual(1, harness.logs.length);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async loadsAnAddressThePersonAsksForOnTopOfASessionThatHasntComeBackYet(opensFirst: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();

    const navigations = [opensFirst, !opensFirst].map(t => harness.open.navigateAsync(t ? "https://example.com/home" : "https://example.com/typed", t, undefined, !t));
    await harness.open.bindAsync(contents, true);
    const answers = await Promise.all(navigations);

    Assert.areEqual("Started,Started", answers.map(t => String(t?.["kind"])).join(","));
    Assert.areEqual("restore 2 https://example.com/a state a https://example.com/b state b https://example.com/typed ", contents.calls.join(","));
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async asksTheSitesAnewOnlyWhileAnAddressLoadsOnTopOfTheKeptPages(isLeft: boolean): Promise<void> {
    const { harness, contents } = await OpenWebViewTests.refuseSavedAsync();
    const loaded = Promise.withResolvers<void>();
    contents.restoreAnswer = () => loaded.promise;
    const asks = [harness.open.asksAnew];

    await harness.open.navigateAsync("https://example.net/typed", false, undefined, true);
    asks.push(harness.open.asksAnew);
    if (isLeft)
      await harness.open.navigateAsync("https://example.com/next", false, undefined, true);
    asks.push(harness.open.asksAnew);
    loaded.resolve();
    await OpenWebViewTests.drainAsync();
    asks.push(harness.open.asksAnew);

    Assert.areEqual(`false,true,${String(!isLeft)},false`, asks.join(","));
  }

  @TestMethod
  public async asksNoSiteAnewForTheKeptPageItself(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    const asks: boolean[] = [];
    contents.restoreAnswer = () => {
      asks.push(harness.open.asksAnew);
      return Promise.resolve();
    };

    const opening = harness.open.navigateAsync("https://example.com/home", true);
    await harness.open.bindAsync(contents, true);
    await opening;

    Assert.areEqual("false", asks.join(","));
  }

  @TestMethod
  public async loadsAnAddressThePersonAsksForInPlaceOfASessionNoOpeningNavigationAskedFor(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();

    const typed = harness.open.navigateAsync("https://example.com/typed", false, undefined, true);
    await harness.open.bindAsync(contents, true);
    const late = await harness.open.navigateAsync("https://example.com/home", true);

    Assert.areEqual("Started,Started", [await typed, late].map(t => String(t?.["kind"])).join(","));
    Assert.areEqual("load https://example.com/typed", contents.calls.join(","));
  }

  @TestMethod
  @TestData(true, "true,false")
  @TestData(false, "false,false")
  public async countsNoEarlierAnswerOnAKeptPageBehindAnAddressWhenItsOpeningKeepsAsking(opensFirst: boolean, expected: string): Promise<void> {
    const entries = ["a", "b"].map(u => ({ url: `https://example.com/${u}`, title: u }));
    const harness = new OpenWebViewHarness(WebViewDeclaration.fromJson({ permissions: ["Camera"] }), "linux", new WebViewSavedSession(new WebViewHistory(entries, 1), null));
    const { open } = harness;
    const contents = OpenWebViewTests.rendererless();
    const typed = "https://example.com/typed";
    const counts: boolean[] = [];
    const show = (url: string, index: number): void => {
      contents.url = url;
      contents.index = index;
      contents.emit("did-navigate", {}, url);
      counts.push(open.permissions.allows([WebViewPermission.Camera], OpenWebViewTests.PAGE));
    };
    contents.origin = "https://example.com";
    contents.history = [...entries.map(u => u.url), typed];
    open.setAllowedOrigins(["https://example.com"]);
    void harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow)]);

    const navigations = [opensFirst, !opensFirst].map(u => u ? open.navigateAsync("https://example.com/home", true, undefined, false, true) : open.navigateAsync(typed, false, undefined, true));
    await open.bindAsync(contents, true);
    await Promise.all(navigations);
    show(typed, 2);
    show("https://example.com/b", 1);

    Assert.areEqual(`restore 2 https://example.com/a  https://example.com/b  ${typed} `, contents.calls.join(","));
    Assert.areEqual(expected, counts.join(","));
  }

  @TestMethod
  public async restoresARefusedSessionForACallOfTheRelayOnceItsPageMayOpen(): Promise<void> {
    const { harness, contents } = await OpenWebViewTests.refuseSavedAsync();

    const answer = await harness.open.sendAsync(1, "Page.captureScreenshot", { format: "png" }, 1000);

    Assert.isNull(answer.failure);
    Assert.areEqual("restore 1 https://example.com/a state a https://example.com/b state b", contents.calls.join(","));
  }

  @TestMethod
  @TestData("", 2, false)
  @TestData("", 2, true)
  @TestData("https://example.net/typed", 1, false)
  public async loadsTheAddressAloneOnlyWhenTheEngineTookNoneOfTheEntries(shown: string, count: number, failsAgain: boolean): Promise<void> {
    const { harness, contents } = await OpenWebViewTests.refuseSavedAsync();
    contents.loadFailure = failsAgain ? new Error("ERR_NAME_NOT_RESOLVED") : null;
    contents.restoreAnswer = () => {
      contents.url = shown;
      return Promise.reject(new Error("ERR_FAILED"));
    };

    await harness.open.navigateAsync("https://example.net/typed", false, undefined, true);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(count, contents.calls.length);
    Assert.areEqual(count, harness.logs.length);
    Assert.areEqual(count === 2, contents.calls.at(-1) === "load https://example.net/typed");
  }

  @TestMethod
  @TestData("http://192.168.1.1/", true, "Started", "restore 1 http://192.168.1.1/first  http://192.168.1.1/ ")
  @TestData("http://192.168.1.1/", false, "Refused", "")
  @TestData("http://192.168.1.1/other", true, "Started", "load http://192.168.1.1/other")
  public async restoresALocalPageOnlyWhenThePersonOpensExactlyItsAddress(asked: string, opensLocal: boolean, kind: string, calls: string): Promise<void> {
    const entries = ["http://192.168.1.1/first", OpenWebViewTests.ROUTER].map(t => ({ url: t, title: t }));
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", new WebViewSavedSession(new WebViewHistory(entries, 1), null), undefined, undefined, undefined, true);
    harness.open.setAllowedOrigins([], true);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    const answer = await harness.open.navigateAsync(asked, true, undefined, false, false, opensLocal);
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kind, String(answer?.["kind"]));
    Assert.areEqual(calls, contents.calls.join(","));
  }

  @TestMethod
  @TestData("http://nas/", "Started", "restore 1 http://example.com/first  http://nas/ ")
  @TestData("http://printer.local/", "Refused", "")
  public async restoresAPageOpenedByItsNameThoughTheViewKeepsAsking(asked: string, kind: string, calls: string): Promise<void> {
    const entries = ["http://example.com/first", "http://nas/"].map(t => ({ url: t, title: t }));
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", new WebViewSavedSession(new WebViewHistory(entries, 1), null), undefined, undefined, undefined, true);
    harness.open.setAllowedOrigins([], true);
    harness.session.addresses.set("nas", ["192.168.1.20"]);
    harness.session.addresses.set("printer.local", ["192.168.1.21"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    const answer = await harness.open.navigateAsync(asked, true, undefined, false, true, true);
    await binding;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(kind, String(answer?.["kind"]));
    Assert.areEqual(calls, contents.calls.join(","));
  }

  @TestMethod
  public async opensTheAskedPageOnceTheProfileOfARefusedSessionWasCleared(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.net"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);
    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;

    harness.open.removeKept(null);
    harness.open.setAllowedOrigins(["https://example.com"]);
    const opening = await harness.open.navigateAsync("https://example.com/home", true);
    harness.open.close();
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("Started", String(opening?.["kind"]));
    Assert.areEqual("load https://example.com/home,stop", contents.calls.join(","));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async keepsTheOriginalListDuringRestoreAndWhenLoadingItsFallback(saved: boolean): Promise<void> {
    const harness = saved ? OpenWebViewTests.saved() : await OpenWebViewTests.showAsync();
    const contents = OpenWebViewTests.rendererless();
    const restoring = Promise.withResolvers<void>();
    contents.restoreAnswer = () => restoring.promise;
    harness.session.addresses.set("example.org", ["93.184.216.35"]);
    harness.open.setAllowedOrigins(["https://example.com"]);
    if (!saved) {
      await harness.open.keepAsync();
      OpenWebViewTests.destroy(harness);
    }
    const binding = harness.open.bindAsync(contents, true);
    if (saved)
      await harness.open.navigateAsync("https://example.com/home", true);
    await binding;
    const url = saved ? "https://example.com/b" : "https://example.com/a";
    const redirectURL = "https://example.org/next";
    const page = { id: 1, url, resourceType: "mainFrame" };

    harness.open.setAllowedOrigins([], true);
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, page));
    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...page, id: 2, url: redirectURL }));
    restoring.reject(new Error("The history is unavailable."));
    await Condition.waitAsync(() => contents.calls.includes("load " + url));
    const fallback = { ...page, id: 3 };
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, fallback));
    Assert.isTrue(await harness.open.allowsResponseAsync({ ...fallback, statusCode: 302 }));
    harness.open.noteRedirect({ id: fallback.id, url, redirectURL });

    Assert.isFalse(await OpenWebViewTests.allowsAsync(harness.open, { ...fallback, url: redirectURL }));
  }

  @TestMethod
  public async loadsTheSavedSessionsPageWhenItsHistoryCantBeRestored(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    contents.restoreAnswer = () => Promise.reject(new Error("The entries are invalid."));
    const binding = harness.open.bindAsync(contents, true);

    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;
    await Condition.waitAsync(() => contents.calls.length > 1);

    Assert.areEqual("load https://example.com/b", contents.calls.at(-1));
    Assert.areEqual("Web view 1 of browser could not restore its history, so it loads its last address instead: Error: The entries are invalid.", harness.logs.join("|"));
  }

  @TestMethod
  public async restoresASavedSessionInThePageThatReplacesTheOneThatWaitedForIt(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const [first, second] = [OpenWebViewTests.rendererless(), OpenWebViewTests.rendererless(9)];
    void harness.open.bindAsync(first, true);
    const binding = harness.open.bindAsync(second, true);

    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;

    Assert.areEqual(String.empty, first.calls.join(","));
    Assert.areEqual("restore 1 https://example.com/a state a https://example.com/b state b", second.calls.join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async endsAWaitingNavigationWhenTheViewClosesBeforeItsSavedSessionIsRestored(isChecking: boolean): Promise<void> {
    const harness = OpenWebViewTests.saved();
    const contents = OpenWebViewTests.rendererless();
    const lookup = Promise.withResolvers<readonly string[]>();
    harness.session.lookups.set("example.com", lookup.promise);
    harness.open.setAllowedOrigins(["https://example.com"]);
    void harness.open.bindAsync(contents, true);
    const navigation = harness.open.navigateAsync("https://example.com/home", true);
    if (isChecking)
      await OpenWebViewTests.drainAsync();

    harness.open.close();
    lookup.resolve(["93.184.216.34"]);
    await OpenWebViewTests.drainAsync();

    Assert.isNull(await navigation);
    Assert.areEqual("stop", contents.calls.join(","));
    Assert.isFalse(harness.open.isSessionPending);
  }

  @TestMethod
  public async savesItsHistoryAndScrollAfterAPageCommitsOrAPersonsInputAndAtItsEnd(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    OpenWebViewTests.scrolled(harness.contents, 0, 40);

    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.record.writes.length === 1);
    const committed = harness.record.lastWrite;
    OpenWebViewTests.scrolled(harness.contents, 0, 80);
    harness.contents.emit("input-event", {}, { type: "gestureScrollBegin" });
    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.record.writes.length === 2);
    const scrolled = harness.record.lastWrite;
    harness.contents.show("https://example.com/b");
    harness.open.saveSession();
    const last = harness.record.lastWrite;
    harness.open.dropSession();

    Assert.areEqual('https://example.com/a 0 {"x":0,"y":40,"anchor":null}', committed);
    Assert.areEqual('https://example.com/a 0 {"x":0,"y":80,"anchor":null}', scrolled);
    Assert.areEqual("https://example.com/a https://example.com/b 1 null", last);
    Assert.areEqual(1, harness.record.drops);
  }

  @TestMethod
  @TestData("loading", "NoPage")
  @TestData("detached", "NoPage")
  @TestData("sound", "Sound")
  @TestData("small window", "PictureInPicture")
  @TestData("camera", "DevicesInUse")
  @TestData("upload", "Sending")
  @TestData("pop-up", "PopUp")
  @TestData("box", "Question")
  @TestData("question", "Question")
  @TestData("tools", "DeveloperTools")
  @TestData("typed", "TypedText")
  @TestData("shown", "Shown")
  @TestData("shown meanwhile", "Shown")
  @TestData("shown while its session is read meanwhile", "Shown")
  @TestData("sound meanwhile", "Sound")
  @TestData("page meanwhile", "Unclear")
  @TestData("refuses", "RefusesToClose")
  @TestData("refuses by staying", "RefusesToClose")
  @TestData("refuses by a failure", "RefusesToClose")
  public async leavesAPageInUseAwakeAndSaysWhy(way: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(WebViewDeclaration.fromJson({ popUps: true, permissions: ["Camera"] }), true);
    const { contents, open } = harness;
    const page = new FakeFormPage(contents);
    await OpenWebViewTests.keepBusyAsync(harness, page, way);
    const isLasting = !way.startsWith("refuses") && !way.endsWith("meanwhile");

    const answer = await open.sleepAsync();
    const isAsked = contents.calls.includes("close");
    const reason = isLasting ? await open.findAwakeReasonAsync() : expected;

    Assert.areEqual([expected, expected].join(","), [answer, reason].join(","));
    Assert.areEqual(way.startsWith("refuses"), isAsked);
    Assert.areEqual("false,0", [contents.destroyed, harness.record.asleep.length].join(","));
  }

  @TestMethod
  public async leavesAViewAwakeThatNothingCouldBringBackOrThatHasNoPage(): Promise<void> {
    const plain = await OpenWebViewTests.showAsync();
    const empty = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, true).startAsync();
    const unbound = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, true);

    const answers = [await plain.open.sleepAsync(), await empty.open.sleepAsync(), await unbound.open.sleepAsync()];

    Assert.areEqual("NoSession,NoPage,NoPage", answers.join(","));
  }

  @TestMethod
  public async leavesAPdfAwakeThatThePersonChanged(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    contents.debugger.replies.set("Runtime.evaluate", params => Promise.resolve({ result: JSON.stringify(params).includes("noldovaIsUnsaved") ? { value: true } : {} }));
    contents.debugger.receive("Target.attachedToTarget", { sessionId: "viewer" });
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "viewer", url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html" } }, "viewer");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("UnsavedPdf", await open.sleepAsync());
    Assert.isFalse(contents.destroyed);
  }

  @TestMethod
  @TestData(true, "Asleep")
  @TestData(false, "TypedText")
  public async leavesTheViewersOwnFieldsOutForAPdfNobodyChangedButNotForAPageThatHoldsOne(isPage: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const page = new FakeFormPage(contents);
    page.main.isUnsent = true;
    const answerAsync = contents.debugger.replies.get("Runtime.evaluate");
    contents.debugger.replies.set("Runtime.evaluate", (params, session) =>
      JSON.stringify(params).includes("noldovaIsUnsaved") ? Promise.resolve({ result: { value: false } }) : answerAsync?.(params, session) ?? Promise.resolve({}));
    if (isPage)
      await OpenWebViewTests.showPdfAsync(harness);
    contents.debugger.receive("Target.attachedToTarget", { sessionId: "viewer" });
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "viewer", url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html" } }, "viewer");
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(expected, await open.sleepAsync());
  }

  @TestMethod
  public async endsThePageOfAViewThatSleepsAndKeepsItsSessionAlsoAfterItRefusedOnceAndAnUploadEnded(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const page = new FakeFormPage(contents);
    const upload: IWebViewRequest = { id: 9, url: "https://example.com/upload", resourceType: "xhr", method: "POST" };
    await OpenWebViewTests.keepBusyAsync(harness, page, "refuses");
    const refused = await open.sleepAsync();
    contents.onClose = () => contents.endPage();
    contents.leaving = () => Promise.resolve(true);
    await open.judgeRequestAsync(upload);
    const sending = await open.sleepAsync();
    await open.judgeResponseAsync({ ...upload, statusCode: 200 });
    await open.judgeRequestAsync({ ...upload, id: 10, url: "https://example.com/news", method: "GET" });

    const answer = await open.sleepAsync();

    Assert.areEqual("RefusesToClose,Sending,Asleep", [refused, sending, answer].join(","));
    Assert.isTrue(contents.destroyed);
    Assert.areEqual("https://example.com/a", harness.record.asleep.map(t => t.history.currentUrl).join(","));
  }

  @TestMethod
  @TestData("closed")
  @TestData("moved")
  public async keepsNoSleepingSessionOfAViewThatClosesOrMovesWhileItsPageIsAsked(way: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    new FakeFormPage(contents);
    contents.onClose = () => undefined;

    const asked = open.sleepAsync();
    await Condition.waitAsync(() => contents.calls.includes("close"));
    const again = await open.sleepAsync();
    if (way === "closed")
      open.close();
    else
      await open.bindAsync(new FakeWebView(8, 3, OpenWebViewHarness.PARTITION).contents);

    Assert.areEqual("NoPage,RefusesToClose", [again, await asked].join(","));
    Assert.areEqual(0, harness.record.asleep.length);
  }

  @TestMethod
  public async savesAgainLaterWhenThePageChangedWhileItsFormsWereRead(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = new FakeFormPage(harness.contents);
    let reads = 0;
    page.onRead = () => {
      reads += 1;
      if (reads === 1)
        page.main.loader = "load-2";
    };

    harness.waits.elapse(2000);
    await OpenWebViewTests.drainAsync();
    const changed = `${reads} ${harness.record.lastWrite}`;
    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.record.writes.length === 1);

    Assert.areEqual("1 none", changed);
    Assert.areEqual("https://example.com/a 0 null", harness.record.lastWrite);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async savesNothingWhenItsPageIsGoneOnceTheSaveIsDueOrWhileItReadsTheScroll(isReading: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const metrics = Promise.withResolvers<unknown>();
    let reads = 0;
    harness.contents.debugger.replies.set("Page.getLayoutMetrics", () => {
      reads += 1;
      return metrics.promise;
    });

    if (!isReading)
      OpenWebViewTests.destroy(harness);
    harness.waits.elapse(2000);
    await OpenWebViewTests.drainAsync();
    if (isReading)
      OpenWebViewTests.destroy(harness);
    metrics.resolve({ cssLayoutViewport: { pageX: 0, pageY: 40 } });
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(isReading ? 1 : 0, reads);
    Assert.areEqual("none", harness.record.lastWrite);
  }

  @TestMethod
  public async forgetsASavedSessionItHasntRestoredYetWhenItsProfileIsCleared(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);

    harness.open.clearProfile();
    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;

    Assert.areEqual("load https://example.com/home", contents.calls.join(","));
    Assert.areEqual(String.empty, harness.logs.join("|"));
  }

  @TestMethod
  public async savesNoEntryFromBeforeAClearThatCameWhileAFailedPageShowed(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    harness.contents.show("https://example.com/b");
    harness.contents.showError("https://example.com/c");

    harness.open.clearProfile();
    harness.contents.show("https://example.com/d");
    harness.open.saveSession();

    Assert.areEqual("https://example.com/d 0 null", harness.record.lastWrite);
  }

  @TestMethod
  public async savesAPageFromBeforeAClearAgainOnceTheViewVisitsIt(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);

    harness.open.clearProfile();
    harness.contents.show("https://example.com/login");
    harness.open.saveSession();
    const elsewhere = harness.record.lastWrite;
    harness.contents.show("https://example.com/a");
    harness.open.saveSession();

    Assert.areEqual("https://example.com/login 0 null", elsewhere);
    Assert.isTrue(harness.record.lastWrite.endsWith("https://example.com/login https://example.com/a 2 null"), harness.record.lastWrite);
  }

  @TestMethod
  public async savesNoEntryOfASavedSessionThatWasStillBeingRestoredWhenItsProfileWasCleared(): Promise<void> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.com"]);
    const contents = OpenWebViewTests.rendererless();
    const restored = Promise.withResolvers<void>();
    contents.restoreAnswer = () => restored.promise;
    const binding = harness.open.bindAsync(contents, true);
    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;

    harness.open.clearProfile();
    contents.url = "https://example.com/b";
    contents.emit("did-navigate");
    restored.resolve();
    await Condition.waitAsync(() => contents.history.length === 2);
    harness.open.saveSession();
    const afterClear = harness.record.lastWrite;
    contents.show("https://example.com/c");
    harness.open.saveSession();

    Assert.areEqual("none", afterClear);
    Assert.areEqual("https://example.com/c 0 null", harness.record.lastWrite);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async savesNoEntryOfAMovedViewWhoseProfileWasClearedBeforeOrWhileItsNewPageRestoredThem(isRestoring: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const fresh = OpenWebViewTests.rendererless();
    const restored = Promise.withResolvers<void>();
    fresh.restoreAnswer = () => restored.promise;
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);

    if (!isRestoring)
      harness.open.clearProfile();
    await harness.open.bindAsync(fresh, true);
    if (isRestoring)
      harness.open.clearProfile();
    restored.resolve();
    await Condition.waitAsync(() => fresh.history.length === 1);
    fresh.show("https://example.com/b");
    harness.open.saveSession();

    Assert.areEqual("https://example.com/b 0 null", harness.record.lastWrite);
  }

  @TestMethod
  public async logsThatItCouldntReadItsHistoryForASaveAndSavesAgainAfterTheNextChange(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    harness.contents.historyFailure = new Error("The page is gone.");

    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.logs.length > 0);
    const failed = harness.record.lastWrite;
    harness.contents.historyFailure = null;
    harness.contents.show("https://example.com/b");
    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.record.writes.length === 1);

    Assert.areEqual("none", failed);
    Assert.areEqual("Web view 1 of browser could not read its history to keep its session, so a restart brings back what was saved before: Error: The page is gone.",
      harness.logs.join("|"));
  }

  private static async refuseSavedAsync(): Promise<{ readonly harness: OpenWebViewHarness; readonly contents: FakeWebViewContents }> {
    const harness = OpenWebViewTests.saved();
    harness.open.setAllowedOrigins(["https://example.net"]);
    harness.session.addresses.set("example.net", ["93.184.216.35"]);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);
    await harness.open.navigateAsync("https://example.com/home", true);
    await binding;
    harness.open.setAllowedOrigins(["https://example.net", "https://example.com"]);
    return { harness, contents };
  }

  private static saved(scroll: ScrollPosition | null = null, sites?: SiteGate): OpenWebViewHarness {
    const entries = ["a", "b"].map(t => ({ url: `https://example.com/${t}`, title: t, pageState: `state ${t}` }));
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", new WebViewSavedSession(new WebViewHistory(entries, 1), scroll), undefined, undefined, sites);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    return harness;
  }

  private static describe(answer: WebViewAnswered): string {
    return `${answer.call} ${JSON.stringify(answer.value)} ${answer.failure?.kind ?? "none"}`;
  }

  private static uses(harness: OpenWebViewHarness): string {
    return harness.describe().split("|").filter(t => t.startsWith("PageUsed ")).map(t => JsonReader.parse(t.slice("PageUsed ".length)).readString("origin")).join(",");
  }

  private static showUsedAsync(): Promise<OpenWebViewHarness> {
    return OpenWebViewTests.showAsync(OpenWebViewTests.SITE_USE);
  }

  private static async showAsync(declaration: WebViewDeclaration = OpenWebViewTests.DECLARATION, isKept: boolean = false): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(declaration, "linux", null, true, isKept).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    harness.contents.show("https://example.com/a");
    return harness;
  }

  @TestMethod
  @TestData("camera", true, "DevicesInUse")
  @TestData("upload", true, "Sending")
  @TestData("typed", true, "")
  @TestData("typed", false, "TypedText")
  @TestData("lost", true, "TypedText")
  @TestData("sound", true, "")
  public async saysWhatMovingItsPageToAnotherWindowWouldLose(way: string, keepsSession: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(WebViewDeclaration.fromJson({ popUps: true, permissions: ["Camera"] }), keepsSession);
    const page = await OpenWebViewTests.showFormAsync(harness);
    if (way === "lost")
      page.main.isLost = true;
    else
      await OpenWebViewTests.keepBusyAsync(harness, page, way);

    const losses = await harness.open.findMoveLossesAsync();
    harness.contents.destroyed = true;

    Assert.areEqual(`${expected}|`, [losses.join(","), (await harness.open.findMoveLossesAsync()).join(",")].join("|"));
  }

  @TestMethod
  public async saysEverythingAMoveWouldLoseAtOnce(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(WebViewDeclaration.fromJson({ popUps: true, permissions: ["Camera"] }), true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    OpenWebViewTests.embedPdf(harness, true);
    await OpenWebViewTests.keepBusyAsync(harness, page, "camera");
    await OpenWebViewTests.keepBusyAsync(harness, page, "upload");
    page.main.isLost = true;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("DevicesInUse,Sending,UnsavedPdf,TypedText", (await harness.open.findMoveLossesAsync()).join(","));
  }

  @TestMethod
  @TestData(true, false, false, "")
  @TestData(true, true, true, "UnsavedPdf")
  @TestData(true, false, true, "")
  @TestData(false, true, false, "UnsavedPdf")
  @TestData(false, false, false, "")
  @TestData(false, false, true, "TypedText")
  public async saysThatMovingAPdfLosesWhatThePersonChangedInItAndThePageAroundItWhatTheyTyped(isWhole: boolean, isChanged: boolean, isTyped: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    page.main.isLost = isTyped;
    if (isWhole)
      await OpenWebViewTests.showPdfAsync(harness);
    OpenWebViewTests.embedPdf(harness, isChanged);
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(expected, (await harness.open.findMoveLossesAsync()).join(","));
  }

  @TestMethod
  public async takesWhatWasTypedAndScrolledAfterTheLastSaveAlongInAMove(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    let state = "empty";
    harness.contents.readHistory = () => new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: state }], 0);
    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.record.writes.length === 1);
    const saved = harness.record.writes.at(-1);
    state = "typed";
    page.main.isUnsent = true;
    OpenWebViewTests.scrolled(harness.contents, 0, 340);

    const losses = await harness.open.findMoveLossesAsync();
    const isSaved = await harness.open.saveForMoveAsync(new Set());
    const kept = harness.record.asleep.at(-1);

    Assert.areEqual("empty||true|typed|340", [saved?.history.entries[0]?.pageState, losses.join(","), isSaved, kept?.history.entries[0]?.pageState, kept?.scroll?.y].join("|"));
    Assert.isFalse(harness.contents.destroyed);
  }

  @TestMethod
  @TestData("kept", "|true|1")
  @TestData("cleared", "TypedText|false|0")
  @TestData("site cleared", "TypedText|false|0")
  @TestData("revisited", "TypedText|false|0")
  @TestData("named", "TypedText|false|0")
  @TestData("too large", "TypedText|false|0")
  @TestData("without state", "TypedText|false|0")
  @TestData("late", "TypedText|false|0")
  public async asksBeforeAMoveAboutTypedTextWheneverTheKeptSessionWouldNotHoldIt(way: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    let state = way === "too large" ? "x".repeat(1024 * 1024) : Buffer.from("typed about https://secret.example/").toString("base64");
    harness.contents.readHistory = () => new WebViewHistory([{ url: "https://example.com/a", title: "A", ...way === "without state" ? {} : { pageState: state } }], 0);
    if (way === "named")
      harness.open.removeKept(WebViewSessionRemoval.ofAll(["https://secret.example/"]));
    else if (way === "site cleared")
      harness.open.removeKept(new WebViewSessionRemoval(["example.com"], []));
    else if (way === "cleared" || way === "revisited")
      harness.open.removeKept(null);
    if (way === "revisited")
      harness.contents.show("https://example.com/a");
    const clean = await harness.open.findMoveLossesAsync();
    page.main.isUnsent = true;
    let reads = 0;
    if (way === "late") {
      state = Buffer.from("newer").toString("base64");
      page.onRead = () => {
        const isJudging = reads++ % 3 === 0;
        page.main.answer = isJudging ? new Promise(() => undefined) : Promise.resolve();
        if (isJudging)
          setImmediate(() => harness.waits.elapse(1000));
      };
    }

    const losses = await harness.open.findMoveLossesAsync();
    const isSaved = await harness.open.saveForMoveAsync(new Set());
    const saves = harness.record.asleep.length;
    const isAccepted = await harness.open.saveForMoveAsync(new Set(["TypedText"]));

    Assert.areEqual(`|${expected}|true`, [clean.join(","), losses.join(","), isSaved, saves, isAccepted].join("|"));
  }

  @TestMethod
  @TestData("all", 0)
  @TestData("its site", 0)
  @TestData("what its form names", 1)
  public async keepsAViewWhereItIsWhenItsHistoryIsRemovedAfterItsTextWasCountedAsKept(way: string, saves: number): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    const state = Buffer.from("typed about https://secret.example/").toString("base64");
    harness.contents.readHistory = () => new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: state }], 0);
    page.main.isUnsent = true;
    let reads = 0;
    page.onRead = () => {
      reads += 1;
      if (reads === 2)
        harness.open.removeKept(way === "all" ? null : way === "its site" ? new WebViewSessionRemoval(["example.com"], []) : WebViewSessionRemoval.ofAll(["https://secret.example/"]));
    };

    const isSaved = await harness.open.saveForMoveAsync(new Set());

    Assert.areEqual(`false,2,${saves}`, [isSaved, reads, harness.record.asleep.length].join(","));
  }

  @TestMethod
  @TestData("nothing", "after", true)
  @TestData("an address is added", "after", false)
  @TestData("an address is added", "while its history is judged", false)
  @TestData("the fragment changes", "after", false)
  @TestData("the fragment changes", "while its history is judged", false)
  @TestData("the address is replaced", "after", false)
  @TestData("the address is replaced", "while its history is judged", false)
  @TestData("the state is replaced", "after", false)
  @TestData("a frame changes its address", "after", false)
  @TestData("another entry is shown", "after", false)
  @TestData("an entry goes", "after", false)
  @TestData("its history can't be read", "after", false)
  @TestData("it is gone", "after", false)
  public async knowsWhetherAPageIsStillAsAMoveSavedIt(way: string, time: string, isSame: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const { contents, open } = harness;
    const page = await OpenWebViewTests.showFormAsync(harness);
    const [first, last] = [{ url: "https://example.com/first", title: "First" }, { url: "https://example.com/a", title: "A" }];
    let history = new WebViewHistory([first, last], 1);
    contents.readHistory = () => history;
    const goTo = (url: string, isAdded: boolean): void => {
      history = isAdded ? new WebViewHistory([first, last, { url, title: "A" }], 2) : new WebViewHistory([first, { url, title: "A" }], 1);
      contents.showInPage(url);
    };
    const changes = new Map<string, () => void>([
      ["nothing", () => undefined],
      ["an address is added", () => goTo("https://example.com/added", true)],
      ["the fragment changes", () => goTo("https://example.com/a#part", true)],
      ["the address is replaced", () => goTo("https://example.com/replaced", false)],
      ["the state is replaced", () => goTo("https://example.com/a", false)],
      ["a frame changes its address", () => contents.emit("did-navigate-in-page", {}, "https://example.com/frame#part", false, 1, 2)],
      ["another entry is shown", () => {
        history = new WebViewHistory([first, last], 0);
      }],
      ["an entry goes", () => {
        history = new WebViewHistory([last], 1);
      }],
      ["its history can't be read", () => {
        contents.readHistory = () => {
          throw new Error("The page is gone.");
        };
      }],
      ["it is gone", () => {
        contents.destroyed = true;
      }]
    ]);
    const change = changes.get(way);
    Assert.isDefined(change);
    if (time !== "after")
      page.onRead = () => {
        page.onRead = () => undefined;
        change();
      };

    const isSaved = await open.saveForMoveAsync(new Set());
    const isSavedSame = open.isAsSavedForMove;
    if (time === "after")
      change();

    Assert.areEqual(`true,${time === "after"},${isSame}`, [isSaved, isSavedSame, open.isAsSavedForMove].join(","));
  }

  @TestMethod
  public async savesAPageThatStaysAfterAMoveReadItAsItIsThen(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    await OpenWebViewTests.showFormAsync(harness);
    let state = "read by the move";
    harness.contents.readHistory = () => new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: state }], 0);
    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.record.writes.length === 1);

    await harness.open.saveForMoveAsync(new Set());
    state = "after the move";
    harness.waits.elapse(2000);
    await Condition.waitAsync(() => harness.record.writes.length === 2);

    Assert.areEqual("read by the move,after the move", [harness.record.asleep.at(-1), harness.record.writes.at(-1)].map(t => t?.history.entries[0]?.pageState).join(","));
  }

  @TestMethod
  public async asksForAPageInAMoveOnlyWhenThatMovesOwnSaveHoldsIt(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    page.main.isUnsent = true;
    harness.contents.readHistory = () => new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: "typed" }], 0);

    const files = [harness.open.fileWithPage];
    const isSaved = harness.open.isAsSavedForMove;
    await harness.open.saveForMoveAsync(new Set());
    files.push(harness.open.fileWithPage);
    harness.open.removeKept(null);
    await harness.open.saveForMoveAsync(new Set(["TypedText"]));
    files.push(harness.open.fileWithPage);

    Assert.isFalse(isSaved);
    Assert.areEqual(["none", harness.record.file, "none"].join(","), files.map(t => t ?? "none").join(","));
  }

  @TestMethod
  public async readsAPageForAMoveOnlyOnceTheEngineHasNotedWhatWasTypedLast(): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    const settled = Promise.withResolvers<void>();
    let state = "half";
    harness.contents.readHistory = () => new WebViewHistory([{ url: "https://example.com/a", title: "A", pageState: state }], 0);
    page.main.isUnsent = true;
    page.main.settled = settled.promise;

    const saving = harness.open.saveForMoveAsync(new Set());
    await OpenWebViewTests.drainAsync();
    const early = harness.record.asleep.length;
    state = "half a thought";
    settled.resolve();
    const isSaved = await saving;

    Assert.areEqual("0,true,half a thought", [early, isSaved, harness.record.asleep.at(-1)?.history.entries[0]?.pageState].join(","));
  }

  @TestMethod
  @TestData(true, "false,0,1")
  @TestData(false, "true,1,0")
  public async keepsAPageThatCantSayThatItsTextIsNotedWhereItIsOnlyWhenItHoldsTypedText(isTyped: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    page.main.isUnsent = isTyped;
    page.main.settled = Promise.reject(new Error("The document is gone."));
    page.main.settled.catch(() => undefined);

    const isSaved = await harness.open.saveForMoveAsync(new Set());

    Assert.areEqual(expected, [isSaved, harness.record.asleep.length, harness.logs.filter(t => t === OpenWebViewTests.NOT_MOVED).length].join(","));
  }

  @TestMethod
  @TestData(2, true, "true,1,0")
  @TestData(9, true, "false,0,1")
  @TestData(9, false, "false,0,1")
  public async readsAPageThatChangesAgainForAMoveAndKeepsItWhereItIsWhenItsHistoryCantBeRead(changes: number, isTyped: boolean, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    await harness.open.findMoveLossesAsync();
    page.main.isUnsent = isTyped;
    let reads = 0;
    page.onRead = () => {
      reads += 1;
      if (reads <= changes)
        page.main.loader = `load-${reads + 1}`;
    };

    const isSaved = await harness.open.saveForMoveAsync(new Set());

    Assert.areEqual(expected, [isSaved, harness.record.asleep.length, harness.logs.filter(t => t === OpenWebViewTests.NOT_MOVED).length].join(","));
  }

  @TestMethod
  @TestData("", "false,0,1")
  @TestData("TypedText", "true,1,0")
  public async savesAPageForAMoveOnlyWhenThePersonWasAskedAboutWhatItLoses(accepted: string, expected: string): Promise<void> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    const page = await OpenWebViewTests.showFormAsync(harness);
    page.main.isLost = true;

    const isSaved = await harness.open.saveForMoveAsync(new Set([accepted]));

    Assert.areEqual(expected, [isSaved, harness.record.asleep.length, harness.logs.filter(t => t === OpenWebViewTests.NOT_MOVED).length].join(","));
  }

  @TestMethod
  public async letsAViewMoveThatHasNoSessionOrNoPage(): Promise<void> {
    const plain = await OpenWebViewTests.showAsync();
    await OpenWebViewTests.showFormAsync(plain);
    const unbound = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, true);
    const gone = await OpenWebViewTests.showAsync(OpenWebViewTests.DECLARATION, true);
    gone.contents.destroyed = true;

    const answers = [await plain.open.saveForMoveAsync(new Set()), await unbound.open.saveForMoveAsync(new Set()), await gone.open.saveForMoveAsync(new Set())];
    const areSame = [plain, unbound, gone].map(t => t.open.isAsSavedForMove);

    Assert.areEqual("true,true,true", answers.join(","));
    Assert.areEqual("true,true,true", areSame.join(","));
    Assert.areEqual(0, gone.record.asleep.length);
  }

  private static embedPdf({ contents }: OpenWebViewHarness, isChanged: boolean): void {
    const answerAsync = contents.debugger.replies.get("Runtime.evaluate");
    contents.debugger.replies.set("Runtime.evaluate", (params, session) =>
      JSON.stringify(params).includes("noldovaIsUnsaved") ? Promise.resolve({ result: { value: isChanged } }) : answerAsync?.(params, session) ?? Promise.resolve({}));
    contents.debugger.receive("Target.attachedToTarget", { sessionId: "viewer" });
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "viewer", url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html" } }, "viewer");
  }

  private static async showPdfAsync(harness: OpenWebViewHarness): Promise<void> {
    const viewer = await OpenWebViewTests.answerPdfAsync(harness);
    harness.open.isShown = true;
    await harness.open.judgeRequestAsync(viewer);
    harness.open.isShown = false;
    await harness.open.judgeResponseAsync({ ...viewer, statusCode: 200 });
  }

  private static async answerPdfAsync({ contents, open }: OpenWebViewHarness): Promise<IWebViewRequest> {
    const document = new FakeWebViewFrame(1, "https://example.com");
    await open.judgeResponseAsync({
      id: 1, url: "https://example.com/a.pdf", resourceType: "mainFrame", frame: document, statusCode: 200, responseHeaders: { "Content-Type": ["application/pdf"] }
    });
    contents.show("https://example.com/a.pdf");
    return { id: 2, url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html", resourceType: "subFrame", frame: new FakeWebViewFrame(2, "https://example.com", document) };
  }

  private static async showFormAsync(harness: OpenWebViewHarness): Promise<FakeFormPage> {
    const request: IWebViewRequest = { id: 1, url: "https://example.com/a", resourceType: "mainFrame", method: "GET" };
    await harness.open.judgeRequestAsync(request);
    await harness.open.judgeResponseAsync({ ...request, statusCode: 200 });
    harness.contents.show(request.url);
    return new FakeFormPage(harness.contents);
  }

  private static async keepBusyAsync(harness: OpenWebViewHarness, page: FakeFormPage, way: string): Promise<void> {
    if (way === "detached")
      Reflect.set(harness.contents.debugger, "attached", false);
    const { contents, open } = harness;
    const site: IWebViewPermissionRequest = { requestingUrl: "https://example.com/a", isMainFrame: true };
    switch (way) {
      case "loading":
        contents.loading = true;
        break;
      case "sound":
        contents.isAudible = true;
        break;
      case "small window":
        contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteVideo", executionContextId: 1, payload: "Entered" });
        break;
      case "camera":
        void harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow)]);
        await open.permissions.requestAsync([WebViewPermission.Camera], site);
        break;
      case "question":
        void open.permissions.requestAsync([WebViewPermission.Camera], site);
        break;
      case "upload":
        await open.judgeRequestAsync({ id: 9, url: "https://example.com/upload", resourceType: "xhr", method: "POST" });
        break;
      case "pop-up":
        harness.time += 100;
        contents.inputInPage("mouseDown");
        contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(new FakePopUpWindow(41));
        break;
      case "box":
        harness.askBox();
        break;
      case "tools":
        contents.hasTools = true;
        break;
      case "typed":
        page.main.isUnsent = true;
        break;
      case "shown":
        open.isShown = true;
        break;
      case "shown meanwhile":
        page.onRead = () => {
          open.isShown = true;
        };
        break;
      case "shown while its session is read meanwhile":
        contents.debugger.replies.set("Page.getLayoutMetrics", () => {
          open.isShown = true;
          return Promise.resolve({});
        });
        break;
      case "sound meanwhile":
        page.onRead = () => {
          contents.isAudible = true;
        };
        break;
      case "page meanwhile":
        page.onRead = () => {
          page.onRead = () => undefined;
          contents.show("https://example.com/b");
        };
        break;
      case "refuses by staying":
      case "refuses by a failure":
        contents.onClose = () => undefined;
        contents.leaving = () => way === "refuses by staying" ? Promise.resolve(false) : Promise.reject(new Error("The page is gone."));
        break;
      default:
        contents.onClose = () => {
          contents.prevent("will-prevent-unload");
        };
        contents.leaving = () => Promise.resolve(false);
    }
  }

  private static describeStates(session: WebViewSavedSession | null): string {
    return Object.isNull(session) ? "none" : session.history.entries.map(t => `${t.url} ${t.pageState ?? "-"}`).join(",");
  }

  private static rendererless(id: number = 8): FakeWebViewContents {
    const contents = new FakeWebView(id, 3, OpenWebViewHarness.PARTITION).contents;
    contents.debugger.replies.set("Page.enable", () => contents.started.then(() => ({})));
    return contents;
  }

  private static scrolled(contents: FakeWebViewContents, x: number, y: number): void {
    contents.debugger.replies.set("Page.getLayoutMetrics", () => Promise.resolve({ cssLayoutViewport: { pageX: x, pageY: y } }));
  }

  private static async openWithAppLinksAsync(): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({
      ...OpenWebViewTests.NEW_WINDOWS.toJson(),
      methods: [
        { name: "Input.dispatchKeyEvent", parameters: { type: { required: true }, key: {} } },
        { name: "Input.dispatchMouseEvent", parameters: { type: { required: true }, x: {}, y: {}, button: {} } }
      ],
      appLinks: true
    })).startAsync();
    const { contents, open } = harness;
    open.setAllowedOrigins(["https://example.com"]);
    contents.show("https://example.com/");
    contents.origin = "https://example.com";
    let isPressed = false;
    contents.on("input-event", () => isPressed = true);
    contents.onLink = code => {
      if (!code.includes("noldovaTake"))
        return Promise.resolve(undefined);
      const isLink = isPressed;
      isPressed = false;
      return Promise.resolve(isLink ? true : null);
    };
    harness.time = 10000;
    harness.events.length = 0;
    return harness;
  }

  private static async isRefusedFromPressAsync(harness: OpenWebViewHarness, address: string): Promise<boolean> {
    harness.contents.navigateFrame(address, true);
    await OpenWebViewTests.drainAsync();
    const last = harness.describe().split("|").at(-1) ?? String.empty;
    Assert.isTrue(last.startsWith(`NavigationRefused {"address":${JSON.stringify(address)}`), harness.describe());
    return last.includes("\"fromPress\":true");
  }

  private static async isFromLinkAsync(harness: OpenWebViewHarness, address: string): Promise<boolean> {
    harness.contents.openWindow(address);
    await OpenWebViewTests.drainAsync();
    const last = harness.describe().split("|").at(-1) ?? String.empty;
    Assert.isTrue(last.startsWith(`NewWindowRequested {"address":${JSON.stringify(address)}`), harness.describe());
    return last.includes('"fromLink":true');
  }

  private static changePage(contents: FakeWebViewContents, event: string): void {
    if (event === "input-event")
      contents.inputInPage("gestureScrollUpdate");
    else
      contents.prevent(event, "https://example.com/next", 200, "OK", true, 1, 1);
  }

  private static holdUp(contents: FakeWebViewContents): boolean {
    return contents.prevent("before-mouse-event", { type: "mouseUp", button: "left", clickCount: 1, x: 70, y: 80, globalX: 270, globalY: 180 });
  }

  private static holdDrag(contents: FakeWebViewContents): void {
    for (const type of ["mouseDown", "mouseMove", "mouseUp"])
      contents.prevent("before-mouse-event", { type, button: "left", clickCount: 1, x: 70, y: 80, globalX: 270, globalY: 180 });
  }

  private static press(type: IWebViewMouseEvent["type"]): IWebViewMouseEvent {
    return { type, x: 50, y: 60, button: "left", clickCount: 1, modifiers: ["shift"] };
  }

  private static async isFromPressAsync(harness: OpenWebViewHarness, address: string): Promise<boolean> {
    harness.contents.openWindow(address);
    await OpenWebViewTests.drainAsync();
    return harness.describe().split("|").at(-1)?.includes("\"fromPress\":true") === true;
  }

  private static readPage(page: string): string {
    return Buffer.from(page.slice("data:text/html;base64,".length), "base64").toString("utf8");
  }

  private static holdRoundTrips(contents: FakeWebViewContents): () => void {
    const held: ((value: unknown) => void)[] = [];
    contents.onIsolated = () => new Promise(resolve => {
      held.push(resolve);
    });
    return () => {
      for (const release of held.splice(0))
        release(0);
    };
  }

  private static async startHeldAsync(): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.HELD_KEYS).startAsync();
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", url: "https://example.com/" } });
    await harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    return harness;
  }

  private static silentKeys(harness: OpenWebViewHarness): string {
    return JSON.stringify(harness.contents.debugger.sent.filter(t => t.method === "Input.dispatchKeyEvent").map(t => t.params));
  }

  private static async isAnsweredBeforeRoundTripAsync(harness: OpenWebViewHarness, call: number): Promise<boolean> {
    let isAnswered = false;
    void harness.open.sendAsync(call, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000).finally(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    return isAnswered;
  }

  private static async isAnsweredOnRequestAsync(harness: OpenWebViewHarness, contents: FakeWebViewContents, call: number): Promise<boolean> {
    const release = OpenWebViewTests.holdRoundTrips(contents);
    let isAnswered = false;
    const answering = harness.open.sendAsync(call, OpenWebViewTests.MOUSE, { type: "mouseReleased", x: 4, y: 5 }, 1000).finally(() => {
      isAnswered = true;
    });
    await OpenWebViewTests.drainAsync();
    contents.debugger.receive(OpenWebViewTests.REQUESTED, { frameId: "main", reason: "anchorClick", url: "https://example.com/next" });
    await OpenWebViewTests.drainAsync();
    const answered = isAnswered;
    release();
    await answering;
    contents.onIsolated = () => Promise.resolve(0);
    return answered;
  }

  private static async openWithFilesAsync(): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.FILES).startAsync();
    const { debugger: engine } = harness.contents;
    harness.contents.url = "https://example.com/form";
    engine.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" } } }));
    engine.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    engine.replies.set("DOM.resolveNode", () => Promise.resolve({ object: { objectId: "node" } }));
    engine.replies.set("Runtime.callFunctionOn", () => Promise.resolve({ result: { value: { accept: "", multiple: false, wantsFolder: false, origin: "https://example.com" } } }));
    return harness;
  }

  private static turnBoxesOff(harness: OpenWebViewHarness): void {
    harness.open.answerBox(1, WebViewBoxOutcome.Shown, String.empty, false);
    harness.open.answerBox(1, WebViewBoxOutcome.Accepted, String.empty, false);
    harness.askBox();
    harness.open.answerBox(2, WebViewBoxOutcome.Shown, String.empty, false);
    harness.open.answerBox(2, WebViewBoxOutcome.Accepted, String.empty, true);
  }

  private static async openFormPageAsync(): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.contents.url = "https://example.com/sent";
    harness.contents.isFormPage = true;
    harness.contents.calls.length = 0;
    return harness;
  }

  private static async answerSendAgainAsync(harness: OpenWebViewHarness, id: number, outcome: WebViewBoxOutcome): Promise<void> {
    harness.open.answerBox(id, WebViewBoxOutcome.Shown, String.empty, false);
    harness.open.answerBox(id, outcome, String.empty, false);
    await OpenWebViewTests.drainAsync();
  }

  private static countReloads(harness: OpenWebViewHarness): number {
    return harness.contents.isolated.filter(t => t.endsWith(" location.reload()")).length;
  }

  private static async openWithBoxAsync(): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.NAVIGATIONS).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.contents.url = "https://example.com/";
    harness.askBox();
    return harness;
  }

  private static async openWithPopUpsAsync(declaration: WebViewDeclaration = OpenWebViewTests.POP_UPS): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(declaration).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    return harness;
  }

  private static async holdFocusAsync(declaration: WebViewDeclaration = OpenWebViewTests.PAGE_CALLS): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(declaration).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.contents.history = ["https://example.com/first", "https://example.com/second", "https://example.com/third"];
    harness.contents.index = 1;
    harness.contents.url = "https://example.com/second";
    await OpenWebViewTests.clickAsync(harness, 1);
    return harness;
  }

  private static async holdRelayedKeyAsync(isWatched: boolean = true): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.open.watchPause(isWatched);
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.onInput = () => {
      harness.contents.onInput = () => undefined;
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    };
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    return harness;
  }

  private static clickAsync(harness: OpenWebViewHarness, call: number): Promise<WebViewAnswered> {
    return harness.open.sendAsync(call, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }, 1000);
  }

  private static readHolds(contents: FakeWebViewContents): string {
    return contents.debugger.sent.filter(t => t.method === OpenWebViewTests.FOCUS_EMULATION).map(t => String(Reflect.get(t.params, "enabled"))).join(",");
  }

  private static async holdKeyBehindShortcutAsync(): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.KEYS).startAsync();
    harness.shortcuts.push("k");
    harness.isAnswerHeld = true;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("k", "KeyK", true));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input("a", "KeyA", false));
    return harness;
  }

  private static readKeysDown(contents: FakeWebViewContents): string {
    return contents.inputs.filter(t => t.type === "keyDown").map(t => t.keyCode).join(",");
  }

  private static reportDeclinedAsync(contents: FakeWebViewContents): Promise<void> {
    OpenWebViewTests.reportCopy(contents, "k", "KeyK");
    return OpenWebViewTests.drainAsync();
  }

  private static reportCopy(contents: FakeWebViewContents, key: string, code: string): boolean {
    const sent = contents.inputs.findLast(t => t.type === "keyDown" && t.keyCode === key);
    Assert.isDefined(sent);
    return contents.prevent("before-input-event", { ...OpenWebViewTests.input(key, code, true), modifiers: sent.modifiers });
  }

  private static drainAsync(): Promise<void> {
    return new Promise(resolve => setImmediate(resolve));
  }

  private static destroy(harness: OpenWebViewHarness): void {
    harness.contents.destroyed = true;
    harness.contents.emit("destroyed");
  }

  @TestMethod
  public async reportsThePointerAtTheTopOfAFullScreenViewOnlyWhileItsWindowIsThere(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.contents.inputInPage("mouseDown");
    harness.open.askFullScreen(OpenWebViewTests.PAGE);
    harness.contents.emit("enter-html-full-screen");
    const count = (): number => harness.inputs.filter(t => t === "TopEdge").length;

    harness.contents.mouseInFrame("mouseMove", 30);
    const withoutWindow = count();
    harness.windowTop = 30;
    harness.contents.mouseInFrame("mouseMove", 30);

    Assert.isTrue(harness.open.isFullScreen);
    Assert.areEqual("0,1", [withoutWindow, count()].join(","));
  }

  @TestMethod
  public async endsARefusedPagesFullScreenOnlyOnceThePageEnteredItOrTheHostWaitedLongEnoughAndNeverAfterThePageLeft(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const contents = harness.contents;
    const escapes = (): number => contents.inputs.filter(t => t.keyCode === "Escape").length;
    const counts: number[] = [];
    const enter = (): PromiseWithResolvers<unknown> => {
      const entered = Promise.withResolvers<unknown>();
      contents.onEntry = () => entered.promise;
      harness.open.askFullScreen(OpenWebViewTests.PAGE);
      contents.emit("enter-html-full-screen");
      counts.push(escapes());
      return entered;
    };
    const endedAsync = async (): Promise<void> => {
      await Condition.waitAsync(() => harness.waits.count(1000) === 1);
      counts.push(escapes());
      contents.emit("leave-html-full-screen");
    };

    enter().resolve(true);
    await endedAsync();
    enter().reject(new Error("The page went away."));
    harness.waits.elapse(1000);
    await Condition.waitAsync(() => escapes() === 2);
    await endedAsync();
    enter();
    harness.waits.elapse(1000);
    await Condition.waitAsync(() => escapes() === 3);
    await endedAsync();
    const left = enter();
    contents.emit("leave-html-full-screen");
    left.resolve(true);
    await endedAsync();
    const gone = enter();
    contents.destroyed = true;
    gone.resolve(true);
    await endedAsync();

    Assert.areEqual("0,1,1,2,2,3,3,3,3,3", counts.join(","));
    Assert.isTrue(contents.isolated.filter(t => !t.includes("console.warn(")).every(t => t.startsWith("1996 ") && t.includes("document.fullscreenElement")));
  }

  @TestMethod
  public async asksOnlyTheFrameThatAskedForFullScreenAndEndsItOnceThatFrameEnteredIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const contents = harness.contents;
    const escapes = (): number => contents.inputs.filter(t => t.keyCode === "Escape").length;
    const entered = Promise.withResolvers<unknown>();
    contents.onEntry = () => entered.promise;

    harness.open.askFullScreen(OpenWebViewTests.FRAME);
    harness.open.askFullScreen(OpenWebViewTests.FRAME);
    contents.emit("enter-html-full-screen");
    const before = escapes();
    entered.resolve(true);
    await Condition.waitAsync(() => escapes() === 1);

    Assert.areEqual("0 1", [before, harness.waits.count(1000)].join(" "));
    Assert.areEqual(OpenWebViewTests.FRAME.requestingUrl, contents.entries.join(","));
  }

  @TestMethod
  public async waitsTheWholeSecondWhenItCannotTellWhichFrameAskedOrThatFrameCannotBeFound(): Promise<void> {
    const other: IWebViewPermissionRequest = { requestingUrl: "https://other.test/", isMainFrame: false };
    const cases: readonly (readonly IWebViewPermissionRequest[])[] = [[OpenWebViewTests.FRAME], [OpenWebViewTests.FRAME, other], [OpenWebViewTests.PAGE, other], []];
    const results: string[] = [];
    for (const asked of cases) {
      const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
      const contents = harness.contents;
      const escapes = (): number => contents.inputs.filter(t => t.keyCode === "Escape").length;
      contents.onEntry = () => Promise.resolve(null);

      for (const request of asked)
        harness.open.askFullScreen(request);
      contents.emit("enter-html-full-screen");
      await OpenWebViewTests.drainAsync();
      const before = [contents.entries.length, escapes(), harness.waits.count(1000)].join(" ");
      harness.waits.elapse(1000);
      await Condition.waitAsync(() => escapes() === 1);
      results.push(before);
    }

    Assert.areEqual("1 0 2|0 0 2|0 0 2|0 0 1", results.join("|"));
  }

  @TestMethod
  public async endsAnAdmittedPagesFullScreenAtOnceOnceThePageEnteredIt(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const escapes = (): number => harness.contents.inputs.filter(t => t.keyCode === "Escape").length;
    const results: string[] = [];

    for (const isEntered of [true, false]) {
      const entered = Promise.withResolvers<unknown>();
      harness.contents.onEntry = () => entered.promise;
      harness.contents.inputInPage("mouseDown");
      harness.open.askFullScreen(OpenWebViewTests.PAGE);
      harness.contents.emit("enter-html-full-screen");
      const before = escapes();
      if (isEntered) {
        entered.resolve(true);
        await Condition.waitAsync(() => harness.waits.count(1000) === 0);
      }
      const kept = escapes();
      harness.open.leaveFullScreen();
      results.push([kept - before, escapes() - before, harness.open.isFullScreen].join(" "));
      entered.resolve(true);
      await Condition.waitAsync(() => escapes() === before + 1);
      harness.contents.emit("leave-html-full-screen");
    }

    Assert.areEqual("0 1 false|0 0 false", results.join("|"));
  }

  @TestMethod
  public async keepsTellingAWatchedKeyAfterItsReportFailed(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.WATCHED).startAsync();
    harness.onReport = () => {
      throw new Error("The window is gone.");
    };

    harness.contents.prevent("before-input-event", OpenWebViewTests.input(" ", "Space", false, "keyDown"));
    harness.contents.prevent("before-input-event", OpenWebViewTests.input(" ", "Space", false, "keyUp"));
    await Condition.waitAsync(() => harness.events.length === 2);
    harness.onReport = () => undefined;
    harness.contents.prevent("before-input-event", OpenWebViewTests.input(" ", "Space", false, "keyDown"));
    await Condition.waitAsync(() => harness.events.length === 3);

    Assert.areEqual([true, false, true].map(t => `WatchedKey ${JSON.stringify({ name: "pan", isDown: t })}`).join("|"), harness.describe());
  }

  @TestMethod
  public async takesThePersonsFirstEscapeWithItsRepeatsAndReleaseFromThePageWhileItsWindowWaitsAndLeavesItTheNext(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const press = (type: string, isAutoRepeat: boolean = false): boolean =>
      harness.contents.prevent("before-input-event", OpenWebViewTests.input("Escape", "Escape", false, type, isAutoRepeat));

    const before = [press("keyDown"), press("keyUp")];
    harness.open.watchDismissal(1);
    const heldFromBefore = press("keyDown", true);
    const first = [press("keyDown"), press("keyDown", true), press("keyUp")];
    const next = [press("keyDown"), press("keyDown", true), press("keyUp")];
    harness.open.watchDismissal(2);
    press("keyDown");
    harness.contents.emit("blur");
    const releasedElsewhere = press("keyUp");

    Assert.areEqual("false,false|false|true,true,true|false,false,false|false", [before, [heldFromBefore], first, next, [releasedElsewhere]].map(t => t.join(",")).join("|"));
    Assert.areEqual(JSON.stringify([{ watch: 1, reason: "Escape" }, { watch: 2, reason: "Escape" }]), `[${harness.dismissals.join(",")}]`);
  }

  @TestMethod
  public async leavesThePageEachOtherKeyAnEscapeWithAModifierAndAnEscapeInFullScreenWhileItsWindowWaits(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const press = (value: JsonObject): boolean => harness.contents.prevent("before-input-event", value);
    const escape = OpenWebViewTests.input("Escape", "Escape", false);
    harness.contents.inputInPage("mouseDown");
    harness.open.askFullScreen(OpenWebViewTests.PAGE);
    harness.contents.emit("enter-html-full-screen");
    harness.open.watchDismissal(1);

    const taken = [press(escape)];
    harness.contents.emit("leave-html-full-screen");
    for (const value of [OpenWebViewTests.input("a", "KeyA", false), { ...escape, control: true }, { ...escape, alt: true }, { ...escape, shift: true }, { ...escape, meta: true }, { ...escape, type: "char" }])
      taken.push(press(value));
    const heard = harness.dismissals.length;
    taken.push(press(escape));

    Assert.areEqual("false,false,false,false,false,false,false,true", taken.join(","));
    Assert.areEqual("0,1", [heard, harness.dismissals.length].join(","));
  }

  @TestMethod
  public async takesEscapeForItsWindowsWaitBeforeAKeyTheModuleDeclaresWhileThePageLoads(): Promise<void> {
    const harness = await new OpenWebViewHarness(WebViewDeclaration.fromJson({ ...OpenWebViewTests.DECLARATION.toJson(), loadingKeys: [{ name: "stop", keys: ["Escape"] }] })).startAsync();
    harness.contents.loading = true;
    harness.open.watchDismissal(1);

    const taken = [1, 2].map(() => harness.contents.prevent("before-input-event", OpenWebViewTests.input("Escape", "Escape", false)));

    Assert.areEqual("true,true", taken.join(","));
    Assert.areEqual(1, harness.dismissals.length);
    Assert.areEqual("Key {\"name\":\"stop\"}", harness.describe());
  }

  @TestMethod
  @TestData("mouseDown")
  @TestData("touchStart")
  public async tellsItsWindowOfThePersonsFirstPressButOfNoOtherInputAndOfNoneTheRuntimeRelays(type: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const relay = (call: number, method: string, params: JsonObject): Promise<WebViewAnswered> => harness.open.sendAsync(call, method, params, 1000);
    const taken: boolean[] = [];
    harness.contents.onInput = () => void taken.push(harness.contents.prevent("before-input-event", OpenWebViewTests.input("Escape", "Escape", false)));
    harness.open.watchDismissal(1);

    for (const other of ["mouseMove", "mouseUp", "mouseWheel", "rawKeyDown"])
      harness.contents.inputInPage(other, "a");
    const relayed = [
      relay(1, OpenWebViewTests.MOUSE, { type: "mousePressed", x: 1, y: 1 }), relay(2, "Input.synthesizeTapGesture", { x: 1, y: 1 }),
      relay(3, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", modifiers: 0 })
    ];
    harness.contents.inputInPage("mouseDown");
    harness.contents.inputInPage("touchStart");
    await Promise.all(relayed);
    const relayedCount = harness.dismissals.length;
    harness.contents.inputInPage(type);
    harness.contents.inputInPage(type);

    Assert.areEqual("false", taken.join(","));
    Assert.areEqual(0, relayedCount);
    Assert.areEqual(JSON.stringify([{ watch: 1, reason: "Click" }]), `[${harness.dismissals.join(",")}]`);
  }

  @TestMethod
  @TestData("mouseMove")
  @TestData("mouseWheel")
  @TestData("rawKeyDown")
  public async tellsItsWindowTheAddressOfThePersonsLinkButNotOfOneTheRuntimePointsAtUntilThePersonActs(type: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const link = (name: string): Promise<void> => OpenWebViewTests.linkAsync(harness, name);
    harness.open.watchLink(true);

    await link("a");
    await link(String.empty);
    const moved = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    harness.contents.inputInPage("mouseMove");
    await link("b");
    await moved;
    await link("c");
    const afterMouse = harness.links.join(",");
    harness.contents.inputInPage(type, "Tab");
    harness.contents.pointedLinks = ["https://example.com/e"];
    await link("e");
    await link(String.empty);
    await harness.open.sendAsync(2, "DOM.focus", { backendNodeId: 1 }, 1000);
    await link("d");

    Assert.areEqual("none,a,none", afterMouse);
    Assert.areEqual("none,a,none,e,none", harness.links.join(","));
    Assert.isFalse(harness.logs.concat(harness.describe()).some(t => t.includes("https://example.com/")));
  }

  @TestMethod
  @TestData("mouseMove", false)
  @TestData("mouseWheel", false)
  @TestData("mouseDown", true)
  @TestData("rawKeyDown", true)
  public async tellsTheLinkTheRuntimeFocusedOnlyOnceThePersonReachesItAfterAPress(type: string, counts: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    harness.open.watchLink(true);

    await harness.open.sendAsync(1, "DOM.focus", { backendNodeId: 1 }, 1000);
    await OpenWebViewTests.linkAsync(harness, "a");
    harness.contents.inputInPage(type, "Tab");
    harness.contents.pointedLinks = ["https://example.com/b"];
    await OpenWebViewTests.linkAsync(harness, "b");
    harness.contents.pointedLinks = [];
    await OpenWebViewTests.linkAsync(harness, "a");

    Assert.areEqual(counts ? "none,b,a" : "none,b,none", harness.links.join(","));
    Assert.areEqual(counts ? String.empty : "https://example.com/b false,https://example.com/a false", harness.contents.linkAsks.filter(t => t.endsWith("false")).join(","));
  }

  @TestMethod
  public async hearsLinksOnlyWhileItsWindowWatchesButKnowsAnAgentsFocusFromBefore(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const heard = (): number => harness.contents.countListeners("update-target-url");
    const counts = [heard()];
    await harness.open.sendAsync(1, "DOM.focus", { backendNodeId: 1 }, 1000);
    harness.contents.inputInPage("mouseMove");

    harness.open.watchLink(true);
    counts.push(heard());
    harness.contents.inputInPage("mouseMove");
    await OpenWebViewTests.linkAsync(harness, "a");
    harness.open.watchLink(true);
    counts.push(heard());
    harness.open.watchLink(false);
    counts.push(heard());
    harness.contents.inputInPage("mouseDown");
    harness.open.watchLink(true);
    await OpenWebViewTests.linkAsync(harness, "a");
    harness.contents.emit("destroyed");
    counts.push(heard());

    Assert.areEqual("0,1,1,0,0", counts.join(","));
    Assert.areEqual("none,none,none,a", harness.links.join(","));
    Assert.areEqual("https://example.com/a false", harness.contents.linkAsks.filter(t => t.endsWith("false")).join(","));
  }

  @TestMethod
  @TestData("render-process-gone")
  @TestData("destroyed")
  public async tellsItsWindowThatThePersonsLinkIsGoneWithItsPageAndHearsNoneOfAnEarlierPage(end: string): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.watchLink(true);

    await OpenWebViewTests.linkAsync(harness, "a");
    harness.contents.emit(end, {}, { reason: "crashed" });
    await OpenWebViewTests.linkAsync(harness, null);
    if (end === "destroyed")
      await OpenWebViewTests.linkAsync(harness, "late");

    Assert.areEqual("none,a,none", harness.links.join(","));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async tellsNoLinkOfAReplacedPageBeforeTheNewOneLoadsAndHearsTheNewOnesWithoutAnOldPlace(isShown: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const next = new FakeWebViewContents(8);
    harness.windowTop = 30;
    harness.open.watchLink(true);
    await harness.open.sendAsync(1, "DOM.focus", { backendNodeId: 1 }, 1000);
    harness.contents.pointedLinks = ["https://example.com/a"];
    harness.contents.prevent("before-mouse-event", { type: "mouseMove", x: 1, y: 1, globalX: 121, globalY: 90 });
    harness.contents.emit("update-target-url", {}, "https://example.com/a");
    if (isShown)
      await OpenWebViewTests.linkAsync(harness, null);

    await harness.open.bindAsync(next);
    await OpenWebViewTests.linkAsync(harness, "old");
    const atReplacement = harness.links.join(",");
    harness.time += 1000;
    next.emit("update-target-url", {}, "https://example.com/b");
    await OpenWebViewTests.linkAsync(harness, null);

    Assert.areEqual(isShown ? "none,a 101 60,none" : "none", atReplacement);
    Assert.areEqual(`${atReplacement},b`, harness.links.join(","));
  }

  @TestMethod
  public async tellsNoLinkBeforeItsWindowWatchesNorAfterItsWatchOrTheViewEnds(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();

    await OpenWebViewTests.linkAsync(harness, "early");
    harness.open.watchLink(true);
    harness.open.watchLink(false);
    await OpenWebViewTests.linkAsync(harness, "late");
    harness.open.watchLink(true);
    harness.contents.emit("update-target-url", {}, "https://example.com/closing");
    harness.open.close();
    await OpenWebViewTests.linkAsync(harness, null);

    Assert.areEqual("none,none", harness.links.join(","));
  }

  @TestMethod
  public async tellsWhereInItsWindowThePersonsPointerIsOverALinkButNotWhereTheRuntimesIsAndNoPlaceWithoutTheWindow(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.PAGE_CALLS).startAsync();
    const moveAsync = (globalX: number, globalY: number): Promise<void> => {
      harness.contents.prevent("before-mouse-event", { type: "mouseMove", x: 1, y: 1, globalX, globalY });
      return OpenWebViewTests.linkAsync(harness, null);
    };
    harness.open.watchLink(true);

    await moveAsync(120, 90);
    await OpenWebViewTests.linkAsync(harness, "a");
    harness.windowTop = 30;
    await moveAsync(121, 90);
    const relayed = harness.open.sendAsync(1, OpenWebViewTests.MOUSE, { type: "mouseMoved", x: 1, y: 1 }, 1000);
    await moveAsync(300, 300);
    await relayed;
    harness.contents.inputInPage("rawKeyDown", "Tab");
    await OpenWebViewTests.linkAsync(harness, "b");

    Assert.areEqual("none,a,a 101 60,b 101 60", harness.links.join(","));
  }

  @TestMethod
  public async tellsThatItsLinkIsGoneOnceItsFrameOrThePageShowsAnotherDocumentButNotOnceAnotherFrameDoes(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const navigateAsync = (isMainFrame: boolean): Promise<void> => {
      harness.contents.emit("did-frame-navigate", {}, "https://example.com/next", 200, "OK", isMainFrame, 1, isMainFrame ? 1 : 2);
      return OpenWebViewTests.linkAsync(harness, null);
    };
    harness.open.watchLink(true);

    await OpenWebViewTests.linkAsync(harness, "framed");
    harness.contents.pointedLinks = ["https://example.com/framed"];
    await navigateAsync(false);
    const afterOther = harness.links.join(",");
    harness.contents.pointedLinks = [];
    await navigateAsync(false);
    await OpenWebViewTests.linkAsync(harness, "a");
    await navigateAsync(true);

    Assert.areEqual("none,framed", afterOther);
    Assert.areEqual("none,framed,none,a,none", harness.links.join(","));
  }

  @TestMethod
  public async endsItsWindowsWaitOnceThePageShowsAnotherDocumentOrItsErrorPageButNotForAMoveWithinTheDocumentOrALoadThatChangedNothing(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    const url = "https://example.com/gone";
    const counts: number[] = [];

    harness.open.watchDismissal(1);
    harness.contents.emit("did-navigate-in-page", {}, "https://example.com/#a", true, 1, 1);
    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", url, true, 1, 1);
    counts.push(harness.dismissals.length);
    harness.contents.emit("did-navigate", {}, url);
    counts.push(harness.dismissals.length);
    harness.open.watchDismissal(2);
    harness.contents.url = url;
    harness.contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", url, true, 1, 1);
    const takesEscape = harness.contents.prevent("before-input-event", OpenWebViewTests.input("Escape", "Escape", false));

    Assert.areEqual("0,1", counts.join(","));
    Assert.isFalse(takesEscape);
    Assert.areEqual(JSON.stringify([{ watch: 1, reason: "Navigation" }, { watch: 2, reason: "Navigation" }]), `[${harness.dismissals.join(",")}]`);
  }

  @TestMethod
  @TestData("address", "load https://example.com/b")
  @TestData("reload", "reload")
  @TestData("back", "back")
  @TestData("forward", "forward")
  public async endsTheProcessOfAPageThatHoldsBackThePersonsLoadAndStartsTheLoadAgainOnceWithoutReportingACrash(kind: string, load: string): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();

    await OpenWebViewTests.leaveAsync(harness, kind, true);
    await OpenWebViewTests.elapseStuckAsync(harness);
    const ended = harness.contents.calls.join(",");
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    await OpenWebViewTests.drainAsync();
    await OpenWebViewTests.elapseStuckAsync(harness);

    Assert.areEqual(`${load},stop,end process`, ended);
    Assert.areEqual(`${load},stop,end process,${load}`, harness.contents.calls.join(","));
    Assert.isFalse(harness.describe().includes("Crashed"));
    Assert.areEqual(1, harness.logs.filter(t => t.includes("starts that load again")).length);
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    Assert.isTrue(harness.describe().includes("Crashed"));
  }

  @TestMethod
  public async reportsACrashInsteadOfSendingAFormAgainThatAStuckPageHeldBack(): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    const url = "https://example.com/b";

    await harness.open.navigateAsync(url, false, undefined, true, false, true, OpenWebViewTests.createFormLead(url));
    await OpenWebViewTests.elapseStuckAsync(harness);
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(`load ${url} with application/x-www-form-urlencoded,stop,end process`, harness.contents.calls.join(","));
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, "Crashed"));
  }

  @TestMethod
  @TestData("address")
  @TestData("reload")
  @TestData("back")
  public async neverEndsAPageForALoadThePersonDidNotStart(kind: string): Promise<void> {
    const alone = await OpenWebViewTests.showStuckAsync();
    const shared = await OpenWebViewTests.showStuckAsync();
    shared.contents.isProcessShared = true;

    for (const harness of [alone, shared]) {
      await OpenWebViewTests.leaveAsync(harness, kind, false);
      await OpenWebViewTests.elapseStuckAsync(harness);
    }

    Assert.areEqual("1 1 0 0", [alone.contents.calls.length, shared.contents.calls.length, alone.contents.asks, shared.contents.asks].join(" "));
    Assert.isFalse(shared.contents.debugger.methods().includes("Runtime.terminateExecution"));
  }

  @TestMethod
  @TestData("shown")
  @TestData("stopped loading")
  @TestData("stopped by the person")
  @TestData("a newer load")
  @TestData("a download")
  @TestData("no page")
  @TestData("closed")
  @TestData("crashed by itself")
  @TestData("taken by an agent")
  @TestData("refused by the page")
  @TestData("sharing its process by now")
  public async leavesAPageAloneOnceThePersonsLoadHasEnded(ending: string): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    const { contents, open } = harness;
    const request: IWebViewRequest = { id: 5, url: "https://example.com/b", method: "GET", resourceType: "mainFrame" };
    await OpenWebViewTests.leaveAsync(harness, "address", true);
    await open.judgeRequestAsync(request);
    await OpenWebViewTests.elapseStuckAsync(harness);
    const beforeAnswer = contents.calls.includes("end process");
    await open.judgeResponseAsync({ ...request, statusCode: ending === "no page" ? 204 : 200 });

    if (ending === "shown")
      contents.show("https://example.com/b");
    else if (ending === "stopped loading")
      contents.emit("did-stop-loading");
    else if (ending === "stopped by the person")
      await open.actAsync(WebViewAction.Stop);
    else if (ending === "a newer load")
      await open.navigateAsync("https://example.com/c");
    else if (ending === "a download")
      open.noteDownload("https://example.com/b");
    else if (ending === "closed")
      open.close();
    else if (ending === "taken by an agent")
      await open.setControlledAsync(true);
    else if (ending === "crashed by itself")
      contents.emit("render-process-gone", {}, { reason: "crashed" });
    else if (ending === "refused by the page")
      contents.staysOnPage = true;
    else if (ending === "sharing its process by now")
      contents.isProcessShared = true;
    await OpenWebViewTests.elapseStuckAsync(harness);

    Assert.isFalse(beforeAnswer);
    Assert.isFalse(contents.calls.includes("end process"));
  }

  @TestMethod
  @TestData("address")
  @TestData("back")
  @TestData("forward")
  public async leavesABusyPageAloneWhileThePersonOnlyMovesWithinIt(kind: string): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    harness.contents.staysOnPage = true;

    await OpenWebViewTests.leaveAsync(harness, kind, true);
    await OpenWebViewTests.elapseStuckAsync(harness);

    Assert.areEqual(1, harness.contents.calls.length);
  }

  @TestMethod
  public async endsAStuckPageOnceTheServerHasAnsweredThePersonsLoad(): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    const request: IWebViewRequest = { id: 5, url: "https://example.com/b", method: "GET", resourceType: "mainFrame" };
    await OpenWebViewTests.leaveAsync(harness, "address", true);
    await harness.open.judgeRequestAsync(request);
    await OpenWebViewTests.elapseStuckAsync(harness);
    const early = harness.contents.calls.includes("end process");

    await harness.open.judgeResponseAsync({ ...request, statusCode: 200 });
    await OpenWebViewTests.elapseStuckAsync(harness);

    Assert.areEqual("false true", `${early} ${harness.contents.calls.includes("end process")}`);
  }

  @TestMethod
  public async startsTheNewestLoadAfterAStuckPageEndedAndNoneInAViewThatClosedOrGotAnotherPage(): Promise<void> {
    const results: string[] = [];
    for (const step of ["newer", "closed", "replaced", "destroyed"]) {
      const harness = await OpenWebViewTests.showStuckAsync();
      const contents = harness.contents;
      await OpenWebViewTests.leaveAsync(harness, "address", true);
      await OpenWebViewTests.elapseStuckAsync(harness);
      contents.calls.length = 0;
      if (step === "newer")
        await harness.open.navigateAsync("https://example.com/c");
      contents.emit("render-process-gone", {}, { reason: "crashed" });
      if (step === "closed")
        harness.open.close();
      if (step === "replaced")
        contents.emit("destroyed");
      if (step === "destroyed")
        contents.destroyed = true;
      await OpenWebViewTests.drainAsync();
      results.push(`${step}: ${contents.calls.filter(t => t.startsWith("load")).join(",")}`);
    }

    Assert.areEqual("newer: load https://example.com/c,load https://example.com/c|closed: |replaced: |destroyed: ", results.join("|"));
  }

  @TestMethod
  @TestData("address", "load https://example.com/b")
  @TestData("reload", "reload")
  @TestData("back", "back")
  public async endsOnlyTheScriptOfAStuckPageThatSharesItsProcessAndLoadsThen(kind: string, load: string): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    harness.contents.isProcessShared = true;

    const leaving = OpenWebViewTests.leaveAsync(harness, kind, true);
    await OpenWebViewTests.drainAsync();
    const early = harness.contents.calls.length;
    await OpenWebViewTests.elapseStuckAsync(harness);
    await leaving;
    await OpenWebViewTests.elapseStuckAsync(harness);

    Assert.areEqual(0, early);
    Assert.areEqual(load, harness.contents.calls.join(","));
    Assert.isTrue(harness.contents.debugger.methods().includes("Runtime.terminateExecution"));
    Assert.areEqual(1, harness.logs.filter(t => t.includes("ends its page's running script")).length);
  }

  @TestMethod
  public async asksNoPageThatHasNotLoadedOrHasCrashedAndEndsNothingOfOneThatAnswers(): Promise<void> {
    const results: string[] = [];
    for (const [step, isShared] of [["empty", false], ["empty", true], ["crashed", true], ["answers", true]] as const) {
      const harness = await OpenWebViewTests.showStuckAsync();
      harness.contents.isProcessShared = isShared;
      if (step === "empty")
        harness.contents.url = String.empty;
      if (step === "crashed")
        harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
      if (step === "answers")
        harness.contents.onAsk = () => Promise.resolve(0);
      await OpenWebViewTests.leaveAsync(harness, "address", true);
      const isScriptEnded = harness.contents.debugger.methods().includes("Runtime.terminateExecution");
      results.push(`${step} ${harness.contents.asks} ${harness.contents.calls.join(",")} ${isScriptEnded}`);
    }

    Assert.areEqual(["empty 0", "empty 0", "crashed 0", "answers 1"].map(t => `${t} load https://example.com/b false`).join("|"), results.join("|"));
  }

  @TestMethod
  @TestData(0)
  @TestData(1)
  public async restoresOnlyOneFileNameEvenIfHistoryContainsAnother(index: number): Promise<void> {
    const entries = ["file:///Trip.html", "file:///Other.html"].map(url => ({ url, title: url }));
    const saved = new WebViewSavedSession(new WebViewHistory(entries, index), null);
    const harness = new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", saved);
    harness.open.setAllowedOrigins([], true);
    const contents = OpenWebViewTests.rendererless();
    const binding = harness.open.bindAsync(contents, true);
    await harness.open.navigateAsync(index === 0 ? "file:///Trip.html" : "file:///Other.html", true, undefined, false, false, true);
    await binding;
    await OpenWebViewTests.drainAsync();
    Assert.areEqual("about:blank", contents.history[1]);
    Assert.isTrue(harness.open.savedPage?.isClosed === true);
    Assert.areEqual(contents.history[index], contents.getURL());
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async wakesAFileInItsSectionUnderANewAddress(cleared: boolean): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, true, undefined, true).startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.open.offerFile(pathToFileURL(join(tmpdir(), "Trip.html")).href);
    await harness.open.navigateAsync("file:///Trip.html", false, undefined, true, false, true);
    const file = harness.open.savedPage;
    if (Object.isNull(file))
      throw new Error("Expected a file.");
    harness.contents.show(file.access.address);
    harness.contents.showInPage(file.access.address + "#map");
    const copy = await harness.open.copySessionAsync();
    Assert.areEqual("Trip.html,Trip.html", copy?.history.entries.map(t => t.title).join(","));
    if (cleared)
      harness.open.removeKept(WebViewSessionRemoval.ofAll(["file:///Trip.html"]));
    await harness.open.keepAsync();
    OpenWebViewTests.destroy(harness);
    const fresh = OpenWebViewTests.rendererless();
    await harness.open.bindAsync(fresh, true);
    await OpenWebViewTests.drainAsync();
    Assert.isFalse(harness.open.savedPage === file);
    Assert.areEqual(cleared, harness.open.savedPage?.isClosed);
    Assert.areEqual(harness.open.savedPage?.access.address + "#map", fresh.getURL());
    Assert.areEqual(2, fresh.history.length);
  }

  @TestMethod
  public async saysThatMovingAFileItShowsNeedsANewChoiceThere(): Promise<void> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, true, undefined, true).startAsync();
    harness.open.setAllowedOrigins([], true);
    harness.open.offerFile(pathToFileURL(join(tmpdir(), "Trip.html")).href);
    await harness.open.navigateAsync("file:///Trip.html", false, undefined, true, false, true);
    const file = harness.open.savedPage;
    if (Object.isNull(file))
      throw new Error("Expected a file.");
    harness.contents.show(file.access.address);

    Assert.isTrue((await harness.open.findMoveLossesAsync()).includes(WebViewSleepAnswer.SavedPage));
    Assert.isFalse(await harness.open.saveForMoveAsync(new Set()));
  }

  @TestMethod
  public async retriesAStalledFileAsANoticeAfterItsHistoryIsCleared(): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    harness.open.setAllowedOrigins([], true);
    harness.open.offerFile(pathToFileURL(join(tmpdir(), "Trip.html")).href);
    await harness.open.navigateAsync("file:///Trip.html", false, undefined, true, false, true);
    const first = harness.open.savedPage;
    if (Object.isNull(first))
      throw new Error("Expected an opening.");
    await OpenWebViewTests.elapseStuckAsync(harness);
    Assert.isTrue(harness.contents.calls.includes("end process"));
    harness.open.removeKept(WebViewSessionRemoval.ofAll(["file:///Trip.html"]));
    harness.contents.emit("render-process-gone", {}, { reason: "crashed" });
    await OpenWebViewTests.drainAsync();
    Assert.isTrue(harness.open.savedPage?.isClosed === true);
    Assert.isFalse(first === harness.open.savedPage);
  }

  @TestMethod
  public async refusesReloadWhenThePermissionToNavigateHasEnded(): Promise<void> {
    const harness = await OpenWebViewTests.showStuckAsync();
    harness.open.setAllowedOrigins([], true);
    harness.open.offerFile(pathToFileURL(join(tmpdir(), "Trip.html")).href);
    await harness.open.navigateAsync("file:///Trip.html", false, undefined, true, false, true);
    const file = harness.open.savedPage;
    if (Object.isNull(file))
      throw new Error("Expected an opening.");
    harness.contents.show(file.access.address);
    harness.open.revokePublicNavigation();
    await harness.open.actAsync(WebViewAction.Reload, undefined, true);
    Assert.isFalse(harness.contents.calls.includes("reload"));
    Assert.areEqual(file, harness.open.savedPage);
  }

  private static async showNumberedAsync(): Promise<OpenWebViewHarness> {
    const harness = await OpenWebViewTests.showAsync(OpenWebViewTests.NAVIGATIONS);
    harness.contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", loaderId: "first", url: "https://example.com/first" } });
    for (const page of ["first", "a", "last"])
      harness.contents.show(`https://example.com/${page}`);
    harness.contents.index = 1;
    harness.contents.url = "https://example.com/a";
    OpenWebViewTests.number(harness.contents);
    return harness;
  }

  private static number(contents: FakeWebViewContents): void {
    let calls = 0;
    contents.onNavigate = () => {
      calls += 1;
      OpenWebViewTests.startOwn(contents, `call ${calls}`);
    };
  }

  private static startOwn(contents: FakeWebViewContents, loaderId: string): void {
    contents.debugger.receive(OpenWebViewTests.STARTED, { frameId: "main", url: "https://example.com/next", loaderId, navigationType: "differentDocument" });
  }

  private static showLoader(contents: FakeWebViewContents, loaderId: string): void {
    const url = `https://example.com/${loaderId.replace(" ", "-")}`;
    contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", loaderId, url } });
    contents.show(url);
    contents.index = 1;
    contents.history = ["https://example.com/first", url, "https://example.com/last"];
  }

  private static readLoad(harness: OpenWebViewHarness): string {
    const state = harness.events.filter(t => t.kind === WebViewEventKind.State).at(-1);
    return Object.isUndefined(state?.details["load"]) ? "none" : String(state.details["load"]);
  }

  private static async showStuckAsync(): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION).startAsync();
    harness.open.setAllowedOrigins(["https://example.com"]);
    harness.session.addresses.set("example.com", ["93.184.216.34"]);
    for (const page of ["first", "a", "last"])
      harness.contents.show(`https://example.com/${page}`);
    harness.contents.index = 1;
    harness.contents.url = "https://example.com/a";
    harness.contents.loading = true;
    harness.contents.onAsk = () => Promise.withResolvers<unknown>().promise;
    harness.contents.calls.length = 0;
    harness.events.length = 0;
    return harness;
  }

  private static leaveAsync(harness: OpenWebViewHarness, kind: string, isPersons: boolean): Promise<JsonObject | null> {
    const open = harness.open;
    switch (kind) {
      case "address":
        return open.navigateAsync("https://example.com/b", false, undefined, isPersons);
      case "reload":
        return open.actAsync(WebViewAction.Reload, undefined, isPersons);
      case "back":
        return open.actAsync(WebViewAction.Back, undefined, isPersons);
      default:
        return open.actAsync(WebViewAction.Forward, undefined, isPersons);
    }
  }

  private static async elapseStuckAsync(harness: OpenWebViewHarness): Promise<void> {
    for (const wait of [2000, 500, 500]) {
      await OpenWebViewTests.drainAsync();
      harness.waits.elapse(wait);
      await OpenWebViewTests.drainAsync();
    }
  }

  private static zoomByPerson(harness: OpenWebViewHarness, input: string, isIn: boolean): void {
    if (input === "wheel")
      harness.contents.emit("zoom-changed", {}, isIn ? "in" : "out");
    else
      harness.contents.prevent("before-input-event", isIn ? OpenWebViewTests.input("=", "Equal", true) : OpenWebViewTests.input("-", "Minus", true));
  }

  private static input(key: string, code: string, isControl: boolean, type: string = "keyDown", isAutoRepeat: boolean = false): JsonObject {
    return { type, key, code, isAutoRepeat, control: isControl, alt: false, shift: false, meta: false };
  }

  @TestMethod
  @TestData("the page's own")
  @TestData("a slow site's")
  public async loadsAPageAgainOverAnEmptyOneWhenThePersonTakesItsCameraBack(frames: string): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents, open } = harness;
    const refusedBefore = contents.prevent("will-prevent-unload");

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    const isLeft = contents.prevent("will-prevent-unload");
    if (frames === "a slow site's")
      OpenWebViewTests.pauseRequest(contents, "2", "frame", "other");
    OpenWebViewTests.pauseRequest(contents, "1", "main", "empty");
    OpenWebViewTests.commitCall(contents, "empty");
    await taken;
    await OpenWebViewTests.drainAsync();
    const refusedAfter = contents.prevent("will-prevent-unload");
    const callsBefore = contents.calls.length;
    contents.emit("did-stop-loading");
    OpenWebViewTests.commitCall(contents, "real");
    contents.emit("did-stop-loading");

    Assert.areEqual("false,true,false", [refusedBefore, isLeft, refusedAfter].join(","));
    Assert.areEqual(["Fetch.enable", ...frames === "a slow site's" ? ["Fetch.continueRequest"] : [], "Fetch.fulfillRequest", "Fetch.disable"].join(","), OpenWebViewTests.readReplacing(contents));
    Assert.areEqual("1 reload,reload", `${callsBefore} ${contents.calls.join(",")}`);
    Assert.isFalse(open.permissions.holdsDevices);
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, "DevicesEnded"));
    Assert.isTrue(harness.describe().includes('DevicesEnded {"origin":"https://example.com","permissions":["Camera"]}'));
  }

  @TestMethod
  public async leavesAPageAloneThatDoesNotHoldWhatThePersonTakesBack(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents, open } = harness;

    await harness.permissions.setAsync([new WebViewSitePermission("https://example.net", WebViewPermission.Camera, WebViewPermissionSetting.Block)]);
    await harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Microphone, WebViewPermissionSetting.Block)]);
    const isHeld = open.permissions.holdsDevices;
    contents.destroyed = true;
    await OpenWebViewTests.takeCameraBackAsync(harness);

    Assert.isTrue(isHeld);
    Assert.areEqual("", OpenWebViewTests.readReplacing(contents));
    Assert.areEqual(0, contents.calls.length);
  }

  @TestMethod
  public async endsAPagesDevicesOnceForTwoChangesAtTheSameTime(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();

    const taken = [OpenWebViewTests.takeCameraBackAsync(harness), harness.permissions.clearAsync()];
    await OpenWebViewTests.drainAsync();
    OpenWebViewTests.pauseRequest(harness.contents, "1", "main", "empty");
    OpenWebViewTests.commitCall(harness.contents, "empty");
    await Promise.all(taken);

    Assert.areEqual("Fetch.enable,Fetch.fulfillRequest,Fetch.disable", OpenWebViewTests.readReplacing(harness.contents));
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, "DevicesEnded"));
  }

  @TestMethod
  public async letsThePersonsNewerLoadTakeThePageWithTheCameraAway(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents, open } = harness;

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    await open.navigateAsync("https://example.com/next", false, undefined, true);
    const isLeft = contents.prevent("will-prevent-unload");
    OpenWebViewTests.pauseRequest(contents, "1", "main", "next");
    contents.show("https://example.com/next");
    await taken;
    contents.emit("did-stop-loading");

    Assert.isFalse(isLeft);
    Assert.areEqual("Fetch.enable,Fetch.continueRequest,Fetch.disable", OpenWebViewTests.readReplacing(contents));
    Assert.areEqual("reload,load https://example.com/next", contents.calls.join(","));
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, "DevicesEnded"));
  }

  @TestMethod
  @TestData("holds", "reload")
  @TestData("refuses the engine", "reload")
  @TestData("newer load", "load https://example.com/next")
  public async endsTheProcessOfAPageThatDoesNotLeaveAndLoadsItAgain(way: string, load: string): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents, open } = harness;
    if (way === "refuses the engine")
      contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    if (way === "newer load")
      await OpenWebViewTests.startNextAsync(harness, true);
    if (way !== "refuses the engine")
      harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    contents.emit("render-process-gone", {}, { reason: "killed" });
    await taken;

    Assert.isTrue(contents.calls.join(",").endsWith(`stop,end process,${load}`), contents.calls.join(","));
    Assert.areEqual("1 0", `${OpenWebViewTests.countEvents(harness, "DevicesEnded")} ${OpenWebViewTests.countEvents(harness, "Crashed")}`);
    Assert.isFalse(open.permissions.holdsDevices);
    Assert.areEqual(1, harness.logs.filter(t => t.includes("took back its camera or microphone")).length);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async endsAStuckPagesScriptBeforeTheProcessItSharesWithAnotherTab(isFreed: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents } = harness;
    contents.isProcessShared = true;
    contents.onAsk = () => Promise.withResolvers<unknown>().promise;
    contents.debugger.replies.set("Runtime.terminateExecution", () => Promise.reject(new Error("Nothing runs.")));

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    const callsMeanwhile = contents.calls.length;
    if (isFreed) {
      OpenWebViewTests.pauseRequest(contents, "2", "main", "empty");
      OpenWebViewTests.commitCall(contents, "empty");
    }
    else {
      harness.waits.elapse(1000);
      await OpenWebViewTests.drainAsync();
      contents.emit("render-process-gone", {}, { reason: "killed" });
    }
    await taken;

    Assert.areEqual(1, contents.debugger.methods().filter(t => t === "Runtime.terminateExecution").length);
    Assert.areEqual(isFreed ? "1 reload" : "1 reload,stop,end process,reload", `${callsMeanwhile} ${contents.calls.join(",")}`);
    Assert.areEqual("1 0", `${OpenWebViewTests.countEvents(harness, "DevicesEnded")} ${OpenWebViewTests.countEvents(harness, "Crashed")}`);
  }

  @TestMethod
  @TestData(false, "reload")
  @TestData(true, "")
  public async endsNoScriptOfAPageThatAnswersAndStartsNothingOnceItHasLeft(hasLeft: boolean, calls: string): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents } = harness;
    contents.isProcessShared = true;
    contents.onAsk = () => {
      if (hasLeft)
        contents.show("https://example.com/next");
      return Promise.resolve(0);
    };

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    if (!hasLeft)
      OpenWebViewTests.commitCall(contents, "real");
    await taken;

    Assert.isFalse(contents.debugger.methods().includes("Runtime.terminateExecution"));
    Assert.areEqual(calls, contents.calls.join(","));
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, "DevicesEnded"));
  }

  @TestMethod
  @TestData("ended", "1 0", "stop,end process,reload")
  @TestData("left", "1 0", "stop,end process")
  @TestData("destroyed", "0 0", "stop,end process")
  @TestData("closed", "0 0", "stop,end process,stop")
  public async answersOnlyOnceTheDevicesHaveEndedHoweverLongTheProcessStays(way: string, events: string, calls: string): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents, open } = harness;
    contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));
    let isAnswered = false;

    const taken = OpenWebViewTests.takeCameraBackAsync(harness).then(() => {
      isAnswered = true;
    });
    for (let round = 0; round < 5; round++) {
      await OpenWebViewTests.drainAsync();
      harness.waits.elapse(1000);
    }
    await OpenWebViewTests.drainAsync();
    const during = `${isAnswered} ${open.permissions.holdsDevices} ${OpenWebViewTests.countEvents(harness, "DevicesEnded")}`;
    switch (way) {
      case "ended":
        contents.emit("render-process-gone", {}, { reason: "killed" });
        break;
      case "left":
        contents.show("https://example.com/next");
        break;
      case "destroyed":
        contents.destroyed = true;
        contents.emit("destroyed");
        break;
      default:
        open.close();
    }
    await taken;
    const seen = `${OpenWebViewTests.countEvents(harness, "DevicesEnded")} ${OpenWebViewTests.countEvents(harness, "Crashed")}`;

    Assert.areEqual("false true 0", during);
    Assert.areEqual(events, seen);
    Assert.areEqual(calls, contents.calls.join(","));
  }

  @TestMethod
  public async reportsACrashAfterThePageThatHeldTheCameraHasLeft(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents } = harness;
    contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    contents.show("https://example.com/next");
    await taken;
    contents.emit("render-process-gone", {}, { reason: "crashed" });

    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, "Crashed"));
  }

  @TestMethod
  @TestData(false, true)
  @TestData(false, false)
  @TestData(true, false)
  public async keepsThePersonsLoadThatStartsWhileTheHostWaits(isForm: boolean, commits: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync(isForm);
    const { contents } = harness;
    const answer = Promise.withResolvers<unknown>();
    contents.isProcessShared = true;
    contents.onAsk = () => answer.promise;

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    await OpenWebViewTests.startNextAsync(harness, false);
    answer.resolve(0);
    await OpenWebViewTests.drainAsync();
    const callsMeanwhile = contents.calls.join(",");
    if (commits)
      contents.show("https://example.com/next");
    else {
      harness.waits.elapse(1000);
      await OpenWebViewTests.drainAsync();
      contents.emit("render-process-gone", {}, { reason: "killed" });
    }
    await taken;

    const load = "load https://example.com/next";
    Assert.areEqual(load, callsMeanwhile);
    Assert.areEqual(commits ? load : `${load},stop,end process,${load}`, contents.calls.join(","));
    Assert.areEqual(0, OpenWebViewTests.countReloads(harness));
    Assert.areEqual("1 0", `${OpenWebViewTests.countEvents(harness, "DevicesEnded")} ${OpenWebViewTests.countEvents(harness, "Crashed")}`);
  }

  @TestMethod
  public async keepsThePersonsLoadThatStartsWhileTheProcessEnds(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents, open } = harness;
    contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    await open.navigateAsync("https://example.com/next", false, undefined, true);
    contents.emit("render-process-gone", {}, { reason: "killed" });
    await taken;

    Assert.isTrue(contents.calls.join(",").endsWith("load https://example.com/next"), contents.calls.join(","));
    Assert.areEqual(0, contents.calls.filter(t => t === "reload").length);
  }

  @TestMethod
  @TestData(true, false, "", 1)
  @TestData(true, true, "load https://example.com/next,load https://example.com/next", 0)
  @TestData(false, true, "load https://example.com/next,load https://example.com/next", 0)
  public async leavesAnotherTabsSentFormAloneAndKeepsItsNewerLoad(isForm: boolean, isLoading: boolean, calls: string, crashes: number): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const other = await OpenWebViewTests.showWithCameraAsync(isForm);
    harness.contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));
    harness.sharing = [other.open];
    if (isLoading) {
      await OpenWebViewTests.startNextAsync(other, true);
      other.contents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false, url: "https://example.com/next" });
    }

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    for (const { contents } of [harness, other])
      contents.emit("render-process-gone", {}, { reason: "killed" });
    await taken;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual(calls, other.contents.calls.join(","));
    Assert.areEqual(0, OpenWebViewTests.countReloads(other));
    Assert.areEqual(crashes, OpenWebViewTests.countEvents(other, "Crashed"));
  }

  @TestMethod
  public async reportsAnEndedFormPageInsteadOfSendingItsFormAgain(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync(true);
    harness.contents.onIsolated = () => Promise.reject(new Error("The page is gone."));

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    harness.contents.emit("render-process-gone", {}, { reason: "killed" });
    await taken;

    Assert.areEqual("stop,end process", harness.contents.calls.join(","));
    Assert.areEqual(1, OpenWebViewTests.countReloads(harness));
    Assert.areEqual("1 1", `${OpenWebViewTests.countEvents(harness, "DevicesEnded")} ${OpenWebViewTests.countEvents(harness, "Crashed")}`);
  }

  @TestMethod
  public async leavesALoadThePageStartsBeforeItsRequestsAreHeldToItself(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents } = harness;
    const enabled = Promise.withResolvers<JsonObject>();
    contents.debugger.replies.set("Fetch.enable", () => enabled.promise);

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    OpenWebViewTests.startFromPage(contents);
    contents.loading = true;
    enabled.resolve({});
    await OpenWebViewTests.drainAsync();
    OpenWebViewTests.pauseRequest(contents, "1", "main", "other");
    OpenWebViewTests.commitCall(contents, "other");
    await taken;

    Assert.areEqual(String.empty, contents.calls.join(","));
    Assert.areEqual("Fetch.enable,Fetch.continueRequest,Fetch.disable", OpenWebViewTests.readReplacing(contents));
    Assert.areEqual("1 0", `${OpenWebViewTests.countEvents(harness, "DevicesEnded")} ${OpenWebViewTests.countEvents(harness, "Crashed")}`);
  }

  @TestMethod
  public async replacesAPageThatStillLoadsAfterTheHostRefusedItsOwnMove(): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const { contents } = harness;
    contents.loading = true;
    const isRefused = contents.navigateFrame("https://example.net/", true);

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    const calls = contents.calls.join(",");
    OpenWebViewTests.pauseRequest(contents, "1", "main", "empty");
    OpenWebViewTests.commitCall(contents, "empty");
    await taken;

    Assert.isTrue(isRefused);
    Assert.areEqual("reload", calls);
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, "DevicesEnded"));
  }

  @TestMethod
  @TestData("alone", "the page starts another", 1, 1, 0)
  @TestData("alone", "the page asks for another", 1, 1, 0)
  @TestData("alone", "in flight", 1, 1, 0)
  @TestData("alone", "led on", 1, 1, 0)
  @TestData("alone", "the page sends one", 0, 1, 0)
  @TestData("alone", "the person starts another", 1, 0, 2)
  @TestData("alone", "the person leaves an ordinary page", 0, 0, 2)
  @TestData("held by the page", "the page starts another", 1, 1, 0)
  @TestData("held by the page", "the page asks for another", 1, 1, 0)
  @TestData("held by the page", "in flight", 1, 1, 0)
  @TestData("held by the page", "led on", 1, 1, 0)
  @TestData("held by the page", "the page sends one", 0, 1, 0)
  @TestData("held by the page", "the person starts another", 1, 0, 2)
  @TestData("held by the page", "the person leaves an ordinary page", 0, 0, 2)
  @TestData("sharing", "the page starts another", 1, 1, 0)
  @TestData("sharing", "the page asks for another", 1, 1, 0)
  @TestData("sharing", "in flight", 1, 1, 0)
  @TestData("sharing", "led on", 1, 1, 0)
  @TestData("sharing", "the page sends one", 0, 1, 0)
  @TestData("sharing", "the person starts another", 1, 0, 2)
  @TestData("sharing", "the person leaves an ordinary page", 0, 0, 2)
  public async sendsAFormOnceAndKeepsTheLoadUnderWayAsItsProcessEnds(place: string, way: string, sends: number, crashes: number, loads: number): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const sender = place === "sharing" ? await OpenWebViewTests.showWithCameraAsync() : harness;
    if (place !== "held by the page")
      harness.contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));
    harness.sharing = place === "sharing" ? [sender.open] : [];
    await OpenWebViewTests.sendFormAsync(sender, way);

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    if (place === "held by the page") {
      harness.waits.elapse(1000);
      await OpenWebViewTests.drainAsync();
    }
    for (const { contents } of new Set([harness, sender]))
      contents.emit("render-process-gone", {}, { reason: "killed" });
    await taken;
    await OpenWebViewTests.drainAsync();

    const calls = sender.contents.calls.filter(t => t.startsWith("load "));
    Assert.areEqual(sends, calls.filter(t => t.includes(" with ")).length);
    Assert.areEqual(loads, calls.filter(t => t === "load https://example.com/next").length);
    Assert.areEqual(crashes, OpenWebViewTests.countEvents(sender, "Crashed"));
    Assert.areEqual(0, OpenWebViewTests.countReloads(sender) + sender.contents.calls.filter(t => t === "reload").length);
  }

  @TestMethod
  @TestData("the page starts another")
  @TestData("the person stopped it")
  public async loadsTheShownPageOfATabWhoseOwnLoadIsNoLongerUnderWay(way: string): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const other = await OpenWebViewTests.showWithCameraAsync();
    harness.contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));
    harness.sharing = [other.open];
    await OpenWebViewTests.startNextAsync(other, true);
    if (way === "the person stopped it")
      other.contents.loading = false;
    else
      OpenWebViewTests.startFromPage(other.contents);

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    for (const { contents } of [harness, other])
      contents.emit("render-process-gone", {}, { reason: "killed" });
    await taken;
    await OpenWebViewTests.drainAsync();

    Assert.areEqual("load https://example.com/next,reload", other.contents.calls.join(","));
    Assert.areEqual(0, OpenWebViewTests.countEvents(other, "Crashed"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async loadsAgainOnlyTheTabsThatLostTheSameProcess(isShared: boolean): Promise<void> {
    const harness = await OpenWebViewTests.showWithCameraAsync();
    const other = await OpenWebViewTests.showWithCameraAsync();
    const crashed = await OpenWebViewTests.showWithCameraAsync();
    crashed.contents.emit("render-process-gone", {}, { reason: "crashed" });
    harness.sharing = [other.open, crashed.open];

    const taken = OpenWebViewTests.takeCameraBackAsync(harness);
    await OpenWebViewTests.drainAsync();
    harness.waits.elapse(1000);
    await OpenWebViewTests.drainAsync();
    harness.contents.emit("render-process-gone", {}, { reason: "killed" });
    if (isShared)
      other.contents.emit("render-process-gone", {}, { reason: "killed" });
    await taken;
    await OpenWebViewTests.drainAsync();
    const during = OpenWebViewTests.countEvents(other, "Crashed");
    other.contents.emit("render-process-gone", {}, { reason: "crashed" });

    Assert.areEqual(isShared ? "reload" : "", other.contents.calls.join(","));
    Assert.areEqual("", crashed.contents.calls.join(","));
    Assert.areEqual("0 1", `${during} ${OpenWebViewTests.countEvents(other, "Crashed")}`);
  }

  private static async startNextAsync(harness: OpenWebViewHarness, isPersons: boolean): Promise<void> {
    await harness.open.navigateAsync("https://example.com/next", false, undefined, isPersons);
    harness.contents.loading = true;
  }

  private static startFromPage(contents: FakeWebViewContents): void {
    contents.emit("did-start-navigation",
      { url: "https://example.com/other", isMainFrame: true, isSameDocument: false, initiator: new FakeWebViewFrame(1, "https://example.com") });
  }

  private static createFormLead(url: string): WebViewPageLead {
    return new WebViewPageLead("https://example.com", new WebViewSentForm(url, "application/x-www-form-urlencoded", [new TextEncoder().encode("code=1")]));
  }

  private static async sendFormAsync(harness: OpenWebViewHarness, way: string): Promise<void> {
    const { contents, open } = harness;
    const url = "https://example.com/a";
    const sent = { id: 9, url, resourceType: "mainFrame", method: "POST" };
    if (way === "the person leaves an ordinary page")
      return OpenWebViewTests.startNextAsync(harness, true);
    if (way === "the page sends one") {
      OpenWebViewTests.startFromPage(contents);
      contents.loading = true;
      await open.judgeRequestAsync({ ...sent, url: "https://example.com/other" });
      return;
    }
    await open.navigateAsync(url, false, undefined, true, false, true, OpenWebViewTests.createFormLead(url));
    contents.loading = true;
    await open.judgeRequestAsync(sent);
    if (way === "led on") {
      open.noteRedirect({ ...sent, redirectURL: "https://example.com/result" });
      await open.judgeRequestAsync({ ...sent, url: "https://example.com/result", method: "GET" });
    }
    if (way === "in flight" || way === "led on")
      return;
    OpenWebViewTests.commitCall(contents, "form");
    Assert.isTrue(await open.permissions.requestAsync([WebViewPermission.Camera], { requestingUrl: url, isMainFrame: true }));
    if (way === "the person starts another")
      await OpenWebViewTests.startNextAsync(harness, true);
    else if (way === "the page starts another")
      OpenWebViewTests.startFromPage(contents);
    else
      contents.navigateFrame("https://example.com/other", true);
  }

  private static async showWithCameraAsync(isForm: boolean = false): Promise<OpenWebViewHarness> {
    const harness = await OpenWebViewTests.showAsync(WebViewDeclaration.fromJson({ permissions: ["Camera", "Microphone"] }));
    const { contents, open } = harness;
    if (isForm)
      await open.judgeRequestAsync({ id: 5, url: "https://example.com/a", method: "POST", resourceType: "mainFrame" });
    OpenWebViewTests.commitCall(contents, "first");
    await harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow)]);
    Assert.isTrue(await open.permissions.requestAsync([WebViewPermission.Camera], { requestingUrl: "https://example.com/a", isMainFrame: true }));
    contents.calls.length = 0;
    contents.debugger.sent.length = 0;
    harness.events.length = 0;
    return harness;
  }

  private static takeCameraBackAsync(harness: OpenWebViewHarness): Promise<boolean> {
    return harness.permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Block)]);
  }

  private static pauseRequest(contents: FakeWebViewContents, requestId: string, frameId: string, networkId: string): void {
    contents.debugger.receive("Fetch.requestPaused", { requestId, frameId, networkId, request: { url: "https://example.com/a" } });
  }

  private static commitCall(contents: FakeWebViewContents, loaderId: string): void {
    contents.debugger.receive(OpenWebViewTests.NAVIGATED, { frame: { id: "main", loaderId, url: "https://example.com/a" } });
    contents.show("https://example.com/a");
  }

  private static readReplacing(contents: FakeWebViewContents): string {
    return contents.debugger.methods().filter(t => t.startsWith("Fetch.")).join(",");
  }

  private static countEvents(harness: OpenWebViewHarness, kind: string): number {
    return harness.events.filter(t => t.kind === kind).length;
  }

  @TestMethod
  public async opensAPageWhoseCertificateIsNotTrustedOnceThePersonChoseTo(): Promise<void> {
    const book = new WebViewCertificateBook();
    const harness = await OpenWebViewTests.openWithCertificatesAsync(book);
    const { contents, open } = harness;

    const first = await OpenWebViewTests.meetCertificateAsync(harness, "https://printer.example/a", "A");
    const failure = harness.describe();
    harness.events.length = 0;
    const isUnknownTaken = open.openUntrusted("2");
    const isTaken = open.openUntrusted("1");
    const isTakenAgain = open.openUntrusted("1");
    await OpenWebViewTests.drainAsync();
    const second = await OpenWebViewTests.meetCertificateAsync(harness, "https://printer.example/a", "A");

    Assert.areEqual("false,false,true,false,true", [first, isUnknownTaken, isTaken, isTakenAgain, second].join(","));
    Assert.isTrue(failure.includes("LoadFailed {\"address\":\"https://printer.example/a\",\"code\":-202,\"description\":\"ERR_CERT_AUTHORITY_INVALID\",\"certificate\":\"Untrusted\",\"id\":\"1\"}"), failure);
    Assert.isTrue(failure.includes("RequestRefused {\"request\":\"certificate\""), failure);
    Assert.isFalse(failure.includes("isUntrusted"), failure);
    Assert.areEqual(1, contents.calls.filter(t => t === "reload").length);
    Assert.areEqual("printer.example,printer.example", harness.session.strictChecks.join(","));
    Assert.isTrue(harness.events.at(-1)?.details["isUntrusted"] === true, harness.describe());
    Assert.isFalse(harness.describe().includes("LoadFailed"), harness.describe());
    book.clear(null);
    contents.showInPage("https://printer.example/a#b");
    Assert.isTrue(harness.events.at(-1)?.details["isUntrusted"] === true, harness.describe());
    contents.show("https://example.com/");
    Assert.isUndefined(harness.events.at(-1)?.details["isUntrusted"]);
  }

  @TestMethod
  @TestData("another certificate")
  @TestData("another port")
  @TestData("another site")
  @TestData("a site that turned strict")
  @TestData("an answer that was cleared")
  @TestData("a certificate withdrawn")
  public async refusesAPageAgainFor(way: string): Promise<void> {
    const book = new WebViewCertificateBook();
    const harness = await OpenWebViewTests.openWithCertificatesAsync(book);
    await OpenWebViewTests.meetCertificateAsync(harness, "https://printer.example/", "A");
    Assert.isTrue(harness.open.openUntrusted("1"));
    if (way === "a site that turned strict")
      harness.session.strictHosts.add("printer.example");
    if (way === "an answer that was cleared")
      book.clear(null);
    harness.events.length = 0;

    const address = way === "another port" ? "https://printer.example:8443/" : way === "another site" ? "https://nas.example/" : "https://printer.example/";
    const isTrusted = await OpenWebViewTests.meetCertificateAsync(harness, address, way === "another certificate" ? "B" : "A", way === "a certificate withdrawn" ? "ERR_CERT_REVOKED" : undefined);

    const failure = harness.events.find(t => t.kind === WebViewEventKind.LoadFailed);
    const mayOpen = way !== "a site that turned strict" && way !== "a certificate withdrawn";
    Assert.areEqual(false, isTrusted);
    Assert.areEqual(mayOpen ? "2" : undefined, failure?.details["id"]);
    Assert.areEqual(way === "a site that turned strict" ? true : undefined, failure?.details["isStrict"]);
    Assert.areEqual(mayOpen, harness.open.openUntrusted("2"));
  }

  @TestMethod
  @TestData("a new load", "https://printer.example/")
  @TestData("an agent's control", "https://printer.example/")
  @TestData("a failure that isn't shown", "https://example.com/")
  public async takesNoChoiceOnceThePageThatAskedIsGoneAfter(way: string, address: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithCertificatesAsync(new WebViewCertificateBook());
    await OpenWebViewTests.meetCertificateAsync(harness, "https://printer.example/", "A", undefined, address);

    if (way === "a new load")
      harness.contents.emit("did-start-navigation", { url: "https://example.com/", isMainFrame: true, isSameDocument: false });
    if (way === "an agent's control")
      await harness.open.setControlledAsync(true);

    Assert.isFalse(harness.open.openUntrusted("1"));
    Assert.isFalse(harness.contents.calls.includes("reload"));
  }

  @TestMethod
  public async refusesACertificateWhoseLoadWasLeftWhileTheSiteWasChecked(): Promise<void> {
    const harness = await OpenWebViewTests.openWithCertificatesAsync(new WebViewCertificateBook());
    const hold = Promise.withResolvers<void>();
    harness.session.strictHold = hold.promise;
    const answered = OpenWebViewTests.askCertificateAsync(harness, "https://printer.example/", "A", true);
    await OpenWebViewTests.drainAsync();

    harness.contents.emit("did-start-navigation", { url: "https://example.com/", isMainFrame: true, isSameDocument: false });
    hold.resolve();

    Assert.areEqual(false, await answered);
    harness.contents.emit("did-fail-load", {}, -202, "ERR_CERT_AUTHORITY_INVALID", "https://printer.example/", true, 1, 1);
    Assert.isFalse(harness.describe().includes("\"certificate\":"), harness.describe());
  }

  @TestMethod
  public async countsASiteTheEngineCannotTellOfAsStrict(): Promise<void> {
    const harness = await OpenWebViewTests.openWithCertificatesAsync(new WebViewCertificateBook());
    harness.session.strictHold = Promise.reject(new Error("The session is gone."));

    await OpenWebViewTests.meetCertificateAsync(harness, "https://printer.example/", "A");

    const failure = harness.events.find(t => t.kind === WebViewEventKind.LoadFailed);
    Assert.areEqual("true,", [failure?.details["isStrict"], failure?.details["id"]].join(","));
  }

  @TestMethod
  public async letsAPagesOtherRequestsThroughOnlyToItsOwnSiteThePersonOpened(): Promise<void> {
    const harness = await OpenWebViewTests.openWithCertificatesAsync(new WebViewCertificateBook());
    for (const [index, site] of ["https://printer.example/", "https://nas.example/"].entries()) {
      await OpenWebViewTests.meetCertificateAsync(harness, site, "A");
      Assert.isTrue(harness.open.openUntrusted(String(index + 1)));
    }
    const askAsync = (address: string, fingerprint: string = "A"): Promise<boolean | null> => OpenWebViewTests.askCertificateAsync(harness, address, fingerprint, false);

    harness.contents.show("https://printer.example/");
    const own = [await askAsync("https://printer.example/a.png"), await askAsync("https://printer.example/a.png", "B"), await askAsync("https://nas.example/a.png"), await askAsync("wss://printer.example/")];
    harness.contents.show("https://example.com/");
    const others = await askAsync("https://printer.example/a.png");

    Assert.areEqual("true,,,,", [...own, others].join(","));
  }

  @TestMethod
  public async leavesEveryCertificateToTheEngineInAnAppWithAgents(): Promise<void> {
    const harness = await OpenWebViewTests.openWithCertificatesAsync(null);

    const answer = await OpenWebViewTests.askCertificateAsync(harness, "https://printer.example/", "A", true);
    harness.contents.emit("did-fail-load", {}, -202, "ERR_CERT_AUTHORITY_INVALID", "https://printer.example/", true, 1, 1);

    Assert.isNull(answer);
    Assert.areEqual("RequestRefused {\"request\":\"certificate\",\"origin\":\"null\"}|LoadFailed {\"address\":\"https://printer.example/\",\"code\":-202,\"description\":\"ERR_CERT_AUTHORITY_INVALID\"}", harness.describe());
    Assert.isFalse(harness.open.openUntrusted("1"));
  }

  @TestMethod
  public async asksForThePagesSignInAndTakesItAwayOnceAnotherLoadStarts(): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true);
    const answers: string[] = [];
    await OpenWebViewTests.loadAsync(harness, "http://router.example/");
    const ask = (): boolean => OpenWebViewTests.askSignIn(harness, "http://router.example/", true, answers);

    Assert.isTrue(ask());
    Assert.isTrue(harness.describe().includes("SignInRequested {\"id\":\"1\",\"host\":\"router.example\",\"isProxy\":false,\"isSecure\":false,\"isRetry\":false}"), harness.describe());
    harness.contents.emit("did-start-navigation", { url: "https://example.com/", isMainFrame: true, isSameDocument: false });
    Assert.isTrue(harness.describe().includes("SignInSettled {\"id\":\"1\"}"), harness.describe());
    ask();
    harness.contents.loading = false;
    harness.contents.emit("did-stop-loading");
    await OpenWebViewTests.loadAsync(harness, "http://router.example/");
    ask();
    await harness.open.setControlledAsync(true);

    Assert.areEqual("nobody,nobody,nobody", answers.join(","));
    Assert.areEqual(3, OpenWebViewTests.countEvents(harness, WebViewEventKind.SignInSettled));
    Assert.areEqual(0, OpenWebViewTests.countEvents(harness, WebViewEventKind.RequestRefused));
  }

  @TestMethod
  @TestData("closes")
  @TestData("clears its profile")
  public async takesTheSignInAwayOnceTheView(way: string): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true);
    const answers: string[] = [];
    await OpenWebViewTests.loadAsync(harness, "http://router.example/");
    OpenWebViewTests.askSignIn(harness, "http://router.example/", true, answers);

    if (way === "closes")
      harness.open.close();
    else
      harness.open.clearProfile();

    Assert.areEqual("nobody", answers.join(","));
    Assert.areEqual(false, harness.open.signIns?.enter("1", "ada", "late"));
  }

  @TestMethod
  @TestData(true, true)
  @TestData(false, true)
  @TestData(false, false)
  public async takesTheSignInAwayBeforeThePersonsStopReachesTheEngine(isPage: boolean, isLoading: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true);
    const answers: string[] = [];
    const stop = harness.contents.stop.bind(harness.contents);
    harness.contents.stop = () => {
      answers.push("stop");
      stop();
    };
    harness.open.isShown = true;
    harness.contents.show("http://router.example/");
    if (isPage)
      await OpenWebViewTests.loadAsync(harness, "http://router.example/");
    harness.contents.loading = isLoading;
    OpenWebViewTests.askSignIn(harness, "http://router.example/", isPage, answers);

    const answer = await harness.open.actAsync(WebViewAction.Stop);
    harness.contents.loading = false;
    harness.contents.emit("did-stop-loading");

    Assert.areEqual(isLoading ? "nobody,stop" : "nobody", answers.join(","));
    Assert.areEqual("Started", answer?.["kind"]);
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, WebViewEventKind.SignInSettled));
    Assert.areEqual(false, harness.open.signIns?.enter("1", "ada", "late"));
  }

  @TestMethod
  public async takesAPagesSignInOnlyForTheLoadItIsOn(): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true);
    const answers: string[] = [];
    const ask = (url: string, isMainFrame: boolean = true): boolean => OpenWebViewTests.askSignIn(harness, url, isMainFrame, answers);

    ask("http://router.example/");
    await OpenWebViewTests.loadAsync(harness, "https://start.example/");
    await OpenWebViewTests.loadAsync(harness, "http://router.example/");
    ask("https://start.example/");
    ask("http://router.example/", false);
    Assert.areEqual("nobody,nobody,nobody", answers.join(","));
    ask("http://router.example/");
    ask("http://router.example/", false);

    Assert.areEqual("nobody,nobody,nobody,nobody", answers.join(","));
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, WebViewEventKind.SignInRequested));
  }

  @TestMethod
  public async saysThatASiteOpenedDespiteItsCertificateIsntSecure(): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true, new WebViewCertificateBook());
    await OpenWebViewTests.meetCertificateAsync(harness, "https://printer.example/", "A");
    Assert.isTrue(harness.open.openUntrusted("1"));

    for (const url of ["https://printer.example/", "https://other.example/"]) {
      await OpenWebViewTests.loadAsync(harness, url);
      OpenWebViewTests.askSignIn(harness, url, true, []);
    }

    Assert.areEqual("false,true", harness.events.filter(t => t.kind === WebViewEventKind.SignInRequested).map(t => String(t.details["isSecure"])).join(","));
  }

  @TestMethod
  public async asksForAPartOnlyInAShownViewAndNeverForAnotherSite(): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true);
    const answers: string[] = [];
    harness.contents.show("http://router.example/");

    harness.open.isShown = false;
    OpenWebViewTests.askSignIn(harness, "http://router.example/a.png", false, answers);
    harness.open.isShown = true;
    OpenWebViewTests.askSignIn(harness, "http://other.example/a.png", false, answers);
    Assert.areEqual(0, OpenWebViewTests.countEvents(harness, WebViewEventKind.SignInRequested));
    OpenWebViewTests.askSignIn(harness, "http://router.example/a.png", false, answers);

    Assert.areEqual("nobody,nobody", answers.join(","));
    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, WebViewEventKind.SignInRequested));
  }

  @TestMethod
  public async asksForThePageInAHiddenViewToo(): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true);
    harness.open.isShown = false;
    await OpenWebViewTests.loadAsync(harness, "http://router.example/");

    OpenWebViewTests.askSignIn(harness, "http://router.example/", true, []);

    Assert.areEqual(1, OpenWebViewTests.countEvents(harness, WebViewEventKind.SignInRequested));
  }

  @TestMethod
  public async keepsACancelUntilAnotherDocumentShows(): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(true, true);
    const answers: string[] = [];
    const ask = (): boolean => OpenWebViewTests.askSignIn(harness, "http://router.example/a.png", false, answers);
    harness.open.isShown = true;
    harness.contents.show("http://router.example/");
    ask();
    harness.open.signIns?.cancel("1");

    harness.contents.emit("did-start-navigation", { url: "http://router.example/b", isMainFrame: true, isSameDocument: false });
    ask();
    Assert.areEqual("nobody,nobody", answers.join(","));
    harness.contents.show("http://router.example/b");
    ask();

    Assert.areEqual("nobody,nobody", answers.join(","));
    Assert.areEqual(2, OpenWebViewTests.countEvents(harness, WebViewEventKind.SignInRequested));
  }

  @TestMethod
  @TestData(false, true)
  @TestData(true, false)
  public async refusesEverySignInUnlessTheModuleTakesItInAnAppWithoutAgents(isDeclared: boolean, isWithoutAgents: boolean): Promise<void> {
    const harness = await OpenWebViewTests.openWithSignInsAsync(isDeclared, isWithoutAgents);
    const answers: string[] = [];

    OpenWebViewTests.askSignIn(harness, "http://router.example/", true, answers);

    Assert.isNull(harness.open.signIns);
    Assert.areEqual("nobody", answers.join(","));
    Assert.isTrue(harness.describe().includes("RequestRefused {\"request\":\"authentication\""), harness.describe());
  }

  private static async loadAsync(harness: OpenWebViewHarness, url: string): Promise<void> {
    Assert.isTrue(await OpenWebViewTests.allowsAsync(harness.open, { id: harness.events.length + 100, url, webContentsId: 7, resourceType: "mainFrame", method: "GET" }));
  }

  private static async openWithSignInsAsync(isDeclared: boolean, isWithoutAgents: boolean, book: WebViewCertificateBook | null = null): Promise<OpenWebViewHarness> {
    const declaration = WebViewDeclaration.fromJson({ ...OpenWebViewTests.DECLARATION.toJson(), signIns: isDeclared });
    const harness = await new OpenWebViewHarness(declaration, "linux", null, true, false, new SiteGate(), true, isWithoutAgents ? () => Promise.resolve() : null, true, book).startAsync();
    harness.open.setAllowedOrigins([], true);
    return harness;
  }

  private static askSignIn(harness: OpenWebViewHarness, url: string, isMainFrame: boolean, answers: string[]): boolean {
    return harness.contents.prevent("login", { url, isMainFrame, isRequestForNavigation: isMainFrame, firstAuthAttempt: true }, { isProxy: false, host: "router.example", port: 80, realm: "Router" },
      (name?: string) => answers.push(name ?? "nobody"));
  }

  private static async openWithCertificatesAsync(book: WebViewCertificateBook | null): Promise<OpenWebViewHarness> {
    const harness = await new OpenWebViewHarness(OpenWebViewTests.DECLARATION, "linux", null, true, false, new SiteGate(), true, () => Promise.resolve(), true, book).startAsync();
    harness.open.setAllowedOrigins([], true);
    return harness;
  }

  private static async askCertificateAsync(harness: OpenWebViewHarness, address: string, fingerprint: string, isMainFrame: boolean, error: string = "ERR_CERT_AUTHORITY_INVALID"): Promise<boolean | null> {
    const event = new FakePreventableEvent();
    const answer = Promise.withResolvers<boolean>();
    harness.contents.emit("certificate-error", event, address, `net::${error}`, { fingerprint }, answer.resolve, isMainFrame);
    return event.isPrevented ? await answer.promise : null;
  }

  private static async meetCertificateAsync(harness: OpenWebViewHarness, address: string, fingerprint: string, error: string = "ERR_CERT_AUTHORITY_INVALID", shown: string = address): Promise<boolean | null> {
    const { contents } = harness;
    contents.emit("did-start-navigation", { url: address, isMainFrame: true, isSameDocument: false });
    const isTrusted = await OpenWebViewTests.askCertificateAsync(harness, address, fingerprint, true, error);
    if (isTrusted === true)
      contents.show(address);
    else {
      contents.showError(shown);
      contents.emit("did-fail-load", {}, -202, error, address, true, 1, 1);
    }
    return isTrusted;
  }
}
