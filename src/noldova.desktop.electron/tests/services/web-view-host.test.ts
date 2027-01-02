/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, renameSync, rmSync, rmdirSync } from "node:fs";
import { link, mkdtemp, open, readFile, readdir, rm, rmdir, stat, statfs, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import "@noldova/context.core";
import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  Event, Failure, FailureCode, type IKeyStroke, Response, ShellEvents, WebViewAction, type WebViewAnswered, WebViewCommand, WebViewDeclaration, WebViewDownloadPermit, WebViewDownloadRules, WebViewHistoryRules,
  WebViewDownloads, WebViewFailureKind, WebViewKeyAccount, WebViewPane, WebViewPermission, WebViewPrivacy, WebViewPrivacyDeclaration, WebViewThirdPartyCookies
} from "@noldova/desktop.protocol";

import { KeyringNoticeKind } from "../../src/enums/keyring-notice-kind.js";
import { ScrollPhase } from "../../src/enums/scroll-phase.js";
import { ProfileNotClearedException } from "../../src/exceptions/profile-not-cleared.exception.js";
import type { IIpcEvent } from "../../src/interfaces/i-ipc-event.js";
import { Resources } from "../../src/resources.js";
import { ProtectedStorage } from "../../src/services/protected-storage.js";
import { ShellOpener } from "../../src/services/shell-opener.js";
import { SiteGate } from "../../src/services/site-gate.js";
import { WebViewDownloadMark } from "../../src/services/web-view-download-mark.js";
import { DeveloperToolsPlaceStore } from "../../src/services/developer-tools-place-store.js";
import { WebViewDownloadRegistry } from "../../src/services/web-view-download-registry.js";
import { FilePresence } from "../../src/services/file-presence.js";
import { WebViewHost } from "../../src/services/web-view-host.js";
import { WebViewOriginCheck } from "../../src/services/web-view-origin-check.js";
import { WebViewProfiles } from "../../src/services/web-view-profiles.js";
import { WebViewSessionStore } from "../../src/services/web-view-session-store.js";
import { FolderCreation } from "@noldova/desktop.runtime";
import { Condition } from "../fixtures/condition.fixture.js";
import { CookiesFileFixture } from "../fixtures/cookies-file.fixture.js";
import { DeveloperToolsLookFixture } from "../fixtures/developer-tools-look.fixture.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeDockHost } from "../fixtures/fake-dock-host.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeFormPage } from "../fixtures/fake-form-page.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakePopUpWindow } from "../fixtures/fake-pop-up-window.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FakeSecretStorageHost } from "../fixtures/fake-secret-storage-host.fixture.js";
import { FakeShellHost } from "../fixtures/fake-shell-host.fixture.js";
import { FakeWebViewDownloadItem } from "../fixtures/fake-web-view-download-item.fixture.js";
import type { FakeWebView } from "../fixtures/fake-web-view.fixture.js";
import type { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";
import { FakeWebViewEngine } from "../fixtures/fake-web-view-engine.fixture.js";
import { FakeWebViewEngineFolder } from "../fixtures/fake-web-view-engine-folder.fixture.js";
import { FakeWebViewFilterCaller } from "../fixtures/fake-web-view-filter-caller.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import type { SentDebuggerCommand } from "../fixtures/sent-debugger-command.fixture.js";
import { UnlistableKeysFixture } from "../fixtures/unlistable-keys.fixture.js";
import { UnreadableSessionEngineFixture } from "../fixtures/unreadable-session-engine.fixture.js";
import { WebViewBoxRequestFixture } from "../fixtures/web-view-box-request.fixture.js";
import { WebViewMenuParamsFixture } from "../fixtures/web-view-menu-params.fixture.js";

class SessionHostHarness implements AsyncDisposable {
  private static readonly PARTITION: string = "persist:browser.workspace-1";
  private static readonly PANE: JsonObject = { name: "browser.pane" };

  private readonly store: WebViewSessionStore;
  public readonly engine: FakeWebViewEngine = new FakeWebViewEngine();
  public readonly storage: FakeSecretStorageHost = new FakeSecretStorageHost();
  public readonly logs: string[] = [];
  public readonly presses: string[] = [];
  public readonly cancelledShortcuts: number[] = [];
  public readonly focuses: number[] = [];
  public readonly filterCaller: FakeWebViewFilterCaller = new FakeWebViewFilterCaller();
  public readonly profile: string;
  public readonly host: WebViewHost;
  public readonly downloads: WebViewDownloadRegistry;
  public readonly told: string[] = [];
  public readonly shown: string[] = [];
  public readonly inputs: string[] = [];
  public readonly temporaryNotes: boolean[] = [];
  public isConnected: boolean = false;
  public declarationsRead: Promise<void> = Promise.resolve();

  public constructor(kept: string | null, downloads: WebViewDownloadRegistry, declaration: WebViewDeclaration = new WebViewDeclaration(), localModule: string | null = null,
    findCommand: (windowId: number, stroke: IKeyStroke) => string | null = () => null, isUnlimited: boolean = false) {
    const folder = kept ?? "missing";
    this.profile = join(folder, "browser.workspace-1");
    this.downloads = downloads;
    this.store = new WebViewSessionStore(() => folder, new ProtectedStorage(this.storage, "linux"), t => this.logs.push(t));
    const session = this.engine.readSession(SessionHostHarness.PARTITION);
    session.folder = Object.isNull(kept) ? null : this.profile;
    session.addresses.set("example.com", ["93.184.216.34"]);
    this.host = new WebViewHost(this.engine, new WebViewOriginCheck([], [], true, isUnlimited), () => this.declarationsRead.then(() => new Map([["browser", declaration]])), "linux",
      (_window, t) => this.shown.push(`${t.view} ${t.kind} ${JSON.stringify(t.details)}`), (t, u, v, w) => this.presses.push(`${t} ${u.key} ${v}${w ? " in a pop-up" : String.empty}`), (_window, t) => this.inputs.push(`${String(t["view"])} ${String(t["kind"])}`), () => this.isConnected, t => this.told.push(...t.events.map(u => `${u.view} ${u.kind} ${JSON.stringify(u.details)}`)), t => this.logs.push(t),
      () => null, () => undefined, () => undefined, downloads,
      this.filterCaller, () => undefined, this.store, t => t === 1 ? "main" : undefined, () => Promise.resolve([]), new SiteGate(),
      new WebViewProfiles(() => folder, new ProtectedStorage(this.storage, "linux"), "linux", t => this.logs.push(t)), t => this.temporaryNotes.push(t),
      new DeveloperToolsPlaceStore(new FakeDeviceFileStore(), t => this.logs.push(t)), new FakeDisplayHost(), localModule, findCommand, t => this.focuses.push(t), t => this.cancelledShortcuts.push(t));
  }

  public async openAsync(sessionKey: string | null, rules?: WebViewDownloadRules, partition: string = SessionHostHarness.PARTITION,
    keepsFormText: boolean = false, historyOf: string | null = null, startsFresh: boolean = false, keepsClosedHistory: boolean = false,
    pane: JsonObject = SessionHostHarness.PANE, allowInspect: boolean = false, profile: string = "workspace-1"): Promise<FakeWebView> {
    const opened = await this.host.openAsync(1, "browser", pane, profile, null, rules?.toJson(),
      new WebViewHistoryRules(sessionKey, keepsFormText, historyOf, startsFresh, keepsClosedHistory).toJson(), allowInspect);
    const view = JsonReader.fromValue(opened).readObject("view").readString("id");
    await this.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, view, ["https://example.com"]));
    const guest = this.engine.createGuest(1, partition);
    const isPristine = this.engine.claim(1, partition, view);
    this.engine.attached(1, guest.contents);
    if (!isPristine)
      await this.host.attachAsync(1, "browser", view, guest.contents.id);
    return guest;
  }

  public clearAsync(value: JsonValue = "workspace-1"): Promise<WebViewAnswered> {
    return this.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.ClearProfile, null, value));
  }

  public removeAsync(value: JsonValue = "workspace-1"): Promise<WebViewAnswered> {
    return this.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.RemoveKeptEntries, null, value));
  }

  public settleAsync(): Promise<void> {
    return new Promise(resolve => this.store.settle(resolve));
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.settleAsync();
    await new Promise<void>(resolve => this.host.settleCaches(resolve));
  }

  public async filesAsync(): Promise<number> {
    return (await readdir(join(this.profile, "noldova-web-view-sessions")).catch(() => [])).length;
  }
}

class SoundHostHarness extends SessionHostHarness {
  private constructor(folder: string, downloads: WebViewDownloadRegistry) {
    super(folder, downloads, WebViewDeclaration.fromJson({ methods: [{ name: "Input.insertText", parameters: { text: { required: true } } }], permissions: ["Autoplay"], popUps: true, privacy: { settings: true } }));
  }

  public static async useAsync(downloads: WebViewDownloadRegistry, run: (harness: SoundHostHarness) => Promise<void>): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), "web-view-sound-"));
    try {
      await using harness = new SoundHostHarness(folder, downloads);
      await run(harness);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  public async openSoundAsync(startAddress: string | null, startsMuted: boolean = false): Promise<{ readonly view: string; readonly guest: FakeWebView; readonly startsSound: boolean }> {
    const opened = await this.host.openAsync(1, "browser", { name: "browser.pane" }, "workspace-1", null, undefined, new WebViewHistoryRules(null, false, null, false, false, startAddress, startsMuted).toJson());
    const view = JsonReader.fromValue(opened).readObject("view").readString("id");
    return { view, ...await this.attachSoundAsync(view) };
  }

  public async openEmptyAsync(isShown: boolean = true, isSelected: boolean = isShown): Promise<string> {
    const opened = await this.host.openAsync(1, "browser", { name: "browser.pane" }, "workspace-1", null, undefined, new WebViewHistoryRules().toJson());
    const view = JsonReader.fromValue(opened).readObject("view").readString("id");
    await this.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, view, ["https://example.com", "https://example.net"]));
    this.host.setShown(1, "browser", view, isShown);
    this.host.setSelected(1, "browser", view, isSelected);
    return view;
  }

  public navigateTypedAsync(view: string, url: string, keepsAsking: boolean = false, pageOrigin: string | null | undefined = undefined): Promise<JsonObject | null> {
    return this.host.navigateAsync(1, "browser", view, url, false, true, keepsAsking, false, pageOrigin, undefined, true);
  }

  public controlAsync(view: string, isControlled: boolean): Promise<WebViewAnswered> {
    return this.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetControlled, view, isControlled));
  }

  public async attachSoundAsync(view: string): Promise<{ readonly guest: FakeWebView; readonly startsSound: boolean }> {
    const started = this.startAttach(view);
    await started.attached;
    return started;
  }

  public startAttach(view: string): { readonly guest: FakeWebView; readonly startsSound: boolean; readonly attached: Promise<JsonObject | null> } {
    const partition = "persist:browser.workspace-1";
    const guest = this.engine.createGuest(1, partition);
    this.engine.claim(1, partition, view);
    const startsSound = this.engine.startsSound(1, partition, view);
    this.engine.attached(1, guest.contents);
    return { guest, startsSound, attached: this.host.attachAsync(1, "browser", view, guest.contents.id) };
  }

  public async attachAfterAsync(view: string, changeAsync: () => Promise<unknown>): Promise<{ readonly startsSound: boolean; readonly attached: Promise<JsonObject | null>; readonly guest: FakeWebView }> {
    const partition = "persist:browser.workspace-1";
    const guest = this.engine.createGuest(1, partition);
    this.engine.claim(1, partition, view);
    const startsSound = this.engine.startsSound(1, partition, view);
    await changeAsync();
    this.engine.attached(1, guest.contents);
    return { startsSound, attached: this.host.attachAsync(1, "browser", view, guest.contents.id), guest };
  }

  public static loadsOf(guest: FakeWebView): string {
    return guest.contents.calls.filter(t => t.startsWith("load ")).join(",");
  }

  public pass(milliseconds: number): void {
    this.engine.time += milliseconds;
    this.engine.clock.advance(milliseconds);
  }

  public clearSiteAsync(origin: string): Promise<WebViewAnswered> {
    return this.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.ClearSiteData, null, { profileKey: "workspace-1", origin }));
  }

  public chooseSoundAsync(origin: string, setting: string): Promise<boolean> {
    return this.host.setPermissionAsync("browser", "workspace-1", { origin, permission: "Autoplay", setting });
  }

  public override async [Symbol.asyncDispose](): Promise<void> {
    await this.clearSiteAsync("https://unused.example");
    await super[Symbol.asyncDispose]();
  }
}

@TestClass
export class WebViewHostTests {
  private static readonly PARTITION: string = "persist:browser.workspace-1";
  private static readonly FULL_SCREENS: string = JSON.stringify([{ isFullScreen: true, origin: null }, { isFullScreen: false, origin: null }]);
  private static readonly REFUSING: JsonObject = new WebViewDownloadRules().toJson();
  private static readonly PANE: JsonObject = { name: "browser.pane" };
  private static readonly ALLOWED: readonly string[] = ["https://example.com", "https://*.example.org"];
  private static readonly PNG: string = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  private static readonly DECLARATION: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Page.captureScreenshot", parameters: { format: { values: ["png"] } } },
      { name: "Input.dispatchKeyEvent", parameters: { type: { required: true }, key: {}, code: {}, modifiers: {} } }
    ],
    events: ["Page.loadEventFired"]
  });
  private static readonly DOMAINS: WebViewDeclaration = WebViewDeclaration.fromJson({
    methods: [
      { name: "Runtime.enable" },
      { name: "Network.enable", parameters: { maxTotalBufferSize: {} } },
      { name: "Log.enable" },
      { name: "Log.disable" }
    ]
  });
  private static readonly DOMAIN_METHODS: readonly string[] = ["Runtime.enable", "Network.enable", "Log.enable", "Log.disable"];
  private static readonly NEW_WINDOWS: WebViewDeclaration = new WebViewDeclaration(WebViewHostTests.DECLARATION.methods, WebViewHostTests.DECLARATION.events, [], true);
  private static readonly POP_UPS: WebViewDeclaration = WebViewDeclaration.fromJson({ popUps: true, filter: { requests: true }, privacy: { settings: true } });
  private static readonly KEYS: WebViewDeclaration = WebViewDeclaration.fromJson({
    ...WebViewHostTests.DECLARATION.toJson(),
    keys: [{ name: "reload", keys: ["Mod+R", "F5"], macKeys: ["Mod+R"] }, { name: "newTab", keys: ["Mod+T"] }]
  });

  private calls: number = 0;

  @TestMethod
  public async letsAViewStartItsSoundAtASiteThePersonAllowsAndMutesItOnTheWayToAnother(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      const before = await harness.openSoundAsync("https://example.com/watch");
      await harness.chooseSoundAsync("https://example.com", "Allow");

      const allowed = await harness.openSoundAsync("https://example.com/watch");
      const other = await harness.openSoundAsync("https://example.net/");
      const blank = await harness.openSoundAsync(null);
      allowed.guest.contents.show("https://example.com/watch");
      const shown = allowed.guest.contents.isMuted;
      allowed.guest.contents.loading = true;
      allowed.guest.contents.emit("did-start-navigation", { url: "https://example.com/go", isMainFrame: true, isSameDocument: false });
      const own = allowed.guest.contents.isMuted;
      allowed.guest.contents.emit("did-redirect-navigation", { url: "https://example.net/", isMainFrame: false, isSameDocument: false });
      const frame = allowed.guest.contents.isMuted;
      allowed.guest.contents.emit("did-redirect-navigation", { url: "https://example.net/", isMainFrame: true, isSameDocument: false });
      const redirected = allowed.guest.contents.isMuted;
      allowed.guest.contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://example.com/go", true, 1, 1);
      const late = allowed.guest.contents.isMuted;
      allowed.guest.contents.loading = false;
      allowed.guest.contents.emit("did-stop-loading");

      Assert.areEqual("false,true,false,false", [before, allowed, other, blank].map(t => t.startsSound).join(","));
      Assert.areEqual("false,false,false,true,true,false", [shown, own, frame, redirected, late, allowed.guest.contents.isMuted].join(","));
    });
  }

  @TestMethod
  public async startsTheSoundOfAViewThatComesBackByThePageItShowedAndOnlyWhileItShows(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      await harness.chooseSoundAsync("https://example.net", "Allow");
      const { view, guest } = await harness.openSoundAsync("https://example.com/");
      guest.contents.show("https://example.net/watch");

      harness.host.setShown(1, "browser", view, false);
      const hidden = await harness.attachSoundAsync(view);
      harness.host.setShown(1, "browser", view, true);
      const shown = await harness.attachSoundAsync(view);

      Assert.areEqual("false,true", [hidden.startsSound, shown.startsSound].join(","));
    });
  }

  @TestMethod
  public async startsAnEmptyViewAnewForItsFirstAddressOnASiteWhoseSoundMayStartAndAsksForItOnce(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const view = await harness.openEmptyAsync();
      const empty = await harness.attachSoundAsync(view);
      await harness.host.navigateAsync(1, "browser", view, "about:blank", true);

      const first = harness.host.navigateAsync(1, "browser", view, "https://example.com/watch");
      const asked = harness.inputs.join(",");
      empty.guest.contents.endPage();
      const fresh = await harness.attachSoundAsync(view);
      const answer = await first;
      fresh.guest.contents.show("https://example.com/watch");
      const isMuted = fresh.guest.contents.isMuted;
      await harness.host.navigateAsync(1, "browser", view, "https://example.com/next");

      Assert.areEqual(`${view} Renew`, asked);
      Assert.areEqual("false,true,false", [empty.startsSound, fresh.startsSound, isMuted].join(","));
      Assert.isNotNull(answer);
      Assert.areEqual("load about:blank|load https://example.com/watch,load https://example.com/next", [empty, fresh].map(t => SoundHostHarness.loadsOf(t.guest)).join("|"));
      Assert.areEqual(asked, harness.inputs.join(","));
    });
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async startsAnEmptyViewAnewForAnAddressTypedBeforeItsPageIsConnected(isBinding: boolean): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const view = await harness.openEmptyAsync();
      const early = isBinding ? null : harness.host.navigateAsync(1, "browser", view, "https://example.com/watch");
      const empty = harness.startAttach(view);
      const typed = early ?? harness.host.navigateAsync(1, "browser", view, "https://example.com/watch");
      await Condition.waitAsync(() => harness.inputs.length > 0);

      const fresh = await harness.attachSoundAsync(view);
      const answers = await Promise.all([empty.attached, typed]);

      Assert.areEqual(0, answers.filter(t => Object.isNull(t)).length);
      Assert.areEqual(`${view} Renew`, harness.inputs.join(","));
      Assert.areEqual("false,true", [empty.startsSound, fresh.startsSound].join(","));
      Assert.areEqual("|load https://example.com/watch", [empty, fresh].map(t => SoundHostHarness.loadsOf(t.guest)).join("|"));
    });
  }

  @TestMethod
  public async startsAHiddenEmptyViewOfTheSelectedTabAnewForATypedAddress(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const view = await harness.openEmptyAsync(false, true);
      const empty = await harness.attachSoundAsync(view);

      const typed = harness.navigateTypedAsync(view, "https://example.com/watch");
      empty.guest.contents.endPage();
      const fresh = await harness.attachSoundAsync(view);

      Assert.isNotNull(await typed);
      Assert.areEqual(`${view} Renew`, harness.inputs.join(","));
      Assert.areEqual("false,true", [empty.startsSound, fresh.startsSound].join(","));
      Assert.areEqual("|load https://example.com/watch", [empty, fresh].map(t => SoundHostHarness.loadsOf(t.guest)).join("|"));
    });
  }

  @TestMethod
  @TestData("a link opened behind")
  @TestData("a chosen address in the selected tab")
  @TestData("a typed address in a tab behind")
  @TestData("a typed address that keeps asking")
  @TestData("an address a page chose")
  @TestData("a typed address in a view an agent controls")
  @TestData("a typed address while an agent's control is undecided")
  @TestData("a typed address that doesn't count as a press")
  @TestData("a typed address that fills the view it opened")
  public async keepsThePageOfAHiddenEmptyViewFor(way: string): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const view = await harness.openEmptyAsync(false, way !== "a link opened behind" && way !== "a typed address in a tab behind");
      const { guest } = await harness.attachSoundAsync(view);
      const url = "https://example.com/watch";
      const controls = way === "a typed address in a view an agent controls" ? [await harness.controlAsync(view, true)]
        : way === "a typed address while an agent's control is undecided" ? [harness.controlAsync(view, false), harness.controlAsync(view, true)] : [];

      const answer = way === "a link opened behind" ? harness.host.navigateAsync(1, "browser", view, url, false, true, false, false, "https://example.net")
        : way === "a chosen address in the selected tab" ? harness.host.navigateAsync(1, "browser", view, url, false, true)
        : way === "a typed address that doesn't count as a press" ? harness.host.navigateAsync(1, "browser", view, url, false, false, false, false, undefined, undefined, true)
        : way === "a typed address that fills the view it opened" ? harness.host.navigateAsync(1, "browser", view, url, true, true, false, false, undefined, undefined, true)
          : harness.navigateTypedAsync(view, url, way === "a typed address that keeps asking", way === "an address a page chose" ? null : undefined);

      Assert.isNotNull(await answer);
      await Promise.all(controls);
      Assert.areEqual(String.empty, harness.inputs.join(","));
      Assert.areEqual(1, guest.contents.calls.filter(t => t.startsWith("load ")).length);
    });
  }

  @TestMethod
  @TestData("another address", false)
  @TestData("another address", true)
  @TestData("another typed address", false)
  @TestData("another tab", false)
  @TestData("another tab", true)
  @TestData("an agent", false)
  @TestData("an agent", true)
  @TestData("the shown view", true)
  public async bindsAHiddenViewsSoundToTheTypedAddressThatLoads(change: string, isStarting: boolean): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      for (const origin of ["https://example.com", "https://example.net"])
        await harness.chooseSoundAsync(origin, "Allow");
      const view = await harness.openEmptyAsync(false, true);
      await harness.attachSoundAsync(view);
      const answers: Promise<unknown>[] = [harness.navigateTypedAsync(view, "https://example.com/watch")];
      const changeIt = (): void => {
        if (change === "another address" || change === "the shown view")
          answers.push(harness.host.navigateAsync(1, "browser", view, "https://example.net/next"));
        else if (change === "another typed address")
          answers.push(harness.navigateTypedAsync(view, "https://example.net/next"));
        else if (change === "another tab")
          harness.host.setSelected(1, "browser", view, false);
        else
          answers.push(harness.controlAsync(view, true));
        if (change === "the shown view")
          harness.host.setShown(1, "browser", view, true);
      };

      if (!isStarting)
        changeIt();
      const typed = harness.startAttach(view);
      if (isStarting)
        changeIt();
      const isRenewed = change === "another address" || isStarting && change !== "the shown view";
      if (isRenewed)
        await Condition.waitAsync(() => harness.inputs.length === 2);
      const last = isRenewed ? harness.startAttach(view) : typed;
      await Promise.all([typed.attached, last.attached, ...answers]);
      const isNext = change.startsWith("another address") || change === "another typed address" || change === "the shown view";
      const url = isNext ? "https://example.net/next" : "https://example.com/watch";
      last.guest.contents.show(url);

      const isHeard = change === "another typed address" || change === "the shown view";
      Assert.areEqual(isRenewed ? 2 : 1, harness.inputs.length);
      Assert.areEqual(isStarting || change === "another address" || isHeard, typed.startsSound);
      Assert.areEqual(isHeard, last.startsSound);
      Assert.areEqual(!isHeard, last.guest.contents.isMuted);
      Assert.areEqual(`load ${url}`, SoundHostHarness.loadsOf(last.guest));
      Assert.areEqual(isRenewed ? String.empty : `load ${url}`, SoundHostHarness.loadsOf(typed.guest));
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async startsAHiddenViewWithoutItsSoundWhenThePersonBlocksItBeforeTheTypedAddressLoads(isStarting: boolean): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      const url = "https://example.com/watch";
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const view = await harness.openEmptyAsync(false, true);
      await harness.attachSoundAsync(view);
      const blockAsync = (): Promise<boolean> => harness.chooseSoundAsync("https://example.com", "Block");

      const answer = harness.navigateTypedAsync(view, url);
      if (!isStarting)
        await blockAsync();
      const typed = await harness.attachAfterAsync(view, isStarting ? blockAsync : (): Promise<void> => Promise.resolve());
      if (isStarting)
        await Condition.waitAsync(() => harness.inputs.length === 2);
      const last = isStarting ? harness.startAttach(view) : typed;
      await Promise.all([typed.attached, last.attached, answer]);
      last.guest.contents.show(url);

      Assert.areEqual(isStarting ? 2 : 1, harness.inputs.length);
      Assert.areEqual(`${isStarting},false,true`, [typed.startsSound, last.startsSound, last.guest.contents.isMuted].join(","));
      Assert.areEqual(`load ${url}`, [...new Set([typed.guest, last.guest])].map(t => SoundHostHarness.loadsOf(t)).filter(t => t.length > 0).join("|"));
    });
  }

  @TestMethod
  public async hearsFromTheViewsOwnWindowThatItsTabIsSelected(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      const view = await harness.openEmptyAsync();

      const answers = [[1, "browser", "true"], [1, "notes", true], [2, "browser", true], [1, "browser", true]] as const;

      Assert.areEqual("false,false,false,true", answers.map(([window, module, isSelected]) => harness.host.setSelected(window, module, view, isSelected)).join(","));
    });
  }

  @TestMethod
  @TestData(false, "https://example.com/watch", "https://example.com/next")
  @TestData(true, "https://example.net/", "https://example.com/watch")
  public async keepsThePageOfAViewThatIsHiddenOrWasAskedForAnotherSiteFirst(isShown: boolean, first: string, second: string): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const view = await harness.openEmptyAsync(isShown);
      const { guest } = await harness.attachSoundAsync(view);

      await harness.host.navigateAsync(1, "browser", view, first);
      harness.host.setShown(1, "browser", view, true);
      await harness.host.navigateAsync(1, "browser", view, second);

      Assert.areEqual(String.empty, harness.inputs.join(","));
      Assert.areEqual(`load ${first},load ${second}`, SoundHostHarness.loadsOf(guest));
    });
  }

  @TestMethod
  public async followsThePersonsChoiceInAnOpenView(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const { guest } = await harness.openSoundAsync("https://example.com/watch");
      guest.contents.show("https://example.com/watch");

      await harness.chooseSoundAsync("https://example.com", "Block");
      const blocked = guest.contents.isMuted;
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const allowed = guest.contents.isMuted;
      await harness.host.clearPermissionsAsync("browser", "workspace-1", "https://example.com");
      const cleared = guest.contents.isMuted;
      await harness.chooseSoundAsync("https://example.com", "Allow");
      const again = guest.contents.isMuted;
      await harness.clearAsync({ profileKey: "workspace-1", kinds: ["Permissions"] });

      Assert.areEqual("true,false,true,false,true", [blocked, allowed, cleared, again, guest.contents.isMuted].join(","));
    });
  }

  @TestMethod
  public async mutesAViewWithItsPopUpsOnlyForItsOwnModuleAndWindowAndTellsIt(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      const { view, guest } = await harness.openSoundAsync("https://example.com/watch", true);
      await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, view, ["https://example.com"]));
      guest.contents.show("https://example.com/watch");
      const open = (id: number): FakePopUpWindow => {
        const popUp = new FakePopUpWindow(id);
        guest.contents.inputInPage("mouseDown");
        guest.contents.openWindow("https://example.com/player", "https://example.com/", "new-window", "popup")?.open?.(popUp);
        popUp.contents.show("https://example.com/player");
        return popUp;
      };
      const states = (popUp: FakePopUpWindow): string => `${String(guest.contents.isMuted)} ${String(popUp.contents.isMuted)}`;
      const first = open(811);
      const seen = [states(first)];

      const refused = [harness.host.mute(2, "browser", view, false), harness.host.mute(1, "notes", view, false), harness.host.mute(1, "browser", view, "no")];
      const taken = harness.host.mute(1, "browser", view, false);
      seen.push(states(first));
      harness.host.mute(1, "browser", view, true);
      seen.push(states(first));
      first.close();
      const second = open(812);
      seen.push(states(second));
      harness.host.mute(1, "browser", view, false);
      seen.push(states(second));

      Assert.areEqual("false,false,false,true", [...refused, taken].join(","));
      Assert.areEqual("true true,false false,true true,true true,false false", seen.join(","));
    });
  }

  @TestMethod
  public async mutesAPopUpThatItsOpenerFillsBeforeItsFirstPageAndGoesByTheSiteAfterIt(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      const { view, guest } = await harness.openSoundAsync("https://example.com/watch", true);
      await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, view, ["https://example.com", "https://other.example"]));
      guest.contents.show("https://example.com/watch");
      const popUp = new FakePopUpWindow(813);
      guest.contents.inputInPage("mouseDown");
      guest.contents.openWindow(String.empty, "https://example.com/", "new-window", "popup")?.open?.(popUp);
      const seen = [popUp.contents.isMuted];

      for (const isMuted of [false, true, false]) {
        harness.host.mute(1, "browser", view, isMuted);
        seen.push(popUp.contents.isMuted);
      }
      for (const address of ["https://other.example/", "https://example.com/player"]) {
        popUp.contents.show(address);
        seen.push(popUp.contents.isMuted);
      }

      Assert.areEqual("true,false,true,false,true,false", seen.join(","));
    });
  }

  @TestMethod
  @TestData("an agent's input")
  @TestData("another page of the view")
  @TestData("the page's crash")
  @TestData("the view's close")
  public async learnsNoSiteOnceSomethingElseEndsItsSevenSeconds(end: string): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      const { view, guest } = await harness.openSoundAsync("https://example.com/watch");
      await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, view, ["https://example.com"]));
      guest.contents.show("https://example.com/watch");
      guest.contents.inputInPage("mouseDown");
      guest.contents.isAudible = true;
      guest.contents.emit("audio-state-changed");

      if (end === "an agent's input") {
        void harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.Send, view, { method: "Input.insertText", params: { text: "k" }, timeoutMilliseconds: 1000 }));
        await Condition.waitAsync(() => guest.contents.texts.length > 0);
      }
      else if (end === "another page of the view")
        await harness.attachSoundAsync(view);
      else if (end === "the page's crash")
        guest.contents.emit("render-process-gone", {}, { reason: "crashed" });
      else {
        harness.host.close(1, "browser", view);
        await harness.clearSiteAsync("https://example.com");
      }
      harness.pass(7_000);
      await setImmediate();

      Assert.isFalse((await harness.openSoundAsync("https://example.com/watch")).startsSound);
    });
  }

  @TestMethod
  @TestData("https://example.net", true)
  @TestData("https://example.com", false)
  public async startsTheSevenSecondsAgainOnlyForTheSiteWhoseChoiceOrDataChanges(origin: string, isLearned: boolean): Promise<void> {
    const learned: boolean[] = [];
    for (const changeAsync of [
      (t: SoundHostHarness): Promise<unknown> => t.chooseSoundAsync(origin, "Ask"),
      (t: SoundHostHarness): Promise<unknown> => t.host.clearPermissionsAsync("browser", "workspace-1", origin),
      (t: SoundHostHarness): Promise<unknown> => t.clearSiteAsync(origin)
    ])
      await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
        const { guest } = await harness.openSoundAsync("https://example.com/watch");
        guest.contents.show("https://example.com/watch");
        guest.contents.inputInPage("mouseDown");
        guest.contents.isAudible = true;
        guest.contents.emit("audio-state-changed");
        harness.pass(6_000);

        await changeAsync(harness);
        harness.pass(1_000);
        await setImmediate();

        learned.push((await harness.openSoundAsync("https://example.com/watch")).startsSound);
      });

    Assert.areEqual([isLearned, isLearned, isLearned].join(","), learned.join(","));
  }

  @TestMethod
  public async learnsASiteFromTheSoundAfterThePersonsPressAndForgetsItWithItsData(): Promise<void> {
    await SoundHostHarness.useAsync(WebViewHostTests.createDownloads(), async harness => {
      const first = await harness.openSoundAsync("https://example.com/watch");
      first.guest.contents.show("https://example.com/watch");
      first.guest.contents.inputInPage("mouseDown");
      first.guest.contents.isAudible = true;
      first.guest.contents.emit("audio-state-changed");
      harness.pass(7_000);
      await setImmediate();

      const learned = await harness.openSoundAsync("https://example.com/watch");
      await harness.clearSiteAsync("https://www.example.com");
      const cleared = await harness.openSoundAsync("https://example.com/watch");

      Assert.areEqual("true,false", [learned.startsSound, cleared.startsSound].join(","));
    });
  }

  @TestMethod
  public async opensAViewOnTheModulesOwnProfileAndAnswersItsPartitionBeforeAnyPageAttaches(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);

    const answer = await WebViewHostTests.openUnattachedAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);

    Assert.areEqual(JSON.stringify({ view: { id: "1", module: "browser", pane: WebViewHostTests.PANE, profileKey: "workspace-1" }, partition: WebViewHostTests.PARTITION, keys: [] }),
      JSON.stringify(answer));
    Assert.areEqual(0, electron.webViews.views.length);
    Assert.areEqual("false,false,false,false,true", [session.checkHandler?.(null, "media", { requestingUrl: "https://example.com/", isMainFrame: true }), session.deviceHandler?.(), session.askPermission(500, "media"), session.askPermission(500, "display-capture"), session.askDisplayMedia(500)].join(","));
    Assert.areEqual(JSON.stringify([{ module: "browser", view: "1", kind: "Opened", details: { pane: WebViewHostTests.PANE, profileKey: "workspace-1" } }]),
      JSON.stringify(WebViewHostTests.windowEvents(window)));
  }

  @TestMethod
  public async attachesTheWindowsPageInTheViewsPartitionWithTheHostsDefaults(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openUnattachedAsync(electron);
    const view = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);

    const answer = await WebViewHostTests.attachAsync(electron, "1", view.contents.id);
    const permission = session.askPermission(view.contents.id, "media");
    const displayMedia = session.askDisplayMedia(view.contents.id);
    await Condition.waitAsync(() => view.contents.isolated.some(t => t.includes("was refused")));

    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(answer));
    Assert.areEqual("1.3", view.contents.debugger.versions.join(","));
    Assert.areEqual(JSON.stringify([{ method: "Page.enable", params: {} }, { method: "Page.setInterceptFileChooserDialog", params: { enabled: true } }]),
      JSON.stringify(view.contents.debugger.sent.filter(t => t.method === "Page.enable" || t.method === "Page.setInterceptFileChooserDialog")));
    Assert.areEqual("disable_non_proxied_udp", view.contents.rtcPolicy);
    Assert.areEqual(String.empty, view.contents.calls.join(","));
    Assert.areEqual("false,true", [permission, displayMedia].join(","));
    Assert.areEqual(JSON.stringify([
      { module: "browser", view: "1", kind: "Opened", details: { pane: WebViewHostTests.PANE, profileKey: "workspace-1" } }
    ]), JSON.stringify(WebViewHostTests.windowEvents(window)));
  }

  @TestMethod
  public async refusesAnAttachForAnotherModuleOrViewAnUnknownPageAPageOfAnotherWindowOrPartitionOrOneAnotherViewHoldsWithoutClosingTheView(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openUnattachedAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const held = WebViewHostTests.view(electron, 0);
    const own = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    const otherWindow = electron.webViews.createGuest(window.webContents.id + 100, WebViewHostTests.PARTITION);
    const otherPartition = electron.webViews.createGuest(window.webContents.id, "persist:browser.workspace-2");
    const noWindow = electron.webViews.createGuest(null, WebViewHostTests.PARTITION);
    const untrusted = { ...MainProcessStartFixture.trustedEvent("linux"), senderFrame: null };

    const refused = [
      await WebViewHostTests.attachAsync(electron, "1", own.contents.id, "notes"),
      await WebViewHostTests.attachAsync(electron, "9", own.contents.id),
      await WebViewHostTests.attachAsync(electron, "1", 999),
      await WebViewHostTests.attachAsync(electron, "1", otherWindow.contents.id),
      await WebViewHostTests.attachAsync(electron, "1", otherPartition.contents.id),
      await WebViewHostTests.attachAsync(electron, "1", noWindow.contents.id),
      await WebViewHostTests.attachAsync(electron, "1", held.contents.id),
      await WebViewHostTests.attachAsync(electron, "1", String(own.contents.id)),
      await electron.ipcMain.invoke("desktop:webViewAttach", untrusted, "browser", "1", own.contents.id)
    ];
    const attached = await WebViewHostTests.attachAsync(electron, "1", own.contents.id);

    Assert.areEqual("null,null,null,null,null,null,null,null,null", refused.map(t => JSON.stringify(t)).join(","));
    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(attached));
    Assert.areEqual("1.3|1.3", `${own.contents.debugger.versions.join(",")}|${held.contents.debugger.versions.join(",")}`);
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
  }

  @TestMethod
  public async refusesAnAttachFromAWindowThatDidntOpenTheView(): Promise<void> {
    const engine = new FakeWebViewEngine();
    const host = new WebViewHost(engine, new WebViewOriginCheck(), () => Promise.resolve(new Map([["browser", WebViewHostTests.DECLARATION]])), "linux",
      () => undefined, () => undefined, () => undefined, () => false, () => undefined, () => undefined, () => null, () => undefined, () => undefined, WebViewHostTests.createDownloads(),
      new FakeWebViewFilterCaller(), () => undefined, WebViewHostTests.createSessions(), () => "main", () => Promise.resolve([]), new SiteGate(), WebViewHostTests.createProfiles(), () => undefined,
      WebViewHostTests.createToolsPlace(), new FakeDisplayHost(), null, () => null, () => undefined, () => undefined);
    await host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1");
    const inOther = engine.createGuest(2, WebViewHostTests.PARTITION);
    const inOwn = engine.createGuest(1, WebViewHostTests.PARTITION);

    const fromOther = await host.attachAsync(2, "browser", "1", inOther.contents.id);
    const fromOwn = await host.attachAsync(1, "browser", "1", inOwn.contents.id);

    Assert.isNull(fromOther);
    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(fromOwn));
    Assert.areEqual(0, inOther.contents.debugger.versions.length);
  }

  @TestMethod
  public async opensNoViewForAWindowThatClosedOrReloadedWhileTheDeclarationsWereRead(): Promise<void> {
    const engine = new FakeWebViewEngine();
    const declarations = Promise.withResolvers<ReadonlyMap<string, WebViewDeclaration>>();
    const sent: string[] = [];
    const host = new WebViewHost(engine, new WebViewOriginCheck(), () => declarations.promise, "linux", (windowId, event) => sent.push(`${windowId}:${event.kind}`),
      () => undefined, () => undefined, () => false, () => undefined, () => undefined, () => null, () => undefined, () => undefined, WebViewHostTests.createDownloads(),
      new FakeWebViewFilterCaller(), () => undefined, WebViewHostTests.createSessions(), () => "main", () => Promise.resolve([]), new SiteGate(), WebViewHostTests.createProfiles(), () => undefined,
      WebViewHostTests.createToolsPlace(), new FakeDisplayHost(), null, () => null, () => undefined, () => undefined);
    const closing = host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1");
    const other = host.openAsync(2, "browser", WebViewHostTests.PANE, "workspace-1");
    host.closeWindow(1);
    declarations.resolve(new Map([["browser", WebViewHostTests.DECLARATION]]));
    const closed = await closing;
    const opened = await other;
    const reopened = await host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1");

    Assert.isNull(closed);
    Assert.areEqual("1", JsonReader.fromValue(opened).readObject("view").readString("id"));
    Assert.areEqual("2", JsonReader.fromValue(reopened).readObject("view").readString("id"));
    Assert.areEqual("2:Opened,1:Opened", sent.join(","));
  }

  @TestMethod
  public async passesOnAFailureOtherThanAnInvalidValueWhileReadingAnOpen(): Promise<void> {
    const host = new WebViewHost(new FakeWebViewEngine(), new WebViewOriginCheck(), () => Promise.resolve(new Map([["browser", WebViewHostTests.DECLARATION]])), "linux",
      () => undefined, () => undefined, () => undefined, () => false, () => undefined, () => undefined, () => null, () => undefined, () => undefined, WebViewHostTests.createDownloads(),
      new FakeWebViewFilterCaller(), () => undefined, WebViewHostTests.createSessions(), () => "main", () => Promise.resolve([]), new SiteGate(), WebViewHostTests.createProfiles(), () => undefined,
      WebViewHostTests.createToolsPlace(), new FakeDisplayHost(), null, () => null, () => undefined, () => undefined);

    const thrown = await Assert.throwsAsync(async () => await host.openAsync(1, "browser", new Proxy({}, new UnlistableKeysFixture()), "workspace-1"), TypeError);

    Assert.areEqual(UnlistableKeysFixture.MESSAGE, thrown.message);
  }

  @TestMethod
  public async letsAWindowHoldAWebviewOnlyInThePartitionOfAViewItHasOpen(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const id = MainProcessStartFixture.firstWindow(electron).webContents.id;
    const isAllowed = (windowId: number, partition: string): boolean => electron.webViews.isAllowed(windowId, partition);

    const before = isAllowed(id, WebViewHostTests.PARTITION);
    await WebViewHostTests.openUnattachedAsync(electron);
    const opened = [isAllowed(id, WebViewHostTests.PARTITION), isAllowed(id, "persist:browser.workspace-2"), isAllowed(id + 100, WebViewHostTests.PARTITION)];
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");
    const closed = isAllowed(id, WebViewHostTests.PARTITION);

    Assert.areEqual("false|true,false,false|false", `${String(before)}|${opened.join(",")}|${String(closed)}`);
  }

  @TestMethod
  public async refusesAViewForAModuleWithoutWebViewsJsonAPaneItDoesntOwnAnInvalidKeyOrAnUntrustedSender(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const untrusted = { ...MainProcessStartFixture.trustedEvent("linux"), senderFrame: null };

    const refused = [
      await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "notes"),
      await WebViewHostTests.openAsync(electron, { name: "notes.page" }),
      await WebViewHostTests.openAsync(electron, { name: "browser.pane", instance: " " }),
      await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "Workspace"),
      await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, 7),
      await electron.ipcMain.invoke("desktop:webViewOpen", untrusted, "browser", WebViewHostTests.PANE, "workspace-1")
    ];

    Assert.areEqual("null,null,null,null,null,null", refused.map(t => String(t)).join(","));
    Assert.areEqual(0, electron.webViews.views.length);
  }

  @TestMethod
  public async closesAViewWhosePageCantTakeTheDebuggerOnAttach(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.webViews.prepare = t => {
      t.contents.debugger.isRefusingAttach = true;
    };
    await WebViewHostTests.openUnattachedAsync(electron);
    const view = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);

    const answer = await WebViewHostTests.attachAsync(electron, "1", view.contents.id);

    Assert.isNull(answer);
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "A web view lost its defaults, so it was closed.").length);
  }

  @TestMethod
  public async opensNoViewWhenTheDeclarationsCantBeRead(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    process.webViewsFailure = new Error("declarations.json is missing");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process);

    Assert.isNull(await WebViewHostTests.openAsync(electron));
    Assert.isNull(await WebViewHostTests.openAsync(electron));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The modules' web view declarations could not be read, so no web view opens: Error: declarations.json is missing").length);
  }

  @TestMethod
  public async letsAPageCopyOnlyAfterThePersonsPress(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main", url: "https://example.com/" } } }));
    contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    contents.debugger.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { value: true } }));

    const before = await session.askPermissionAsync(contents.id, "clipboard-sanitized-write");
    contents.inputInPage("mouseDown");
    const after = await session.askPermissionAsync(contents.id, "clipboard-sanitized-write");
    const read = await session.askPermissionAsync(contents.id, "clipboard-read");

    Assert.areEqual("false,true,false,false", [before, after, read, session.askPermission(999, "clipboard-sanitized-write")].join(","));
    const page = { requestingUrl: "https://example.com/", isMainFrame: true };
    Assert.areEqual("true,false,false,false", [session.checkHandler?.(contents, "clipboard-sanitized-write", page), session.checkHandler?.(contents, "clipboard-read", page),
      session.checkHandler?.({ id: 999 }, "clipboard-sanitized-write", page), session.checkHandler?.(null, "clipboard-sanitized-write", page)].join(","));
  }

  @TestMethod
  public async asksTheWindowForAPagesPermissionAndRemembersTheAnswer(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ permissions: ["Camera", "Microphone"] }) }, "linux", fake);
      await WebViewHostTests.openAsync(electron);
      const window = MainProcessStartFixture.firstWindow(electron);
      const event = MainProcessStartFixture.trustedEvent("linux");
      const { contents } = WebViewHostTests.view(electron, 0);
      contents.origin = "https://example.com";
      const session = electron.webViews.session(WebViewHostTests.PARTITION);
      const camera = { requestingUrl: "https://example.com/", isMainFrame: true, mediaTypes: ["video"] };
      const request = { requestingUrl: "https://example.com/", isMainFrame: true, mediaTypes: ["video", "audio"] };
      const answerAsync = (...values: readonly unknown[]): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewPermissionAnswer", event, ...values));

      const before = session.checkHandler?.({ id: contents.id }, "media", camera);
      const asked = session.askPermissionAsync(contents.id, "media", request);
      await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).some(t => JSON.stringify(t).includes("PermissionRequested")));
      const refused = [await answerAsync("notes", "1", "1", "Allow"), await answerAsync("browser", "1", "1", "Always"), await answerAsync("browser", "1", "9", "Allow")];
      const isTaken = await answerAsync("browser", "1", "1", "Allow");
      await Condition.waitAsync(() => existsSync(join(fake.app.getPath("sessionData"), "Partitions", "browser.workspace-1", "noldova-web-view-permissions.json")));

      Assert.isTrue(await asked);
      Assert.areEqual("false,false,false,false,true,true,false,false", [before, ...refused, isTaken, session.checkHandler?.({ id: contents.id }, "media", camera),
        session.checkHandler?.(null, "media", camera), session.checkHandler?.({ id: contents.id }, "media", { requestingUrl: camera.requestingUrl, isMainFrame: true })].join(","));
      Assert.areEqual("Camera,Microphone", electron.webViews.systemAsks.join(","));
      Assert.isFalse(await session.askPermissionAsync(contents.id, "clipboard-read"));
    });
  }

  @TestMethod
  public async asksEachTimeWhetherASiteMayOpenAnApp(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ appLinks: true }), notes: new WebViewDeclaration() }, "linux", fake);
      await WebViewHostTests.openAsync(electron);
      await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
      const window = MainProcessStartFixture.firstWindow(electron);
      const event = MainProcessStartFixture.trustedEvent("linux");
      const callAsync = async (channel: string, ...values: readonly unknown[]): Promise<string> => JSON.stringify(await electron.ipcMain.invoke(`desktop:${channel}`, event, ...values));
      const { contents } = WebViewHostTests.view(electron, 0);
      const session = electron.webViews.session(WebViewHostTests.PARTITION);
      const main = new FakeWebViewFrame(1, "https://example.com");
      const pressAsync = async (): Promise<boolean> => {
        contents.inputInPage("mouseDown");
        contents.navigateFrame("https://example.com/go", true, main);
        return session.askPermissionAsync(contents.id, "openExternal", { requestingUrl: "https://example.com/", isMainFrame: true, externalURL: "meetings:join" });
      };
      electron.webViews.appName = "example-meetings.desktop";
      contents.origin = "https://example.com";
      contents.debugger.replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" } } }));
      contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
      contents.debugger.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { value: 0 } }));

      const isGranted = await pressAsync();
      await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).some(t => JSON.stringify(t).includes("AppLinkRequested")));
      const refused = [await callAsync("webViewAppLinkAnswer", "notes", "1", "1", true), await callAsync("webViewAppLinkAnswer", "browser", "1", "1", "true"),
        await callAsync("webViewAppLinkAnswer", "browser", "1", "9", true)];
      const isTaken = await callAsync("webViewAppLinkAnswer", "browser", "1", "1", true);
      const isGrantedAgain = await pressAsync();
      await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).filter(t => JSON.stringify(t).includes("AppLinkRequested")).length === 2);

      Assert.areEqual("false,false,false,true,false,false", [...refused, isTaken, isGranted, isGrantedAgain].join(","));
      Assert.areEqual("meetings:join", electron.webViews.openedApps.join("|"));
    });
  }

  @TestMethod
  public async takesANameAndPasswordOrACancelOnlyForTheQuestionThatIsOpen(): Promise<void> {
    const environment = new FakeMainProcessEnvironment("linux");
    environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ signIns: true })], ["notes", new WebViewDeclaration()]]);
    environment.agents = false;
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new FakeRuntimeConnection()), new FakeElectron(), new FakeDeviceIdentity(), environment);
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    const answers: string[] = [];
    const ask = (): boolean => contents.prevent("login", { url: "http://router.example/", isMainFrame: true, isRequestForNavigation: true }, { isProxy: false, realm: "Router" },
      (name?: string, password?: string) => answers.push(`${name ?? "nobody"} ${password ?? "nothing"}`));
    const answerAsync = (...values: readonly unknown[]): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewSignInAnswer", MainProcessStartFixture.trustedEvent("linux"), ...values));

    await electron.webViews.session(WebViewHostTests.PARTITION).requestAsync({ id: 1, url: "http://router.example/", webContentsId: contents.id, resourceType: "mainFrame", method: "GET" });
    ask();
    const refused = [await answerAsync("notes", "1", "1", "ada", "right"), await answerAsync("browser", "1", "9", "ada", "right"), await answerAsync("browser", "1", "1", 5, "right"),
      await answerAsync("browser", "1", "1", "ada", 5)];
    const isTaken = await answerAsync("browser", "1", "1", "ada", "right");
    ask();
    const isTakenWithoutPassword = await answerAsync("browser", "1", "2", "ada", null);
    ask();
    const isCancelled = await answerAsync("browser", "1", "3", null, null);

    Assert.areEqual("false,false,false,false,true,true,true", [...refused, isTaken, isTakenWithoutPassword, isCancelled].join(","));
    Assert.areEqual("ada right,ada ,nobody nothing", answers.join(","));
    Assert.areEqual("1,2,3", WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === "SignInRequested").map(t => Reflect.get(Object(t["details"]), "id")).join(","));
  }

  @TestMethod
  public async endsEverySignInQuestionOfAProfileThatIsCleared(): Promise<void> {
    const environment = new FakeMainProcessEnvironment("linux");
    environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ signIns: true })]]);
    environment.agents = false;
    const [connection, electron] = [new FakeRuntimeConnection(), new FakeElectron()];
    const launcher = new FakeRuntimeLauncher(connection);
    await MainProcessStartFixture.startReadyAsync("linux", launcher, electron, new FakeDeviceIdentity(), environment);
    const answers: string[] = [];
    for (const [index, profile] of ["workspace-1", "workspace-1", "workspace-2"].entries()) {
      await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, profile);
      const { contents } = WebViewHostTests.view(electron, index);
      await electron.webViews.session(`persist:browser.${profile}`).requestAsync({ id: index + 1, url: "http://router.example/", webContentsId: contents.id, resourceType: "mainFrame", method: "GET" });
      contents.prevent("login", { url: "http://router.example/", isMainFrame: true, isRequestForNavigation: true }, { isProxy: false, realm: "Router" },
        (name?: string) => answers.push(`${String(index + 1)} ${name ?? "nobody"}`));
    }
    const answerAsync = (view: string): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewSignInAnswer", MainProcessStartFixture.trustedEvent("linux"), "browser", view, "1", "ada", "right"));

    await this.commandAsync(launcher, connection, WebViewAction.ClearProfile, null, { profileKey: "workspace-1", kinds: ["SiteData"] });

    Assert.areEqual("1 nobody,2 nobody", answers.join(","));
    Assert.areEqual("false,false,true", [await answerAsync("1"), await answerAsync("2"), await answerAsync("3")].join(","));
    Assert.areEqual("1 nobody,2 nobody,3 ada", answers.join(","));
  }

  @TestMethod
  public async endsTheClearedProfilesSignInQuestionsBeforeItWaitsForTheModulesRules(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ signIns: true, savedPageProfile: "workspace-1" });
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, "browser", undefined, true);
    harness.host.deliverLink(1, { address: pathToFileURL(join(tmpdir(), "Trip.html")).href, isStartup: false });
    const answers: string[] = [];
    for (const [index, profile] of ["workspace-1", "workspace-2"].entries()) {
      const partition = `persist:browser.${profile}`;
      const { contents } = await harness.openAsync(null, undefined, partition, false, null, false, false, undefined, false, profile);
      const session = harness.engine.readSession(partition);
      session.addresses.set("example.com", ["93.184.216.34"]);
      Assert.isTrue(await session.requestAsync({ id: index + 1, url: "https://example.com/", webContentsId: contents.id, resourceType: "mainFrame", method: "GET" }));
      contents.prevent("login", { url: "https://example.com/", isMainFrame: true, isRequestForNavigation: true }, { isProxy: false, realm: "Router" },
        (name?: string) => answers.push(`${String(index + 1)} ${name ?? "nobody"}`));
    }
    const reading = Promise.withResolvers<void>();
    harness.declarationsRead = reading.promise;

    const clear = harness.clearAsync();
    await setImmediate();
    const late = harness.host.answerSignIn(1, "browser", "1", "1", "ada", "right");
    const other = harness.host.answerSignIn(1, "browser", "2", "1", "ada", "right");
    const during = answers.join(",");
    reading.resolve();
    await clear;

    Assert.areEqual("false,true", [late, other].join(","));
    Assert.areEqual("1 nobody,2 ada", during);
    Assert.areEqual("1 nobody,2 ada", answers.join(","));
    Assert.areEqual(1, harness.shown.filter(t => t.includes("SignInSettled")).length);
  }

  @TestMethod
  public async mutesAViewAndLetsItBeHeardAgainAtTheWindowsCall(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    contents.show("https://example.com/");
    contents.inputInPage("mouseDown");
    const muteAsync = (view: string, isMuted: boolean): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewMute", MainProcessStartFixture.trustedEvent("linux"), "browser", view, isMuted));

    const states = [contents.isMuted, await muteAsync("9", true), await muteAsync("1", true), contents.isMuted, await muteAsync("1", false), contents.isMuted];

    Assert.areEqual("false,false,true,true,true,false", states.join(","));
  }

  @TestMethod
  public async opensNoAppWithAnEngineThatKnowsNone(): Promise<void> {
    const fake = new FakeElectron(true, false, new FakeWebViewEngine(false));
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ appLinks: true }) }, "linux", fake);
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    contents.origin = "https://example.com";

    contents.inputInPage("mouseDown");
    contents.navigateFrame("mailto:ada@example.com", true, new FakeWebViewFrame(1, "https://example.com"));
    await setImmediate();

    Assert.isTrue(WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).some(t => t["kind"] === "NavigationRefused"));
  }

  @TestMethod
  public async setsListsAndClearsWhatThePersonChoseForASiteOnlyForAModuleThatDeclaresIt(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ permissions: ["Camera"] }), notes: new WebViewDeclaration() }, "linux", fake);
      const event = MainProcessStartFixture.trustedEvent("linux");
      const callAsync = async (channel: string, ...values: readonly unknown[]): Promise<string> => JSON.stringify(await electron.ipcMain.invoke(`desktop:${channel}`, event, ...values));
      const choice = { origin: "https://example.com", permission: "Camera", setting: "Block" };

      const refused = [
        await callAsync("webViewPermissionSet", "notes", "workspace-1", choice), await callAsync("webViewPermissionSet", "other", "workspace-1", choice),
        await callAsync("webViewPermissionSet", "browser", "../workspace-1", choice), await callAsync("webViewPermissionSet", "browser", 1, choice),
        await callAsync("webViewPermissionSet", 1, "workspace-1", choice), await callAsync("webViewPermissionSet", "browser", "workspace-1", { ...choice, origin: "ftp://example.com" }),
        await callAsync("webViewPermissionSet", "browser", "workspace-1", { ...choice, setting: "Maybe" }), await callAsync("webViewPermissionsClear", "notes", "workspace-1", null),
        await callAsync("webViewPermissionsClear", "browser", "workspace-1", 1)
      ];
      const unknown = await callAsync("webViewPermissions", "notes", "workspace-1");
      const isSet = await callAsync("webViewPermissionSet", "browser", "workspace-1", choice);
      const listed = await callAsync("webViewPermissions", "browser", "workspace-1");
      const elsewhere = await callAsync("webViewPermissions", "browser", "workspace-2");
      await callAsync("webViewPermissionsClear", "browser", "workspace-1", "https://example.net");
      const kept = await callAsync("webViewPermissions", "browser", "workspace-1");
      const isCleared = await callAsync("webViewPermissionsClear", "browser", "workspace-1", null);

      Assert.areEqual("false", [...new Set(refused)].join(","));
      Assert.areEqual(`null|true|[${JSON.stringify(choice)}]|[]|[${JSON.stringify(choice)}]|true|[]`,
        [unknown, isSet, listed, elsewhere, kept, isCleared, await callAsync("webViewPermissions", "browser", "workspace-1")].join("|"));
    });
  }

  @TestMethod
  public async loadsOnlyThePagesThatHoldTheCameraThePersonTakesBack(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ permissions: ["Camera"] }) }, "linux", fake);
      const event = MainProcessStartFixture.trustedEvent("linux");
      const request = { requestingUrl: "https://example.com/", isMainFrame: true, mediaTypes: ["video"] };
      const camera = { origin: "https://example.com", permission: "Camera" };
      const setAsync = (profile: string, setting: string): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewPermissionSet", event, "browser", profile, { ...camera, setting }));
      for (const profile of ["workspace-1", "workspace-1", "workspace-1", "workspace-2"])
        await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, profile);
      await setAsync("workspace-1", "Allow");
      await setAsync("workspace-2", "Allow");
      const all = [0, 1, 2, 3].map(t => WebViewHostTests.view(electron, t).contents);
      for (const [index, contents] of all.entries()) {
        contents.show("https://example.com/");
        if (index !== 2)
          Assert.isTrue(await electron.webViews.session(index === 3 ? "persist:browser.workspace-2" : WebViewHostTests.PARTITION).askPermissionAsync(contents.id, "media", request));
      }

      const taken = setAsync("workspace-1", "Block");
      const countAsked = (): string => all.map(t => t.calls.filter(u => u === "reload").length).join(",");
      await Condition.waitAsync(() => countAsked() === "1,1,0,0");
      for (const contents of all.slice(0, 2))
        contents.show("https://example.com/");

      Assert.areEqual(true, await taken);
      Assert.areEqual("1,1,0,0", countAsked());
      Assert.areEqual(2, WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === "DevicesEnded").length);
    });
  }

  @TestMethod
  public async loadsTheOtherTabsOfAnEndedProcessAgainWhenThePersonTakesTheCameraBack(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ permissions: ["Camera"] }) }, "linux", fake);
      const event = MainProcessStartFixture.trustedEvent("linux");
      const camera = { origin: "https://example.com", permission: "Camera" };
      const setAsync = (setting: string): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewPermissionSet", event, "browser", "workspace-1", { ...camera, setting }));
      for (let index = 0; index < 3; index++)
        await WebViewHostTests.openAsync(electron);
      await setAsync("Allow");
      const all = [0, 1, 2].map(t => WebViewHostTests.view(electron, t).contents);
      for (const contents of all)
        contents.show("https://example.com/");
      const [holder, sharing] = all;
      Assert.isDefined(holder);
      Assert.isDefined(sharing);
      holder.processPeers = [sharing.id];
      sharing.processPeers = [holder.id];
      holder.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));
      Assert.isTrue(await electron.webViews.session(WebViewHostTests.PARTITION).askPermissionAsync(holder.id, "media", { requestingUrl: "https://example.com/", isMainFrame: true, mediaTypes: ["video"] }));

      const taken = setAsync("Block");
      await Condition.waitAsync(() => holder.calls.includes("end process"));
      for (const contents of [holder, sharing])
        contents.emit("render-process-gone", {}, { reason: "killed" });
      await taken;
      await Condition.waitAsync(() => sharing.calls.includes("reload"));

      Assert.areEqual("1,1,0", all.map(t => t.calls.filter(u => u === "reload").length).join(","));
      Assert.isFalse(WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).some(t => t["kind"] === "Crashed"));
    });
  }

  @TestMethod
  public async answersOnceTheCameraEndedInEveryViewAndReportsAnotherProcessThatCrashesMeanwhile(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ permissions: ["Camera"] }) }, "linux", fake);
      const event = MainProcessStartFixture.trustedEvent("linux");
      const camera = { origin: "https://example.com", permission: "Camera" };
      const setAsync = (setting: string): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewPermissionSet", event, "browser", "workspace-1", { ...camera, setting }));
      for (let index = 0; index < 4; index++)
        await WebViewHostTests.openAsync(electron);
      await setAsync("Allow");
      const all = [0, 1, 2, 3].map(t => WebViewHostTests.view(electron, t).contents);
      const [first, second, crashing, neighbor] = all;
      Assert.isDefined(first);
      Assert.isDefined(second);
      Assert.isDefined(crashing);
      Assert.isDefined(neighbor);
      crashing.processPeers = [neighbor.id];
      neighbor.processPeers = [crashing.id];
      for (const contents of all)
        contents.show("https://example.com/");
      for (const contents of [first, second]) {
        contents.debugger.replies.set("Fetch.enable", () => Promise.reject(new Error("The target is gone.")));
        Assert.isTrue(await electron.webViews.session(WebViewHostTests.PARTITION).askPermissionAsync(contents.id, "media", { requestingUrl: "https://example.com/", isMainFrame: true, mediaTypes: ["video"] }));
      }
      const count = (kind: string): number => WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === kind).length;
      let isAnswered = false;

      const taken = setAsync("Block").then(() => {
        isAnswered = true;
      });
      await Condition.waitAsync(() => [first, second].every(t => t.calls.includes("end process")));
      crashing.emit("render-process-gone", {}, { reason: "crashed" });
      const crashes = count("Crashed");
      first.emit("render-process-gone", {}, { reason: "killed" });
      await Condition.waitAsync(() => count("DevicesEnded") === 1);
      const isAnsweredEarly = isAnswered;
      second.emit("render-process-gone", {}, { reason: "killed" });
      await taken;

      Assert.isFalse(isAnsweredEarly);
      Assert.areEqual("1 2", `${crashes} ${count("DevicesEnded")}`);
      Assert.areEqual("1,1,0,0", all.map(t => t.calls.filter(u => u === "reload").length).join(","));
    });
  }

  @TestMethod
  public async refusesAPageWhenTheSystemCannotBeAskedAndAllowsItWhereTheEngineAsksNobody(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ permissions: ["Camera"] }) }, "linux", fake);
      const event = MainProcessStartFixture.trustedEvent("linux");
      await WebViewHostTests.openAsync(electron);
      const { contents } = WebViewHostTests.view(electron, 0);
      contents.origin = "https://example.com";
      const session = electron.webViews.session(WebViewHostTests.PARTITION);
      const request = { requestingUrl: "https://example.com/", isMainFrame: true, mediaTypes: ["video"] };
      await electron.ipcMain.invoke("desktop:webViewPermissionSet", event, "browser", "workspace-1", { origin: "https://example.com", permission: "Camera", setting: "Allow" });

      electron.webViews.answerSystem = () => Promise.reject(new Error("no answer"));
      const failed = await session.askPermissionAsync(contents.id, "media", request);
      Reflect.set(electron.webViews, "askSystemAsync", undefined);
      const unasked = await session.askPermissionAsync(contents.id, "media", request);

      Assert.areEqual("false,true", [failed, unasked].join(","));
      Assert.areEqual("systemPermission", WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === "RequestRefused")
        .map(t => WebViewHostTests.details(t)["request"]).join(","));
    });
  }

  @TestMethod
  @TestData(true, false, false)
  @TestData(false, false, false)
  @TestData(true, true, false)
  @TestData(true, true, true)
  public async servesOnlyTheOfferedFileToItsTabUntilCleared(exists: boolean, restart: boolean, stopped: boolean): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const file = join(folder, "Trip.html");
      if (exists)
        await writeFile(file, "trip");
      const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "workspace-1" });
      await using harness = new SessionHostHarness(restart ? folder : null, WebViewHostTests.createDownloads(), declaration, "browser");
      const web = { address: "https://example.com/", isStartup: false };
      Assert.areEqual(web, harness.host.deliverLink(1, web));
      const [first, link] = harness.host.deliverLinks(1, [web, { address: pathToFileURL(file).href, isStartup: false }]);
      Assert.areEqual(web, first);
      if (Object.isUndefined(link))
        throw new Error("Expected a saved page.");
      const pane = { name: "browser.pane", instance: link.instance ?? null };
      const guest = await harness.openAsync(restart ? "tab-1" : null, undefined, undefined, false, null, false, false, pane);
      if (!exists)
        guest.contents.loadFailure = new Error("File missing");
      await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "1", []));
      await harness.host.navigateAsync(1, "browser", "1", link.address, true, true, false, true);
      const url = guest.contents.calls.find(t => t.startsWith(`load ${Resources.savedPageScheme}:`))?.slice(5);
      if (Object.isUndefined(url))
        throw new Error("Expected a file navigation.");
      guest.contents.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
      const session = harness.engine.readSession(WebViewHostTests.PARTITION);
      const request = { id: 17, url, webContentsId: guest.contents.id, resourceType: "mainFrame", method: "GET" };
      Assert.isFalse(await session.requestAsync({ ...request, webContentsId: -1 }));
      Assert.isTrue(await session.requestAsync(request));
      const answer = await session.answerHeadersAsync(request);
      const headers = answer?.requestHeaders;
      if (Object.isUndefined(headers))
        throw new Error("Expected a request ticket.");
      const readAsync = (): Promise<globalThis.Response> => session.servePageAsync(new Request(url, { headers }));
      const response = await readAsync();
      Assert.areEqual(exists ? 200 : 404, response.status);
      Assert.areEqual(exists ? "trip" : Resources.missingPageBody, await response.text());
      Assert.isTrue(await session.receiveAsync(request));
      guest.contents.show(url);
      guest.contents.emit("did-stop-loading");
      Assert.areEqual(!exists, harness.shown.some(t => t.includes("LoadFailed")));
      session.endRequest(guest.contents.id, request.id);
      const relay = await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.Send, "1",
        { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 1000 }));
      Assert.areEqual("NotAllowed", relay.failure?.kind);
      Assert.isFalse(session.askPermission(guest.contents.id, "fullscreen"));
      Assert.areEqual(404, (await readAsync()).status);
      Assert.areEqual(404, (await session.servePageAsync(new Request(`${Resources.savedPageScheme}://other/Trip.html`))).status);
      Assert.isFalse(JSON.stringify(harness.shown).includes(folder));
      if (exists && !stopped) {
        guest.contents.showInPage(url + "#map");
        await harness.host.actAsync(1, "browser", "1", WebViewAction.Back);
        Assert.isTrue(guest.contents.calls.includes("back"));
        const part = { ...request, id: 18, url: new URL("Trip_files/map.png", url).href, resourceType: "image",
          frame: Object.assign(new FakeWebViewFrame(1), { url: url + "#map" }) };
        Assert.isTrue(await session.requestAsync(part));
        session.endRequest(guest.contents.id, part.id);
        if (!restart) {
          await session.requestAsync({ ...request, url: web.address, id: 20 });
          Assert.isFalse(await session.requestAsync({ ...part, id: 19 }));
          guest.contents.emit("render-process-gone", {}, { reason: "crashed" });
        }
      }
      if (restart) {
        if (stopped) {
          await harness.host.actAsync(1, "browser", "1", WebViewAction.Reload);
          await harness.host.actAsync(1, "browser", "1", WebViewAction.Stop);
        }
        harness.host.closeWindow(1);
        await harness.settleAsync();
        Assert.areEqual(1, await harness.filesAsync());
        await using next = new SessionHostHarness(folder, WebViewHostTests.createDownloads(), declaration, "browser");
        const restored = await next.openAsync("tab-1", undefined, undefined, false, null, false, false, pane);
        const control = await next.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetControlled, "1", true));
        Assert.isFalse(Object.isNull(control.failure));
        await next.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "1", []));
        await next.host.navigateAsync(1, "browser", "1", link.address, true, true, false, true);
        Assert.isTrue(restored.contents.url.startsWith(`${Resources.savedPageScheme}:`));
        Assert.isFalse(restored.contents.url === url);
        Assert.areEqual(stopped ? "" : "#map", new URL(restored.contents.url).hash);
        if (!stopped) {
          const hosts = restored.contents.history.map(t => new URL(t).host);
          Assert.areEqual(2, hosts.length);
          Assert.areEqual(2, new Set(hosts).size);
        }
        next.host.close(1, "browser", "1");
        await next.settleAsync();
        Assert.areEqual(0, await next.filesAsync());
        return;
      }
      await harness.removeAsync({ profileKey: "workspace-1", entries: { addresses: [link.address] } });
      Assert.isFalse(await session.receiveAsync({ ...request, id: 18 }));
      Assert.isFalse(await session.sendHeadersAsync(request));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  @TestData(false, false, "")
  @TestData(true, false, "")
  @TestData(false, true, "")
  @TestData(true, true, "")
  @TestData(true, true, "Changed")
  @TestData(true, true, "ChangedForward")
  @TestData(true, true, "ChangedBackTwice")
  @TestData(true, true, "ChangedForwardTwice")
  @TestData(true, true, "Back")
  @TestData(true, true, "Forward")
  @TestData(true, true, "Stop")
  @TestData(true, true, "Navigate")
  @TestData(true, true, "Link")
  @TestData(true, true, "Close")
  @TestData(true, true, "Revoke")
  public async keepsWebHistoryButNeverFileAccessWhenCopyingOrReopening(closed: boolean, behind: boolean, during: string): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "workspace-1" });
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, "browser");
    const address = pathToFileURL(join(tmpdir(), "Trip.html")).href;
    const link = harness.host.deliverLink(1, { address, isStartup: true });
    const source = await harness.openAsync(null, undefined, undefined, true, null, false, true, { name: "browser.pane", instance: link.instance ?? null });
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "1", []));
    await harness.host.navigateAsync(1, "browser", "1", link.address, true, true, false, true);
    const original = source.contents.calls.find(t => t.startsWith(`load ${Resources.savedPageScheme}:`))?.slice(5);
    if (Object.isUndefined(original))
      throw new Error("Expected a file navigation.");
    source.contents.show(original);
    const site = "https://example.com/";
    if (behind) {
      await harness.host.navigateAsync(1, "browser", "1", site, false, true, false, true);
      source.contents.show(site);
    }
    if (closed)
      harness.host.close(1, "browser", "1");
    const copy = await harness.openAsync(null, undefined, undefined, false, "1");
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "2", []));
    await harness.host.navigateAsync(1, "browser", "2", behind ? site : link.address, true, true, false, true);
    const url = copy.contents.readHistoryEntry(behind ? -1 : 0);
    if (Object.isNull(url))
      throw new Error("Expected a file entry.");
    Assert.isTrue(url.startsWith(`${Resources.savedPageScheme}:`));
    Assert.isFalse(original === url);
    Assert.areEqual(behind ? site : url, copy.contents.url);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    if (behind) {
      copy.contents.loading = true;
      const response = { id: 22, url: site, resourceType: "mainFrame", webContentsId: copy.contents.id, method: "GET", statusCode: 200 };
      Assert.isTrue(await session.requestAsync(response));
      Assert.isTrue(await session.receiveAsync(response));
      const forward = during.includes("Forward");
      if (forward) {
        copy.contents.history = [site, url];
        copy.contents.index = 0;
      }
      const back = copy.contents.goBack.bind(copy.contents);
      const ahead = copy.contents.goForward.bind(copy.contents);
      copy.contents.goBack = () => {
        back();
        copy.contents.index -= 1;
      };
      copy.contents.goForward = () => {
        ahead();
        copy.contents.index += 1;
      };
      const action = forward ? WebViewAction.Forward : WebViewAction.Back;
      const move = (): Promise<JsonObject | null> => harness.host.actAsync(1, "browser", "2", action);
      const pending = move();
      await setImmediate();
      const calls = (): number => copy.contents.calls.filter(t => t === "back" || t === "forward").length;
      Assert.areEqual(0, calls());
      const next = "https://example.com/next";
      const twice = during === "Back" || during === "Forward" || during.endsWith("Twice");
      const second = twice ? move() : null;
      if (twice)
        await setImmediate();
      if (during === "Stop")
        await harness.host.actAsync(1, "browser", "2", WebViewAction.Stop);
      if (during === "Navigate")
        await harness.host.navigateAsync(1, "browser", "2", next, false, true, false, true);
      if (during === "Link") {
        copy.contents.inputInPage("mouseDown");
        copy.contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteLink", payload: next });
        Assert.isFalse(copy.contents.navigateFrame(next, true, new FakeWebViewFrame(1, "https://example.com")));
      }
      if (during === "Close") {
        harness.host.close(1, "browser", "2");
        Assert.isTrue(Object.isNull(await pending));
        Assert.areEqual(0, calls());
        return;
      }
      if (during === "Revoke")
        await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, "2", ["https://example.com"]));
      if (during === "ChangedForward" || during === "ChangedForwardTwice")
        copy.contents.history = [site, next, url];
      if (during === "Changed" || during === "ChangedBackTwice")
        copy.contents.show(next);
      else
        copy.contents.showEntry(0);
      Assert.areEqual(during === "Revoke" ? "Refused" : "Started", JsonReader.fromValue(await pending).readString("kind"));
      if (!Object.isNull(second))
        Assert.areEqual("Started", JsonReader.fromValue(await second).readString("kind"));
      const moves = twice || during === "Changed" || during === "ChangedForward" || during === String.empty;
      Assert.areEqual(moves ? 1 : 0, calls());
      if (during !== String.empty)
        return;
    }
    copy.contents.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
    const request = { id: 1, url, resourceType: "mainFrame", webContentsId: copy.contents.id, method: "GET" };
    const next = (await session.answerRequestAsync(request)).redirectURL ?? url;
    if (behind)
      Assert.isTrue(await session.requestAsync({ ...request, url: next }));
    const headers = (await session.answerHeadersAsync({ ...request, url: next }))?.requestHeaders;
    if (Object.isUndefined(headers))
      throw new Error("Expected a ticket for the notice.");
    const response = await session.servePageAsync(new Request(next, { headers }));
    Assert.areEqual(404, response.status);
    copy.contents.show(next);
    copy.contents.loading = false;
    copy.contents.emit("did-stop-loading");
    Assert.isTrue(harness.shown.some(t => t.startsWith("2 LoadFailed") && t.includes(Resources.closedPageFailure)));
  }

  @TestMethod
  @TestData("a page answers", "Started", 1)
  @TestData("a page answers and the file may no longer open", "Refused", 0)
  @TestData("a site takes the file's place", "Started", 1)
  @TestData("the file takes a site's place", "Started", 1)
  @TestData("Stop", "Started", 0)
  @TestData("Stop of a reload", "Started", 0)
  @TestData("Stop in a copy", "Started", 0)
  @TestData("the tab closes", null, 0)
  public async checksAgainWhereAMoveGoesWhenItsEntryChangesAsThePageIsLeft(meanwhile: string, kind: string | null, moves: number): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "workspace-1", methods: [{ name: "Page.captureScreenshot" }] });
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, "browser");
    const address = pathToFileURL(join(tmpdir(), "Trip.html")).href;
    const link = harness.host.deliverLink(1, { address, isStartup: true });
    const source = await harness.openAsync(null, undefined, undefined, true, null, false, true, { name: "browser.pane", instance: link.instance ?? null });
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "1", []));
    await harness.host.navigateAsync(1, "browser", "1", link.address, true, true, false, true);
    const original = source.contents.calls.find(t => t.startsWith(`load ${Resources.savedPageScheme}:`))?.slice(5);
    if (Object.isUndefined(original))
      throw new Error("Expected a file navigation.");
    source.contents.show(original);
    const [site, next] = ["https://example.com/", "https://example.com/next"];
    const action = meanwhile.endsWith("reload") ? WebViewAction.Reload : WebViewAction.Back;
    if (action === WebViewAction.Back) {
      await harness.host.navigateAsync(1, "browser", "1", site, false, true, false, true);
      source.contents.show(site);
    }
    const isCopy = meanwhile.endsWith("copy");
    const view = isCopy ? "2" : "1";
    const { contents } = isCopy ? await harness.openAsync(null, undefined, undefined, false, "1") : source;
    if (isCopy) {
      await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, view, []));
      await harness.host.navigateAsync(1, "browser", view, site, true, true, false, true);
    }
    const isFileLater = meanwhile.startsWith("the file");
    if (isFileLater)
      contents.history[0] = next;
    const left = Promise.withResolvers<void>();
    let asked = 0;
    contents.sharesProcess = () => true;
    contents.executeJavaScriptInMainFrame = async () => {
      asked += 1;
      await left.promise;
    };
    const listMoves = (): readonly string[] => contents.calls.filter(t => t === "back" || t === "reload");

    const moving = harness.host.actAsync(1, "browser", view, action);
    await Condition.waitAsync(() => asked === 1);
    if (meanwhile.startsWith("a page")) {
      contents.loading = true;
      const session = harness.engine.readSession(WebViewHostTests.PARTITION);
      const response = { id: 22, url: site, resourceType: "mainFrame", webContentsId: contents.id, method: "GET", statusCode: 200 };
      Assert.isTrue(await session.requestAsync(response));
      Assert.isTrue(await session.receiveAsync(response));
    }
    if (meanwhile.includes("place"))
      contents.history[0] = isFileLater ? original : next;
    if (meanwhile.startsWith("Stop"))
      await harness.host.actAsync(1, "browser", view, WebViewAction.Stop);
    if (meanwhile === "the tab closes")
      harness.host.close(1, "browser", view);
    if (meanwhile.endsWith("no longer open"))
      await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, view, ["https://example.com"]));
    left.resolve();
    if (meanwhile.startsWith("a page")) {
      await setImmediate();
      Assert.areEqual(0, listMoves().length);
      contents.showEntry(0);
    }

    const answer = await moving;
    Assert.areEqual(kind, Object.isNull(answer) ? null : JsonReader.fromValue(answer).readString("kind"));
    Assert.areEqual(moves, listMoves().length);
    if (!isCopy)
      return;
    const listHolds = (): readonly string[] => contents.debugger.methods().filter(t => t === "Emulation.setFocusEmulationEnabled");
    Assert.areEqual(0, listHolds().length);
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.Send, view, { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 1000 }));
    Assert.areEqual(1, listHolds().length);
  }

  @TestMethod
  public async showsTheFileNameWhileLoadingUntilThePageSuppliesItsTitle(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "workspace-1" });
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, "browser");
    const address = pathToFileURL(join(tmpdir(), "My page.html")).href;
    const link = harness.host.deliverLink(1, { address, isStartup: true });
    const guest = await harness.openAsync(null, undefined, undefined, false, null, false, false, { name: "browser.pane", instance: link.instance ?? null }, true);
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "1", []));
    await harness.host.navigateAsync(1, "browser", "1", link.address, true, true, false, true);
    const url = guest.contents.calls.find(t => t.startsWith(`load ${Resources.savedPageScheme}:`))?.slice(5);
    if (Object.isUndefined(url))
      throw new Error("Expected a file navigation.");
    const start = { url, isMainFrame: true, isSameDocument: false };
    guest.contents.emit("did-start-navigation", start);
    guest.contents.loading = true;
    guest.contents.show(url, url);
    Assert.isTrue(harness.shown.some(t => t.startsWith("1 State") && t.includes('"title":"My page.html"') && t.includes('"isLoading":true')));
    Assert.isTrue(await harness.host.openDeveloperToolsAsync(1, "browser", "1"));
    Assert.areEqual("Developer tools - My page.html", harness.engine.toolsOptions[0]?.title);
    Assert.areEqual("Developer tools - My page.html", harness.engine.toolsWindows[0]?.title);
    guest.contents.title = "Trip";
    guest.contents.emit("page-title-updated");
    Assert.isTrue(harness.shown.some(t => t.startsWith("1 State") && t.includes('"title":"Trip"')));
  }

  @TestMethod
  @TestData(WebViewAction.Reload, false)
  @TestData(WebViewAction.Reload, true)
  @TestData(WebViewAction.Back, false)
  public async opensAFileUnderAFreshAddressForEachHistoryMove(action: WebViewAction, stopped: boolean): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "workspace-1" });
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, "browser");
    const address = pathToFileURL(join(tmpdir(), "Trip.html")).href;
    const link = harness.host.deliverLink(1, { address, isStartup: true });
    const guest = await harness.openAsync(null, undefined, undefined, false, null, false, false, { name: "browser.pane", instance: link.instance ?? null });
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "1", []));
    await harness.host.navigateAsync(1, "browser", "1", link.address, true, true, false, true);
    const url = guest.contents.calls.find(t => t.startsWith(`load ${Resources.savedPageScheme}:`))?.slice(5);
    if (Object.isUndefined(url))
      throw new Error("Expected a file navigation.");
    const start = { url, isMainFrame: true, isSameDocument: false };
    guest.contents.emit("did-start-navigation", start);
    harness.host.zoom(1, "browser", "1", { usual: 1, hosts: {} });
    guest.contents.show(url);
    harness.host.zoom(1, "browser", "1", 1.5);
    if (stopped) {
      await harness.host.actAsync(1, "browser", "1", WebViewAction.Reload);
      await harness.host.actAsync(1, "browser", "1", WebViewAction.Stop);
    }
    if (action === WebViewAction.Back)
      guest.contents.show("https://example.com/");
    await harness.host.actAsync(1, "browser", "1", action);
    guest.contents.emit("did-start-navigation", start);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const request = { id: 18, url, webContentsId: guest.contents.id, resourceType: "mainFrame", method: "GET" };
    const redirect = await session.answerRequestAsync(request);
    const next = redirect.redirectURL;
    if (Object.isUndefined(next))
      throw new Error("Expected a fresh address for the saved page.");
    Assert.isFalse(next === url);
    Assert.isTrue(await session.requestAsync({ ...request, url: next, id: 19 }));
    Assert.isFalse(await session.requestAsync(request));
    Assert.isFalse(await session.sendHeadersAsync({ ...request, url: next, id: 19 }));
    guest.contents.show(next);
    if (action === WebViewAction.Reload)
      Assert.areEqual(1.5, harness.host.zoom(1, "browser", "1", null));
  }

  @TestMethod
  public async givesEachFileTimeAsTwentyTabsOpenButLetsAnUnrelatedOfferExpire(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "workspace-1" });
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, "browser");
    const files = Array.from({ length: 20 }, (_, index) => ({ address: pathToFileURL(join(tmpdir(), `Trip${index}.html`)).href, isStartup: index === 0 }));
    const links = harness.host.deliverLinks(1, files);
    const other = harness.host.deliverLink(1, { address: pathToFileURL(join(tmpdir(), "Other.html")).href, isStartup: false });
    Assert.areEqual(20, new Set(links.map(t => t.instance)).size);
    for (const [index, link] of [...links, other].entries()) {
      harness.engine.clock.advance(2_000);
      await harness.openAsync(null, undefined, undefined, false, null, false, false, { name: "browser.pane", instance: link.instance ?? null });
      const answer = await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetControlled, String(index + 1), true));
      Assert.areEqual(link === other, Object.isNull(answer.failure));
    }
  }

  @TestMethod
  @TestData("all", true)
  @TestData("profile", true)
  @TestData("match", true)
  @TestData("other", false)
  @TestData("another-profile", false)
  public async clearsOnlyMatchingFilesThatAreWaitingForTheirTab(way: string, cleared: boolean): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "workspace-1" });
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, "browser");
    const address = pathToFileURL(join(tmpdir(), "Trip.html")).href;
    const link = harness.host.deliverLink(1, { address, isStartup: false });
    if (way === "all")
      await harness.removeAsync();
    else if (way === "profile")
      await harness.clearAsync();
    else if (way === "another-profile")
      await harness.removeAsync("other");
    else
      await harness.removeAsync({ profileKey: "workspace-1", entries: { addresses: [way === "match" ? link.address : "file:///Other.html"] } });
    await harness.openAsync(null, undefined, undefined, false, null, false, false, { name: "browser.pane", instance: link.instance ?? null });
    const answer = await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetControlled, "1", true));
    Assert.areEqual(cleared, Object.isNull(answer.failure));
  }

  @TestMethod
  public async reportsAnInvalidSavedPageProfileOnceAndStillOpensOrdinaryViews(): Promise<void> {
    for (const module of [null, "browser"]) {
      const environment = new FakeMainProcessEnvironment("linux");
      environment.localAddressModule = module;
      environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ savedPageProfile: "invalid profile" })]]);
      const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), environment);
      for (const instance of ["first", "second"])
        Assert.isFalse(Object.isNull(await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance })));
      const lines = MainProcessStartFixture.readErrors(environment, "The savedPageProfile of browser is invalid, so saved pages are off.");
      Assert.areEqual(Object.isNull(module) ? 0 : 1, lines.length);
    }
  }

  @TestMethod
  public async reportsTheWrongSavedPageProfileOnceOnlyInTheDesignatedBrowser(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ savedPageProfile: "links" });
    for (const module of [null, "browser"]) {
      await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration, module);
      for (const name of ["First.html", "Second.html"]) {
        const address = pathToFileURL(join(tmpdir(), name)).href;
        const { instance } = harness.host.deliverLink(1, { address, isStartup: false });
        Assert.isFalse(Object.isNull(await harness.host.openAsync(1, "browser", { name: "browser.pane", instance }, "workspace-1")));
      }
      const lines = harness.logs.filter(t => t.includes("opens saved pages"));
      Assert.areEqual(Object.isNull(module) ? 0 : 1, lines.length);
      if (!Object.isNull(module))
        Assert.areEqual("The module browser opens saved pages in profile links, so profile workspace-1 could not open one.", lines[0]);
    }
  }

  @TestMethod
  public async picksOneSavedPageInTheFocusedBrowserWindowAndDropsALateSelection(): Promise<void> {
    const fake = new FakeElectron();
    fake.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, true]), listen: () => undefined };
    const environment = new FakeMainProcessEnvironment("linux");
    const browser = WebViewDeclaration.fromJson({ ...WebViewHostTests.DECLARATION.toJson(), savedPageProfile: "links" });
    environment.webViews = new Map([["browser", browser], ["notes", new WebViewDeclaration()]]);
    environment.localAddressModule = "browser";
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), fake, new FakeDeviceIdentity(), environment);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "links");
    await WebViewHostTests.openAsync(electron, { name: "notes.pane" }, "workspace-1", "notes");
    await WebViewHostTests.openAsync(electron, { name: "browser.pane", instance: "other" }, "other");
    const file = join(process.cwd(), "private", "Picked.html");
    const choose = async (): Promise<unknown> => electron.ipcMain.invoke("desktop:chooseBrowserFile", event, "browser", "1", file);
    window.isFocusedNow = false;
    Assert.isNull(await choose());
    window.isFocusedNow = true;
    Assert.isNull(await electron.ipcMain.invoke("desktop:chooseBrowserFile", { sender: event.sender, senderFrame: null }, "browser", "1"));
    Assert.isNull(await electron.ipcMain.invoke("desktop:chooseBrowserFile", event, "browser", "missing"));
    Assert.isNull(await electron.ipcMain.invoke("desktop:chooseBrowserFile", event, "notes", "2"));
    Assert.isNull(await electron.ipcMain.invoke("desktop:chooseBrowserFile", event, "browser", "3"));
    Assert.areEqual(0, electron.dialog.openDialogs.length);
    const pickAsync = async (path: string, canceled: boolean = false, reload: boolean = false): Promise<unknown> => {
      const index = electron.dialog.openDialogs.length;
      const pending = choose();
      await Condition.waitAsync(() => electron.dialog.openDialogs.length > index);
      const dialog = electron.dialog.openDialogs[index];
      Assert.areEqual(window.id, dialog?.windowId);
      Assert.isFalse(JSON.stringify(dialog?.options).includes("defaultPath"));
      Assert.areEqual(JSON.stringify([{ name: "Saved web pages", extensions: ["html", "htm", "xhtml"] }]), JSON.stringify(dialog?.options.filters));
      Assert.isNull(await choose());
      Assert.areEqual(index + 1, electron.dialog.openDialogs.length);
      if (reload)
        window.webContents.startLoading(MainProcessStartFixture.settings("linux").windowUrl);
      dialog?.answer({ canceled, filePaths: [path] });
      return pending;
    };
    const before = electron.dialog.boxes.length;
    Assert.isNull(await pickAsync(file, true));
    Assert.areEqual(before, electron.dialog.boxes.length);
    electron.dialog.answers.push(0);
    Assert.isNull(await pickAsync(file + ".txt"));
    const notice = electron.dialog.boxes[before];
    Assert.areEqual(window.id, notice?.windowId);
    Assert.areEqual("Can't open this file", notice?.options.message);
    Assert.areEqual("Choose an .html, .htm or .xhtml file on this computer.", notice?.options.detail);
    Assert.isFalse(JSON.stringify(notice).includes("private"));
    const first = JsonReader.fromValue(await pickAsync(file));
    const second = JsonReader.fromValue(await pickAsync(file));
    Assert.areEqual("file:///Picked.html", first.readString("address"));
    Assert.isFalse(first.readBoolean("isStartup"));
    Assert.isFalse(first.readString("instance") === second.readString("instance"));
    Assert.isFalse(JSON.stringify(first.toJson()).includes("private"));
    Assert.isNull(await pickAsync(file, false, true));
  }

  @TestMethod
  public async asksForAPagesFilesInItsWindowOneChooserAtATime(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ fileUploads: true }) });
    for (const profile of ["workspace-1", "workspace-2"])
      await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, profile);
    const window = MainProcessStartFixture.firstWindow(electron);
    const views = [0, 1].map(t => WebViewHostTests.view(electron, t).contents);
    for (const contents of views) {
      contents.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
      contents.debugger.replies.set("DOM.resolveNode", () => Promise.resolve({ object: { objectId: "node" } }));
      contents.debugger.replies.set("Runtime.callFunctionOn", () => Promise.resolve({ result: { value: { accept: "", multiple: false, wantsFolder: false, origin: "https://example.com" } } }));
      contents.inputInPage("mouseDown");
      contents.debugger.receive("Page.fileChooserOpened", { frameId: "main", mode: "selectSingle", backendNodeId: 9 });
      await Condition.waitAsync(() => electron.dialog.openDialogs.length === 1);
    }
    await Condition.waitAsync(() => views[1]?.debugger.methods().filter(t => t === "Runtime.callFunctionOn").length === 2);

    electron.dialog.openDialogs[0]?.answer({ canceled: false, filePaths: ["/chosen/one.txt"] });
    await Condition.waitAsync(() => views[0]?.debugger.methods().includes("DOM.setFileInputFiles") === true);

    Assert.areEqual(window.id, electron.dialog.openDialogs[0]?.windowId);
    Assert.areEqual(1, electron.dialog.openDialogs.length);
    Assert.isFalse(views[1]?.debugger.methods().includes("DOM.setFileInputFiles") === true);
  }

  @TestMethod
  public async holdsUpTo32ViewsInAPane(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    for (let count = 0; count < 32; count += 1)
      await WebViewHostTests.openUnattachedAsync(electron);

    const beyondLimit = await WebViewHostTests.openUnattachedAsync(electron);
    const inOtherPane = await WebViewHostTests.openUnattachedAsync(electron, { name: "browser.pane", instance: "b" });

    Assert.isNull(beyondLimit);
    Assert.areEqual("33", JsonReader.fromValue(inOtherPane).readObject("view").readString("id"));
  }

  @TestMethod
  public async keepsAViewWithoutAPageOpenAnswersWhatNeedsThePageWithoutItAndSendsACommandOnceItsPageAttaches(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openUnattachedAsync(electron);

    const answers = [
      await electron.ipcMain.invoke("desktop:webViewAct", event, "browser", "1", "Back"),
      await electron.ipcMain.invoke("desktop:webViewFind", event, "browser", "1", { text: "a", matchCase: false }),
      await electron.ipcMain.invoke("desktop:webViewFind", event, "browser", "1", "next"),
      await electron.ipcMain.invoke("desktop:webViewZoom", event, "browser", "1", 2)
    ];
    const sending = this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Page.captureScreenshot", params: { format: "png" }, timeoutMilliseconds: 1000 });
    const back = await this.commandAsync(launcher, connection, WebViewAction.Back, "1");
    const listed = await this.commandAsync(launcher, connection, WebViewAction.List);
    const view = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, "1", view.contents.id);
    const send = await sending;

    Assert.areEqual("null,null,null,2", answers.map(t => JSON.stringify(t)).join(","));
    Assert.areEqual(JSON.stringify({}), JSON.stringify(send["value"]));
    Assert.isTrue(view.contents.debugger.methods().includes("Page.captureScreenshot"));
    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify(back["failure"]));
    Assert.areEqual(JSON.stringify([{ id: "1", module: "browser", pane: WebViewHostTests.PANE, profileKey: "workspace-1" }]), JSON.stringify(listed["value"]));
    Assert.areEqual("zoom 2", view.contents.calls.join(","));
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
  }

  @TestMethod
  public async loadsTheLatestNavigationOnceAPageAttachesAndAnswersEveryWaitingOneThen(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openUnattachedAsync(electron);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);

    const first = WebViewHostTests.settled(electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/a"));
    const second = WebViewHostTests.settled(electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/b"));
    await setImmediate();
    const wereWaiting = !first.isSettled && !second.isSettled;
    const view = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, "1", view.contents.id);

    Assert.isTrue(wereWaiting);
    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }]), JSON.stringify([await first.answer, await second.answer]));
    Assert.areEqual("load https://example.com/b", view.contents.calls.join(","));
  }

  @TestMethod
  public async holdsAnAddressWhileTheSandboxIsOffTellingAnAgentWhyAlsoAfterASecondStartWithTheSwitchThatOpensSites(): Promise<void> {
    const fake = new FakeElectron();
    fake.app.switches.set("no-sandbox", String.empty);
    const [electron, launcher, connection] = await WebViewHostTests.startAsync(undefined, "linux", fake);
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux", window.id);
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.215.14"]);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const allowed = await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    const readSites = (): string => JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:webViewInput").map(t => t[1]));

    const refused: JsonObject[] = [];
    for (const [action, value] of [[WebViewAction.Navigate, "https://example.com/agent"], [WebViewAction.Send, { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 1000 }], [WebViewAction.Back, null],
      [WebViewAction.Forward, null], [WebViewAction.Reload, null], [WebViewAction.Stop, null]] as const)
      refused.push(await this.commandAsync(launcher, connection, action, "1", value));
    const beforeAsk = readSites();
    const held = WebViewHostTests.settled(electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/person"));
    await setImmediate();
    const isHeld = !held.isSettled;
    const hasPassed = await session.requestAsync({ id: 1, url: "https://example.com/a.png", webContentsId: contents.id, resourceType: "image" });
    const whileHeld = [contents.calls.filter(t => t.startsWith("load")).join(","), readSites()];
    fake.app.switches.set("open-sites-without-sandbox", String.empty);
    electron.app.emit("second-instance", {}, ["/electron/electron", "--no-sandbox", "--open-sites-without-sandbox"], "/home/person");
    const next = await this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "https://example.com/agent");
    await setImmediate();
    const isHeldAfterSecondStart = !held.isSettled;

    Assert.isTrue(Object.isNullOrUndefined(allowed["failure"]));
    for (const refusal of [...refused, next])
      Assert.areEqual(JSON.stringify(["NotAllowed",
        "Sites don't open in this copy of the app, because the system doesn't let it use the browser's sandbox. Only the person can change that, and the app's window tells them how."]), JSON.stringify(["kind", "message"].map(t => JsonReader.fromValue(refusal).readObject("failure").readString(t))));
    Assert.areEqual("[]", beforeAsk);
    Assert.isTrue(isHeld);
    Assert.isTrue(isHeldAfterSecondStart);
    Assert.isFalse(hasPassed);
    const asked = { module: "browser", view: "1", kind: "SitesHeld", offersDebianPackage: existsSync("/usr/bin/dpkg") };
    Assert.areEqual(JSON.stringify([String.empty, JSON.stringify([asked])]), JSON.stringify(whileHeld));
    Assert.areEqual(JSON.stringify([asked]), readSites());
    Assert.isFalse(contents.calls.some(t => t.startsWith("load")));
  }

  @TestMethod
  @TestData("(false,)", "KeyringMissing")
  @TestData("(true,)", "KeyringLocked")
  public async tellsTheWindowOnceWithTheFirstSiteThatTheKeyringProtectsNothing(answer: string, kind: string): Promise<void> {
    const fake = new FakeElectron();
    fake.safeStorage.hasFixedKey = true;
    const [electron, , , process] = await WebViewHostTests.startAsync(undefined, "linux", fake);
    process.programs.answers = () => Promise.resolve(answer);
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    const read = (): string => JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:webViewInput").map(t => t[1]));
    const showAsync = async (url: string): Promise<void> => {
      contents.url = url;
      contents.emit("did-navigate");
      for (let turn = 0; turn < 5; turn += 1)
        await setImmediate();
    };

    await showAsync("about:blank");
    const before = read();
    await showAsync("https://example.com/first");
    await showAsync("https://example.com/second");

    Assert.areEqual("[]", before);
    Assert.areEqual(JSON.stringify([{ module: "browser", view: "1", kind }]), read());
  }

  @TestMethod
  public async tellsNothingOfTheKeyringForAViewThatClosedMeanwhile(): Promise<void> {
    const engine = new FakeWebViewEngine();
    const inputs: unknown[] = [];
    const shows: ((kind: KeyringNoticeKind) => boolean)[] = [];
    const host = new WebViewHost(engine, new WebViewOriginCheck(), () => Promise.resolve(new Map([["browser", WebViewHostTests.DECLARATION]])), "linux",
      () => undefined, () => undefined, (_window, t) => inputs.push(t), () => false, () => undefined, () => undefined, () => null, () => undefined, () => undefined, WebViewHostTests.createDownloads(),
      new FakeWebViewFilterCaller(), () => undefined, WebViewHostTests.createSessions(), () => "main", () => Promise.resolve([]), new SiteGate(), WebViewHostTests.createProfiles(), (_isTemporary, t) => shows.push(t),
      WebViewHostTests.createToolsPlace(), new FakeDisplayHost(), null, () => null, () => undefined, () => undefined);
    await host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1");
    const guest = engine.createGuest(1, WebViewHostTests.PARTITION);
    await host.attachAsync(1, "browser", "1", guest.contents.id);
    guest.contents.url = "https://example.com/";
    guest.contents.emit("did-navigate");
    host.closeWindow(1);

    const answers = shows.map(t => t(KeyringNoticeKind.KeyringLocked));

    Assert.isTrue(answers.length > 0);
    Assert.isFalse(answers.includes(true));
    Assert.areEqual(0, inputs.length);
  }

  @TestMethod
  public async opensSitesWithoutTheSandboxWhenStartedWithTheSwitchForIt(): Promise<void> {
    const fake = new FakeElectron();
    for (const name of ["no-sandbox", "open-sites-without-sandbox"])
      fake.app.switches.set(name, String.empty);
    const [electron, launcher, connection] = await WebViewHostTests.startAsync(undefined, "linux", fake);
    await WebViewHostTests.openAsync(electron);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);

    const answer = await electron.ipcMain.invoke("desktop:webViewNavigate", MainProcessStartFixture.trustedEvent("linux"), "browser", "1", "https://example.com/person");

    Assert.areEqual("{\"kind\":\"Started\"}", JSON.stringify(answer));
    Assert.areEqual("load https://example.com/person", WebViewHostTests.view(electron, 0).contents.calls.filter(t => t.startsWith("load")).join(","));
  }

  @TestMethod
  public async closesAViewWhosePageIsLostBeforeItAttachesAnsweringItsWaitingNavigationAndLogsTheViewAndModule(): Promise<void> {
    const lost: string[] = [];
    for (const lose of ["render-process-gone", "did-fail-load"]) {
      const [electron, , , process] = await WebViewHostTests.startAsync();
      const window = MainProcessStartFixture.firstWindow(electron);
      await WebViewHostTests.openUnattachedAsync(electron);
      const navigation = WebViewHostTests.settled(electron.ipcMain.invoke("desktop:webViewNavigate", MainProcessStartFixture.trustedEvent("linux"), "browser", "1", "about:blank"));
      const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
      electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
      electron.webViews.attached(window.webContents.id, guest.contents);
      guest.contents.emit(lose, {}, -105, "The name was not resolved.", "about:blank", true);
      guest.contents.emit("render-process-gone", {});

      lost.push(`${lose} ${JSON.stringify(await navigation.answer)} ${WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length} ${MainProcessStartFixture.readErrors(process, "Web view 1 of browser lost its page before the page could attach, so it was closed.").length}`);
    }

    Assert.areEqual(["render-process-gone null 1 1", "did-fail-load null 1 1"].join(","), lost.join(","));
  }

  @TestMethod
  public async closesAViewWithoutAPageAtItsWindowsLastCheckAnsweringItsWaitingNavigationAndLogsTheViewAndModule(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openUnattachedAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const navigation = WebViewHostTests.settled(electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "about:blank"));

    const early = [
      await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "notes", "1", true),
      await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "2", true),
      await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", false),
      await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", "last")
    ];
    const closedEarly = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length;
    const last = [await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", true), await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", true)];

    Assert.areEqual("false,500,true,true|0|false,false", `${early.join(",")}|${closedEarly}|${last.join(",")}`);
    Assert.isNull(await navigation.answer);
    Assert.areEqual("1", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Web view 1 of browser got no page in time, so it was closed.").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Web view ").filter(t => t.includes("got no page in time")).length);
  }

  @TestMethod
  public async keepsAViewWhosePageStartedOpenAtItsWindowsLastCheckUntilThePageAttachesAndClosesItOnceThatPageIsGone(): Promise<void> {
    const answers: string[] = [];
    for (const isGone of [false, true]) {
      const [electron] = await WebViewHostTests.startAsync();
      const window = MainProcessStartFixture.firstWindow(electron);
      const event = MainProcessStartFixture.trustedEvent("linux");
      await WebViewHostTests.openUnattachedAsync(electron);
      const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
      electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
      electron.webViews.attached(window.webContents.id, guest.contents);

      const started = [await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", true), await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", true)];
      if (isGone)
        guest.contents.emit("destroyed");
      else
        await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
      const next = await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", false);
      await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", true);

      answers.push(`${started.join(",")} ${next === guest.contents.id ? "its page" : String(next)} ${WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length}`);
    }

    Assert.areEqual("false,false its page 0|false,false true 1", answers.join("|"));
  }

  @TestMethod
  public async connectsAViewWhosePageIsReadyAtTwoOfItsWindowsChecksInARowLoadsTheAddressThatWaitedAndLogsTheViewAndModule(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openUnattachedAsync(electron);
    const navigation = WebViewHostTests.settled(electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "about:blank"));
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
    electron.webViews.attached(window.webContents.id, guest.contents);
    const loads = (): number => guest.contents.calls.filter(t => t.startsWith("load")).length;
    const counts: number[] = [];
    for (const [url, isLoading] of [["", false], ["about:blank", true], ["about:blank", false], ["about:blank", true], ["about:blank", false]] as const) {
      guest.contents.url = url;
      guest.contents.loading = isLoading;
      Assert.areEqual(false, await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", true));
      counts.push(loads());
    }

    const last = await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", false);
    const answer = await navigation.answer;
    await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    await electron.ipcMain.invoke("desktop:webViewPageCheck", event, "browser", "1", true);

    Assert.areEqual(`0,0,0,0,0|${guest.contents.id}|{"kind":"Started"}|1`, [counts.join(","), String(last), JSON.stringify(answer), loads()].join("|"));
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Web view 1 of browser had its page, but the window never said so, so the main process connected them.").length);
  }

  @TestMethod
  public async keepsAViewWhosePageOnlyStoppedALoadOrIsLostAfterItAttachedOrWhosePageInAnotherWindowIsLostAndClosesOnlyTheViewWhosePageIsLost(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openUnattachedAsync(electron);
    await WebViewHostTests.openUnattachedAsync(electron);
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    const stray = electron.webViews.createGuest(window.webContents.id + 1, WebViewHostTests.PARTITION);
    const other = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
    electron.webViews.attached(window.webContents.id + 1, stray.contents);
    stray.contents.emit("render-process-gone", {});
    electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "2");
    electron.webViews.attached(window.webContents.id, other.contents);
    electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
    electron.webViews.attached(window.webContents.id, guest.contents);
    other.contents.emit("render-process-gone", {});
    guest.contents.emit("did-fail-load", {}, -3, "The load was aborted.", "about:blank", true);
    guest.contents.emit("did-fail-load", {}, -105, "The name was not resolved.", "https://example.com/frame", false);
    const attached = await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    guest.contents.emit("destroyed");
    guest.contents.emit("render-process-gone", {});

    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(attached));
    Assert.areEqual("2", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "Web view 1 of browser lost its page").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Web view 2 of browser lost its page").length);
  }

  @TestMethod
  public async keepsAViewWhoseUnboundPageEndsAsItsElementMovesOrItsWindowClosesAndBindsItsNextPage(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openUnattachedAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const moved = WebViewHostTests.attachGuest(electron, "1");
    WebViewHostTests.destroy(moved);
    const fresh = WebViewHostTests.attachGuest(electron, "1");
    WebViewHostTests.destroy(WebViewHostTests.view(electron, 0));
    const unkept = WebViewHostTests.attachGuest(electron, "2");
    WebViewHostTests.destroy(unkept);
    const next = WebViewHostTests.attachGuest(electron, "2");
    const closing = WebViewHostTests.attachGuest(electron, "1");
    closing.contents.destroyed = true;
    closing.contents.emit("render-process-gone", {});
    const attached = [await WebViewHostTests.attachAsync(electron, "1", fresh.contents.id), await WebViewHostTests.attachAsync(electron, "2", next.contents.id)];

    Assert.areEqual(JSON.stringify([{ isAttached: true }, { isAttached: true }]), JSON.stringify(attached));
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "Web view ").filter(t => t.includes("lost its page")).length);
  }

  @TestMethod
  public async closesAViewWhoseNewerPageIsLostAfterItsOlderPageEndedLate(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openUnattachedAsync(electron);

    const older = WebViewHostTests.attachGuest(electron, "1");
    const newer = WebViewHostTests.attachGuest(electron, "1");
    WebViewHostTests.destroy(older);
    newer.contents.emit("render-process-gone", {});

    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Web view 1 of browser lost its page before the page could attach, so it was closed.").length);
  }

  @TestMethod
  public async answersAWaitingNavigationAsClosedWhenTheViewClosesBeforeAPageAttaches(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openUnattachedAsync(electron);

    const byWindow = WebViewHostTests.settled(electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "about:blank"));
    const byRuntime = this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "about:blank");
    await setImmediate();
    const wasWaiting = !byWindow.isSettled;
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "1");

    Assert.isTrue(wasWaiting);
    Assert.isNull(await byWindow.answer);
    Assert.areEqual(JSON.stringify({ kind: "ViewClosed" }), JSON.stringify((await byRuntime)["failure"]));
  }

  @TestMethod
  public async answersACallWaitingForAPageAsProfileClearedWhenTheViewsProfileIsClearedBeforeAPageAttaches(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openUnattachedAsync(electron);

    const sending = this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 10000 });
    await setImmediate();
    const cleared = await this.commandAsync(launcher, connection, WebViewAction.ClearProfile, null, "workspace-1");

    Assert.areEqual(JSON.stringify({ kind: "ProfileCleared" }), JSON.stringify((await sending)["failure"]));
    Assert.isUndefined(cleared["failure"]);
  }

  @TestMethod
  public async closesOnlyAViewItKnowsByItsModuleAndId(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openUnattachedAsync(electron);

    electron.ipcMain.send("desktop:webViewClose", event, "notes", "1");
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "2");
    electron.ipcMain.send("desktop:webViewClose", event, "browser", 1);
    const before = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length;
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "1");

    Assert.areEqual(0, before);
    Assert.areEqual("1", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async closesAWindowsViewsWhenItsPageLoadsAgainButNotWhenAFrameLoadsOrThePageMovesInItsDocument(isMainFrame: boolean): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openUnattachedAsync(electron);

    window.webContents.startFrameLoading(isMainFrame);
    const before = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length;
    window.webContents.startLoading();

    Assert.areEqual(0, before);
    Assert.areEqual("1", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
  }

  @TestMethod
  public async closesAViewTheOldPageOpensBetweenItsNavigationsStartAndCommitAndKeepsTheNewPagesViews(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);

    window.webContents.startLoading();
    await WebViewHostTests.openUnattachedAsync(electron);
    const beforeCommit = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length;
    window.webContents.commitLoading();
    await WebViewHostTests.openUnattachedAsync(electron);
    window.webContents.commitLoading(pathToFileURL(join(tmpdir(), "dropped.txt")).href);

    Assert.areEqual(0, beforeCommit);
    Assert.areEqual("1", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
  }

  @TestMethod
  public async keepsAWindowsViewsWhenItsPageStartsANavigationTheWindowRefuses(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openUnattachedAsync(electron);

    window.webContents.startLoading(pathToFileURL(join(tmpdir(), "dropped.txt")).href);
    const refused = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length;
    window.webContents.startLoading();

    Assert.areEqual(0, refused);
    Assert.areEqual("1", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
  }

  @TestMethod
  public async bindsANewPageInPlaceOfTheOldOneAndLoadsTheLastAddressAgain(): Promise<void> {
    const [electron, launcher, connection, process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    old.contents.show("https://example.com/a", "A");
    const fresh = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);

    const answer = await WebViewHostTests.attachAsync(electron, "1", fresh.contents.id);
    old.contents.show("https://example.com/stale", "Stale");
    const fromOld = await session.requestAsync({ id: 1, url: "https://example.com/late", webContentsId: old.contents.id, resourceType: "mainFrame" });
    const fromFresh = await session.requestAsync({ id: 2, url: "https://example.com/a", webContentsId: fresh.contents.id, resourceType: "mainFrame" });

    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(answer));
    Assert.areEqual(1, old.contents.debugger.detaches);
    Assert.areEqual("load https://example.com/a", fresh.contents.calls.join(","));
    Assert.areEqual("1.3", fresh.contents.debugger.versions.join(","));
    Assert.areEqual("false,true", [fromOld, fromFresh].join(","));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "A page load was refused").length);
    Assert.isFalse(WebViewHostTests.windowEvents(window).some(t => t["kind"] === "Closed" || JSON.stringify(t).includes("stale")));
  }

  @TestMethod
  public async restoresEachKeptViewTheWindowExpectsInTheWebviewThatNamesIt(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const [first, second] = [WebViewHostTests.view(electron, 0), WebViewHostTests.view(electron, 1)];
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    for (const view of ["1", "2"])
      await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, view, ["https://example.com"]);
    first.contents.show("https://example.com/a");
    second.contents.show("https://example.com/b");
    const answers = await WebViewHostTests.keepAsync(electron, [["browser", "1"], ["browser", "2"], ["browser", "3"]]);
    for (const view of [first, second]) {
      view.contents.destroyed = true;
      view.contents.emit("destroyed");
    }
    const unexpected = electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
    const expected = ["2", "1", "3", "2"].map(t => WebViewHostTests.expect(electron, t));

    const claims: boolean[] = [unexpected];
    const guests = [0, 1].map(() => electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION));
    for (const [index, guest] of guests.entries()) {
      claims.push(electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, String(2 - index)));
      electron.webViews.attached(window.webContents.id, guest.contents);
    }
    claims.push(electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "2"));
    await Condition.waitAsync(() => guests.every(t => t.contents.calls.some(u => u.startsWith("restore"))));
    const attached = await WebViewHostTests.attachAsync(electron, "2", guests[0]?.contents.id);

    Assert.areEqual("[true,true,false]", JSON.stringify(answers));
    Assert.areEqual("true,true,false,false", expected.join(","));
    Assert.areEqual("false,true,true,false", claims.join(","));
    Assert.areEqual("restore 0 https://example.com/b state of https://example.com/b|restore 0 https://example.com/a state of https://example.com/a",
      guests.map(t => t.contents.calls.join(",")).join("|"));
    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(attached));
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
  }

  @TestMethod
  public async restoresAKeptViewInTheWebviewItsWindowExpectsBeforeItsOldPageIsDestroyedSoBackStillGoesBack(): Promise<void> {
    const [electron, launcher, connection, process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    for (const page of ["a", "b", "c"])
      old.contents.show(`https://example.com/${page}`);
    const kept = await WebViewHostTests.keepAsync(electron, [["browser", "1"]]);
    const expected = WebViewHostTests.expect(electron, "1");

    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    const claimed = electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
    electron.webViews.attached(window.webContents.id, guest.contents);
    const fromOld = await session.requestAsync({ id: 1, url: "https://example.com/late", webContentsId: old.contents.id, resourceType: "mainFrame" });
    old.contents.destroyed = true;
    old.contents.emit("destroyed");
    const attached = await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    await Condition.waitAsync(() => guest.contents.history.length > 0 || guest.contents.calls.some(t => t.startsWith("load")));
    const back = await electron.ipcMain.invoke("desktop:webViewAct", MainProcessStartFixture.trustedEvent("linux"), "browser", "1", "Back");

    Assert.areEqual(JSON.stringify([[true], true, true]), JSON.stringify([kept, expected, claimed]));
    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(attached));
    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(back));
    Assert.isFalse(fromOld);
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "A page load was refused").length);
    Assert.areEqual(`restore 2 ${["a", "b", "c"].map(t => `https://example.com/${t} state of https://example.com/${t}`).join(" ")},back`, guest.contents.calls.join(","));
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
  }

  @TestMethod
  public async letsAPageGoFullScreenOnlyRightAfterThePersonsOwnPressFillsTheDisplayWithItsWindowAndTellsBothSides(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.NEW_WINDOWS });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);

    contents.url = "https://example.com/watch";
    contents.emit("did-navigate");
    const ask = (): boolean => session.askPermission(contents.id, "fullscreen");

    const asked = [ask(), session.askPermission(999, "fullscreen"), session.askPermission(null, "fullscreen")];
    contents.onInput = () => contents.inputInPage("rawKeyDown");
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Input.dispatchKeyEvent", params: { type: "rawKeyDown", key: "k" }, timeoutMilliseconds: 1000 });
    contents.onInput = () => undefined;
    asked.push(ask());
    contents.emit("enter-html-full-screen");
    await WebViewHostTests.escapedAsync(contents, 1);
    const unpressed = [WebViewHostTests.escapes(contents), WebViewHostTests.refusals(window)];
    contents.emit("leave-html-full-screen");
    contents.inputInPage("mouseDown");
    electron.webViews.time += 5001;
    asked.push(ask());
    contents.emit("enter-html-full-screen");
    await WebViewHostTests.escapedAsync(contents, 2);
    unpressed.push(WebViewHostTests.escapes(contents), WebViewHostTests.refusals(window));
    const unfilled = WebViewHostTests.screenFills(window);
    contents.emit("leave-html-full-screen");
    contents.inputInPage("mouseDown");
    asked.push(ask());
    contents.emit("enter-html-full-screen");
    contents.emit("enter-html-full-screen");
    const entered = WebViewHostTests.screenFills(window);
    contents.emit("leave-html-full-screen");
    ask();
    contents.emit("enter-html-full-screen");
    await WebViewHostTests.escapedAsync(contents, 3);

    Assert.areEqual("true,false,false,true,true,true", asked.join(","));
    Assert.areEqual("1,0,2,0", unpressed.join(","));
    Assert.areEqual(String.empty, unfilled);
    Assert.areEqual("setFullScreen true", entered);
    Assert.areEqual("setFullScreen true|setFullScreen false", WebViewHostTests.screenFills(window));
    Assert.areEqual(3, WebViewHostTests.escapes(contents));
    Assert.areEqual(JSON.stringify([{ isFullScreen: true, origin: "https://example.com" }, { isFullScreen: false, origin: "https://example.com" }]), JSON.stringify(WebViewHostTests.fullScreens(WebViewHostTests.windowEvents(window))));
    await Condition.waitAsync(() => WebViewHostTests.fullScreens(WebViewHostTests.runtimeEvents(connection)).length === 2);
    await Condition.waitAsync(() => contents.isolated.some(t => t.includes("was refused")));
    Assert.areEqual(0, WebViewHostTests.refusals(window));
  }

  @TestMethod
  public async tellsTheWindowEachTimeThePointerReachesTheTopOfAFullScreenPage(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const reaches = (): number => window.webContents.sent.filter(t => t[0] === "desktop:webViewInput" && JSON.stringify(t[1]).includes("TopEdge")).length;

    window.bounds = { ...window.bounds, y: 30 };

    contents.mouseInFrame("mouseMove", 31);
    const counts = [reaches()];
    WebViewHostTests.enterFullScreen(electron, contents);
    contents.mouseInFrame("mouseMove", 34);
    counts.push(reaches());
    contents.mouseInFrame("mouseMove", 33);
    contents.mouseInFrame("mouseMove", 30);
    contents.mouseInFrame("mouseMove");
    counts.push(reaches());
    contents.mouseInFrame("mouseMove", 230, 1);
    counts.push(reaches());
    contents.mouseInFrame("mouseMove", 30, 100);
    counts.push(reaches());

    Assert.areEqual("0,0,1,1,2", counts.join(","));
  }

  @TestMethod
  public async hearsNoMouseNorFullScreenOfAnEarlierGuestOfAFullScreenView(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const earlier = WebViewHostTests.view(electron, 0).contents;
    const next = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION).contents;
    await WebViewHostTests.attachAsync(electron, "1", next.id);
    WebViewHostTests.enterFullScreen(electron, next);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);

    earlier.mouseInFrame("mouseMove", window.bounds.y);
    const reaches = window.webContents.sent.filter(t => t[0] === "desktop:webViewInput" && JSON.stringify(t[1]).includes("TopEdge")).length;
    earlier.emit("enter-html-full-screen");
    earlier.emit("leave-html-full-screen");
    const fills = WebViewHostTests.screenFills(window);
    next.emit("leave-html-full-screen");
    earlier.mouseInFrame("mouseDown", window.bounds.y);

    session.askPermission(next.id, "fullscreen");
    await Condition.waitAsync(() => next.isolated.some(t => t.includes("console.warn(") && t.includes("fullscreen")));

    Assert.areEqual(0, reaches);
    Assert.areEqual("setFullScreen true", fills);
    Assert.areEqual(0, WebViewHostTests.refusals(window));
  }

  @TestMethod
  @TestData("leave", 2)
  @TestData("close", 1)
  @TestData("window", 1)
  public async uncoversTheWindowOnMacosOnceThePageThatGoesInOrOutOfFullScreenHasPainted(way: string, asked: number): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync(undefined, "darwin");
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", "darwin");
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", "darwin");
    const [other, contents] = [WebViewHostTests.view(electron, 0).contents, WebViewHostTests.view(electron, 1).contents];
    const [cover] = electron.covers;
    const paints = (of: FakeWebViewContents): number => of.isolated.filter(t => t.includes("requestAnimationFrame(() => resolve(true))")).length;
    const settledAsync = async (count: number): Promise<void> => await Condition.waitAsync(() => cover?.calls.filter(t => t === "hide").length === count);

    WebViewHostTests.enterFullScreen(electron, contents);
    window.change("enter-full-screen");
    await settledAsync(1);
    if (way === "leave")
      contents.emit("leave-html-full-screen");
    else if (way === "close")
      electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("darwin"), "browser", "2");
    else
      window.webContents.startLoading();
    window.change("leave-full-screen");
    await settledAsync(2);

    Assert.areEqual("show|hide|show|hide", cover?.calls.join("|"));
    Assert.areEqual(asked, paints(contents));
    Assert.areEqual(0, paints(other));
  }

  @TestMethod
  @TestData("close")
  @TestData("destroy")
  @TestData("crash")
  @TestData("move")
  @TestData("window")
  public async putsTheWindowBackWhenTheFullScreenPagesViewClosesOrItsPageGoes(way: string): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const view = WebViewHostTests.view(electron, 0);
    WebViewHostTests.enterFullScreen(electron, view.contents);

    if (way === "close")
      electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");
    else if (way === "destroy")
      WebViewHostTests.destroy(view);
    else if (way === "crash")
      view.contents.emit("render-process-gone");
    else if (way === "move")
      await WebViewHostTests.attachAsync(electron, "1", electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION).contents.id);
    else
      window.webContents.startLoading();
    view.contents.emit("leave-html-full-screen");
    await Condition.waitAsync(() => WebViewHostTests.fullScreens(WebViewHostTests.runtimeEvents(connection)).length === 2);

    Assert.areEqual("setFullScreen true|setFullScreen false", WebViewHostTests.screenFills(window));
    Assert.areEqual(WebViewHostTests.FULL_SCREENS, JSON.stringify(WebViewHostTests.fullScreens(WebViewHostTests.windowEvents(window))));
  }

  @TestMethod
  public async putsTheWindowBackAtOnceWithoutThePageForItsModulesPartsAnAppShortcutAndTheWindowAndAnswersForAPageThatIsntFullScreen(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent("linux", window.id), ["Mod+K"]);
    const states: string[] = [];
    const note = (): unknown => states.push(`${WebViewHostTests.escapes(contents)} ${WebViewHostTests.screenFills(window).split("|").at(-1)}`);

    const answers = [await WebViewHostTests.leaveFullScreenAsync(electron, "1"), await WebViewHostTests.leaveFullScreenAsync(electron, "9")];
    const idle = await this.commandAsync(launcher, connection, WebViewAction.LeaveFullScreen, "1");
    note();
    WebViewHostTests.enterFullScreen(electron, contents);
    answers.push(await WebViewHostTests.leaveFullScreenAsync(electron, "1"));
    await WebViewHostTests.escapedAsync(contents, 1);
    note();
    contents.emit("leave-html-full-screen");
    WebViewHostTests.enterFullScreen(electron, contents);
    note();
    await this.commandAsync(launcher, connection, WebViewAction.LeaveFullScreen, "1");
    await WebViewHostTests.escapedAsync(contents, 2);
    note();
    WebViewHostTests.enterFullScreen(electron, contents);
    contents.prevent("before-input-event", WebViewHostTests.input("k", "KeyK", true, "linux"));
    await WebViewHostTests.escapedAsync(contents, 3);
    note();
    WebViewHostTests.enterFullScreen(electron, contents);
    const isEscapeTaken = window.webContents.pressKey("keyDown", "Escape");
    await WebViewHostTests.escapedAsync(contents, 4);
    note();
    WebViewHostTests.enterFullScreen(electron, contents);
    contents.destroyed = true;
    window.change("leave-full-screen");
    note();

    Assert.areEqual(JSON.stringify([{ kind: "Started" }, null, { kind: "Started" }]), JSON.stringify(answers));
    Assert.areEqual(null, idle["value"] ?? null);
    Assert.isUndefined(idle["failure"]);
    Assert.areEqual("0 |1 setFullScreen false|1 setFullScreen true|2 setFullScreen false|3 setFullScreen false|4 setFullScreen false|4 setFullScreen false", states.join("|"));
    Assert.isTrue(isEscapeTaken);
    Assert.areEqual(1, WebViewHostTests.shortcuts(window).length);
  }

  @TestMethod
  public async refusesAnAgentAViewWhosePageDoesntTakeThePrintRuleAndNeverMarksIt(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const [electron] = await WebViewHostTests.startWithAsync(launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    WebViewHostTests.expect(electron, "1");
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    guest.contents.debugger.replies.set("Page.addScriptToEvaluateOnNewDocument", () => Promise.reject(new Error("refused")));

    const refused = await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "1", true);
    const marks = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Controlled").length;
    guest.contents.debugger.replies.delete("Page.addScriptToEvaluateOnNewDocument");
    const given = await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "1", true);

    Assert.areEqual(JSON.stringify([{ kind: "Unavailable" }, 0, null]), JSON.stringify([refused["failure"], marks, given["value"]]));
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Controlled").length);
  }

  @TestMethod
  public async tellsARuntimePartThatAPdfWithUnsavedChangesTakesNoAgent(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const [electron] = await WebViewHostTests.startWithAsync(launcher);
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    contents.debugger.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { value: true } }));
    contents.debugger.receive("Page.frameNavigated", { frame: { id: "viewer", url: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html" } }, "viewer");

    const answer = await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "1", true);

    Assert.areEqual("{\"kind\":\"UnsavedPdf\",\"message\":\"This PDF has changes the person hasn't saved. Ask them to save it first. If they already did, ask them to load the page again.\"}", JSON.stringify(answer["failure"]));
  }

  @TestMethod
  public async tellsARuntimePartThatAPageWithTheCameraTakesNoAgent(): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async fake => {
      const connection = new FakeRuntimeConnection();
      const launcher = new FakeRuntimeLauncher(connection);
      const process = new FakeMainProcessEnvironment("linux");
      process.webViews = new Map([["browser", WebViewDeclaration.fromJson({ permissions: ["Camera"] })]]);
      const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, fake, new FakeDeviceIdentity(), process);
      await WebViewHostTests.openAsync(electron);
      const { contents } = WebViewHostTests.view(electron, 0);
      contents.origin = "https://example.com";
      await electron.ipcMain.invoke("desktop:webViewPermissionSet", MainProcessStartFixture.trustedEvent("linux"), "browser", "workspace-1", { origin: "https://example.com", permission: "Camera", setting: "Allow" });

      const isGiven = await electron.webViews.session(WebViewHostTests.PARTITION).askPermissionAsync(contents.id, "media", { requestingUrl: "https://example.com/", isMainFrame: true, mediaTypes: ["video"] });
      const answer = await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "1", true);

      Assert.isTrue(isGiven);
      Assert.areEqual("{\"kind\":\"DevicesInUse\",\"message\":\"This page was allowed to use the camera or microphone. The person has to load it again first.\"}", JSON.stringify(answer["failure"]));
    });
  }

  @TestMethod
  public async tellsOnlyTheWindowWhenAViewIsMarkedControlledAndKeepsTheMarkThroughAPlacementAndARuntimeRestartUntilTheViewCloses(): Promise<void> {
    const [first, second] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    const launcher = new FakeRuntimeLauncher(first, second);
    const [electron] = await WebViewHostTests.startWithAsync(launcher);
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const marks = (): string => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Controlled").map(t => String(WebViewHostTests.details(t)["isControlled"])).join(",");

    const answers = [await this.commandAsync(launcher, first, WebViewAction.SetControlled, "1", true), await this.commandAsync(launcher, first, WebViewAction.SetControlled, "1", true)];
    const marked = marks();
    const kept = await WebViewHostTests.keepAsync(electron, [["browser", "1"]]);
    const expected = WebViewHostTests.expect(electron, "1");
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    const attached = await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    const placed = marks();
    launcher.listener?.onDisconnected(null);
    answers.push(await this.commandAsync(launcher, second, WebViewAction.SetControlled, "1", true));
    const restarted = marks();
    answers.push(await this.commandAsync(launcher, second, WebViewAction.SetControlled, "1", false));
    answers.push(await this.commandAsync(launcher, second, WebViewAction.SetControlled, "1", true));
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");
    answers.push(await this.commandAsync(launcher, second, WebViewAction.SetControlled, "1", false));

    Assert.areEqual(JSON.stringify([null, null, null, null, null, { kind: "ViewClosed" }]), JSON.stringify(answers.map(t => t["value"] ?? t["failure"])));
    Assert.areEqual("true|true|true|true,false,true", [marked, placed, restarted, marks()].join("|"));
    Assert.areEqual(JSON.stringify([[true], true, { isAttached: true }]), JSON.stringify([kept, expected, attached]));
    Assert.isFalse([...WebViewHostTests.runtimeEvents(first), ...WebViewHostTests.runtimeEvents(second)].some(t => t["kind"] === "Controlled"));
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
  }

  @TestMethod
  public async answersTheListARestartedRuntimeSendsWhileTheMainProcessIsStillAttachingWithTheViewsTheWindowsKept(): Promise<void> {
    const [first, second] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    const attached = Promise.withResolvers<FakeRuntimeConnection>();
    const launcher = new FakeRuntimeLauncher(first, attached.promise);
    const [electron] = await WebViewHostTests.startWithAsync(launcher);
    await WebViewHostTests.openAsync(electron);
    const call = ++this.calls;
    launcher.onListening = listener => listener.onEvent(new Event(ShellEvents.webViewCommand, new WebViewCommand(call, "browser", WebViewAction.List, null, null).toJson()));

    launcher.listener?.onDisconnected(null);
    await Condition.waitAsync(() => launcher.listeners.length === 2);
    for (let turn = 0; turn < 5; turn++)
      await setImmediate();
    attached.resolve(second);
    await Condition.waitAsync(() => WebViewHostTests.answers(second).some(t => t["call"] === call));
    const listed = WebViewHostTests.answers(second).find(t => t["call"] === call)?.["value"];

    Assert.areEqual(JSON.stringify(["1"]), JSON.stringify((Array.isArray(listed) ? listed : []).map(t => WebViewHostTests.json(t)["id"])));
    Assert.areEqual(0, WebViewHostTests.answers(first).filter(t => t["call"] === call).length);
  }

  @TestMethod
  public async readsTheScrollOfEveryViewOfAMoveAtOnceSoTheWindowWaitsForOneBoundWhenNoPageAnswers(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const clock = electron.webViews.clock;
    for (const [index, url] of [[0, "https://example.com/a"], [1, "https://example.com/b"]] as const) {
      const view = WebViewHostTests.view(electron, index);
      view.contents.show(url);
      view.contents.debugger.replies.set("Page.getLayoutMetrics", () => new Promise(() => undefined));
    }
    const event = MainProcessStartFixture.trustedEvent("linux");

    electron.ipcMain.send("desktop:webViewKeep", event, [["browser", "1"], ["browser", "2"]]);
    await Condition.waitAsync(() => clock.waits.filter(t => t === 500).length === 2);
    const before = event.returnValue;
    clock.advance(500);
    await Condition.waitAsync(() => !Object.isUndefined(event.returnValue));

    Assert.areEqual(JSON.stringify([null, 2, [true, true], 500]), JSON.stringify([before ?? null, clock.waits.filter(t => t === 500).length, event.returnValue, clock.now()]));
  }

  @TestMethod
  public async answersAKeepWhoseViewCannotKeepItsHistoryAndLogsItAndExpectsThatViewNoMore(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    WebViewHostTests.view(electron, 0).contents.show("https://example.com/a");
    const failing = WebViewHostTests.view(electron, 1);
    failing.contents.show("https://example.com/b");
    failing.contents.readHistory = () => {
      throw new Error("The page is gone.");
    };

    const kept = await WebViewHostTests.keepAsync(electron, [["browser", "1"], ["browser", "2"]]);
    const expected = [WebViewHostTests.expect(electron, "1"), WebViewHostTests.expect(electron, "2")];

    Assert.areEqual(JSON.stringify([[true, false], [true, false]]), JSON.stringify([kept, expected]));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process,
      "Web view 2 of browser could not keep its history, so its page will not be restored once it moves and loads its address again: Error: The page is gone.").length);
  }

  @TestMethod
  public async claimsNoWebviewForAViewThatIsClosedOrIsInAnotherWindowAndBindsNoUnclaimedOneOrOneOfAnotherWindow(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const [live, closing] = [WebViewHostTests.view(electron, 0), WebViewHostTests.view(electron, 1)];
    live.contents.show("https://example.com/a");
    closing.contents.show("https://example.com/b");
    const untrusted = { ...MainProcessStartFixture.trustedEvent("linux"), senderFrame: null };
    electron.ipcMain.send("desktop:webViewKeep", untrusted, [["browser", "1"]]);
    const malformed = [await WebViewHostTests.keepAsync(electron, "browser"), await WebViewHostTests.keepAsync(electron, ["1", ["browser"]])];
    const answers = [untrusted.returnValue, await WebViewHostTests.keepAsync(electron, [["browser", "1"], ["browser", "2"]])];
    electron.ipcMain.send("desktop:webViewExpect", untrusted, "browser", "1");
    answers.push(untrusted.returnValue, WebViewHostTests.expect(electron, "1"), WebViewHostTests.expect(electron, "2"));
    closing.contents.destroyed = true;
    closing.contents.emit("destroyed");
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "2");

    const claims = [electron.webViews.claim(window.webContents.id + 1, WebViewHostTests.PARTITION, "1")];
    const stray = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    electron.webViews.attached(window.webContents.id, stray.contents);
    claims.push(electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "2"));
    claims.push(electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1"));
    electron.webViews.attached(window.webContents.id + 1, stray.contents);
    claims.push(electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1"));

    Assert.areEqual("[[],[false,false]]", JSON.stringify(malformed));
    Assert.areEqual("false,true,true,false,true,true", answers.join(","));
    Assert.areEqual("false,false,true,false", claims.join(","));
    Assert.areEqual(String.empty, stray.contents.calls.join(","));
  }

  @TestMethod
  public async claimsNoWebviewOfAnotherViewOfTheProfileForAKeptViewItsWindowStillExpects(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const kept = WebViewHostTests.view(electron, 0);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    kept.contents.show("https://example.com/a");
    await WebViewHostTests.keepAsync(electron, [["browser", "1"]]);
    const expected = WebViewHostTests.expect(electron, "1");
    const opened = await WebViewHostTests.openUnattachedAsync(electron);
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);

    const claimed = electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "2");
    electron.webViews.attached(window.webContents.id, guest.contents);
    const attached = await WebViewHostTests.attachAsync(electron, "2", guest.contents.id);

    Assert.areEqual(JSON.stringify([true, true, false]), JSON.stringify([expected, !Object.isNull(opened), claimed]));
    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(attached));
    Assert.isFalse(guest.contents.calls.some(t => t.startsWith("restore")));
    Assert.isTrue(electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1"));
  }

  @TestMethod
  public async dropsAKeptViewsExpectationOnceTheViewAttachesTheUsualWaySoNoLaterWebviewIsClaimedForIt(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    old.contents.show("https://example.com/a");
    await WebViewHostTests.keepAsync(electron, [["browser", "1"]]);
    const expected = WebViewHostTests.expect(electron, "1");
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);

    const attached = await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    const claimed = electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");

    Assert.areEqual(JSON.stringify([true, { isAttached: true }, false]), JSON.stringify([expected, attached, claimed]));
  }

  @TestMethod
  public async letsGoOfADestroyedPageWithoutClosingTheViewAndTakesTheNextOneForTheCommandsThatWait(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const gone = WebViewHostTests.view(electron, 0);

    gone.contents.destroyed = true;
    gone.contents.emit("destroyed");
    const sending = this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Page.captureScreenshot", params: { format: "png" }, timeoutMilliseconds: 1000 });
    const listed = await this.commandAsync(launcher, connection, WebViewAction.List);
    const fresh = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    const answer = await WebViewHostTests.attachAsync(electron, "1", fresh.contents.id);
    const send = await sending;

    Assert.areEqual(JSON.stringify({}), JSON.stringify(send["value"]));
    Assert.isFalse(gone.contents.debugger.methods().includes("Page.captureScreenshot"));
    Assert.isTrue(fresh.contents.debugger.methods().includes("Page.captureScreenshot"));
    Assert.areEqual(1, JsonReader.fromValue(listed).readObjectArray("value").length);
    Assert.areEqual(JSON.stringify({ isAttached: true }), JSON.stringify(answer));
    Assert.areEqual(0, gone.contents.debugger.detaches);
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
  }

  @TestMethod
  public async turnsOnTheDomainsTheModuleEnabledAgainOnAViewsNewPageInTheOrderLastSent(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DOMAINS });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Network.enable", params: { maxTotalBufferSize: 1000 }, timeoutMilliseconds: 1000 });
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Runtime.enable", params: {}, timeoutMilliseconds: 1000 });
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Log.enable", params: {}, timeoutMilliseconds: 1000 });
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Network.enable", params: { maxTotalBufferSize: 2000 }, timeoutMilliseconds: 1000 });
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Log.disable", params: {}, timeoutMilliseconds: 1000 });

    const guest = await WebViewHostTests.takeNewPageAsync(electron);

    Assert.areEqual(JSON.stringify([{ method: "Runtime.enable", params: {} }, { method: "Network.enable", params: { maxTotalBufferSize: 2000 } }]), JSON.stringify(WebViewHostTests.domainCalls(guest)));
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
  }

  @TestMethod
  public async leavesADomainWhoseEnableFailedOffOnAViewsNewPage(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DOMAINS });
    await WebViewHostTests.openAsync(electron);
    WebViewHostTests.view(electron, 0).contents.debugger.replies.set("Runtime.enable", () => Promise.reject(new Error("Runtime is off.")));
    const refused = await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Runtime.enable", params: {}, timeoutMilliseconds: 1000 });
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Log.enable", params: {}, timeoutMilliseconds: 1000 });

    const guest = await WebViewHostTests.takeNewPageAsync(electron);

    Assert.areEqual(JSON.stringify({ kind: "Protocol", code: -32000, message: "Runtime is off." }), JSON.stringify(refused["failure"]));
    Assert.areEqual(JSON.stringify([{ method: "Log.enable", params: {} }]), JSON.stringify(WebViewHostTests.domainCalls(guest)));
  }

  @TestMethod
  public async keepsTheEnableADomainHadWhenALaterEnableOfItFails(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DOMAINS });
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Network.enable", params: { maxTotalBufferSize: 1000 }, timeoutMilliseconds: 1000 });
    WebViewHostTests.view(electron, 0).contents.debugger.replies.set("Network.enable", () => Promise.reject(new Error("The buffer is too large.")));
    const refused = await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Network.enable", params: { maxTotalBufferSize: 2000 }, timeoutMilliseconds: 1000 });

    const guest = await WebViewHostTests.takeNewPageAsync(electron);

    Assert.areEqual(JSON.stringify({ kind: "Protocol", code: -32000, message: "The buffer is too large." }), JSON.stringify(refused["failure"]));
    Assert.areEqual(JSON.stringify([{ method: "Network.enable", params: { maxTotalBufferSize: 1000 } }]), JSON.stringify(WebViewHostTests.domainCalls(guest)));
  }

  @TestMethod
  public async keepsTheEnableADomainHadWhenTwoLaterEnablesOfItFailInTheOrderSent(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DOMAINS });
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Network.enable", params: { maxTotalBufferSize: 1000 }, timeoutMilliseconds: 1000 });
    const second = Promise.withResolvers<unknown>();
    const third = Promise.withResolvers<unknown>();
    const replies = [second.promise, third.promise];
    WebViewHostTests.view(electron, 0).contents.debugger.replies.set("Network.enable", () => replies.shift() ?? Promise.resolve({}));
    const secondAnswer = this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Network.enable", params: { maxTotalBufferSize: 2000 }, timeoutMilliseconds: 1 });
    await Condition.waitAsync(() => electron.webViews.clock.pending === 1);
    electron.webViews.clock.advance(1);
    await secondAnswer;
    const thirdAnswer = this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Network.enable", params: { maxTotalBufferSize: 3000 }, timeoutMilliseconds: 1 });
    await Condition.waitAsync(() => electron.webViews.clock.pending === 1);
    electron.webViews.clock.advance(1);
    await thirdAnswer;
    second.reject(new Error("The buffer is too large."));
    await setImmediate();
    third.reject(new Error("The buffer is too large."));
    await setImmediate();

    const guest = await WebViewHostTests.takeNewPageAsync(electron);

    Assert.areEqual(JSON.stringify([{ method: "Network.enable", params: { maxTotalBufferSize: 1000 } }]), JSON.stringify(WebViewHostTests.domainCalls(guest)));
  }

  @TestMethod
  public async leavesADomainOffWhenAnEnableThatTimedOutFailsAfterTheModuleDisabledIt(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DOMAINS });
    await WebViewHostTests.openAsync(electron);
    const enable = Promise.withResolvers<unknown>();
    WebViewHostTests.view(electron, 0).contents.debugger.replies.set("Log.enable", () => enable.promise);
    const enableAnswer = this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Log.enable", params: {}, timeoutMilliseconds: 1 });
    await Condition.waitAsync(() => electron.webViews.clock.pending === 1);
    electron.webViews.clock.advance(1);
    await enableAnswer;
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Log.disable", params: {}, timeoutMilliseconds: 1000 });
    enable.reject(new Error("Log is off."));
    await setImmediate();

    const guest = await WebViewHostTests.takeNewPageAsync(electron);

    Assert.areEqual(JSON.stringify([]), JSON.stringify(WebViewHostTests.domainCalls(guest)));
  }

  @TestMethod
  public async keepsADomainOnWhenAnEnableThatTimedOutFailsAfterALaterOneSucceeded(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DOMAINS });
    await WebViewHostTests.openAsync(electron);
    const first = Promise.withResolvers<unknown>();
    const replies = [first.promise];
    WebViewHostTests.view(electron, 0).contents.debugger.replies.set("Runtime.enable", () => replies.shift() ?? Promise.resolve({}));
    const unanswered = this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Runtime.enable", params: {}, timeoutMilliseconds: 1 });
    await Condition.waitAsync(() => electron.webViews.clock.pending === 1);
    electron.webViews.clock.advance(1);
    const timedOut = await unanswered;
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Runtime.enable", params: {}, timeoutMilliseconds: 1000 });
    first.reject(new Error("Runtime is off."));
    await setImmediate();

    const guest = await WebViewHostTests.takeNewPageAsync(electron);

    Assert.areEqual(JSON.stringify({ kind: "TimedOut" }), JSON.stringify(timedOut["failure"]));
    Assert.areEqual(JSON.stringify([{ method: "Runtime.enable", params: {} }]), JSON.stringify(WebViewHostTests.domainCalls(guest)));
  }

  @TestMethod
  public async closesAViewWhoseNewPageRefusesADomainTheModuleEnabled(): Promise<void> {
    const [electron, launcher, connection, process] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DOMAINS });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Runtime.enable", params: {}, timeoutMilliseconds: 1000 });

    await WebViewHostTests.takeNewPageAsync(electron, t => t.contents.debugger.replies.set("Runtime.enable", () => Promise.reject(new Error("Runtime is off."))));

    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "A web view lost its defaults, so it was closed.").length);
  }

  @TestMethod
  public async goesBackOnTheMovedPageWhenTheViewMovesWhileItsBackChecksTheAddress(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    const lookup = await this.holdLookupAsync(electron, launcher, connection);
    const going = this.commandAsync(launcher, connection, WebViewAction.Back, "1");
    await setImmediate();
    const guest = await WebViewHostTests.moveAsync(electron);
    await Condition.waitAsync(() => guest.contents.history.length > 0);
    lookup.resolve(["93.184.215.14"]);

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify((await going)["value"]));
    Assert.areEqual("restore 1 https://example.com/a state of https://example.com/a https://example.org/b state of https://example.org/b,back", guest.contents.calls.join(","));
    Assert.isFalse(old.contents.calls.includes("back"));
  }

  @TestMethod
  public async reloadsTheMovedPageOnceItsRestoredWhenTheViewMovesWhileItsReloadChecksTheAddress(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    const lookup = await this.holdLookupAsync(electron, launcher, connection);
    old.contents.show("https://example.com/c");
    const reloading = this.commandAsync(launcher, connection, WebViewAction.Reload, "1");
    await setImmediate();
    const moving = WebViewHostTests.moveAsync(electron);
    await Condition.waitAsync(() => electron.webViews.views[1]?.contents.debugger.methods().includes("Page.enable") === true);
    lookup.resolve(["93.184.215.14"]);
    const guest = await moving;

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify((await reloading)["value"]));
    Assert.areEqual("https://example.com/c", guest.contents.getURL());
    Assert.isTrue(guest.contents.calls.at(-1) === "reload", guest.contents.calls.join(","));
    Assert.isFalse(old.contents.calls.includes("reload"));
  }

  @TestMethod
  public async answersAReloadAsUnavailableWhenTheViewClosesWhileItWaitsForTheMovedPage(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    const lookup = await this.holdLookupAsync(electron, launcher, connection);
    old.contents.show("https://example.com/c");
    const reloading = this.commandAsync(launcher, connection, WebViewAction.Reload, "1");
    await setImmediate();
    const moving = WebViewHostTests.moveAsync(electron);
    await Condition.waitAsync(() => electron.webViews.views[1]?.contents.debugger.methods().includes("Page.enable") === true);
    const guest = electron.webViews.views[1];
    Assert.isDefined(guest);
    const restore = Promise.withResolvers<void>();
    guest.contents.restoreAnswer = () => restore.promise;
    lookup.resolve(["93.184.215.14"]);
    await Condition.waitAsync(() => guest.contents.calls.some(t => t.startsWith("restore ")));
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");
    restore.resolve();
    await moving;

    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify((await reloading)["failure"]));
    Assert.isFalse([...old.contents.calls, ...guest.contents.calls].includes("reload"));
  }

  @TestMethod
  public async answersABackAsUnavailableWithoutActingWhenTheViewClosesWhileItChecksTheAddress(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    const lookup = await this.holdLookupAsync(electron, launcher, connection);
    const going = this.commandAsync(launcher, connection, WebViewAction.Back, "1");
    await setImmediate();
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");
    lookup.resolve(["93.184.215.14"]);

    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify((await going)["failure"]));
    Assert.isFalse(old.contents.calls.includes("back"));
  }

  @TestMethod
  public async answersAReloadAsUnavailableWithoutActingWhenThePageIsDestroyedWhileItChecksTheAddress(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const old = WebViewHostTests.view(electron, 0);
    const lookup = await this.holdLookupAsync(electron, launcher, connection);
    old.contents.show("https://example.com/c");
    const reloading = this.commandAsync(launcher, connection, WebViewAction.Reload, "1");
    await setImmediate();
    old.contents.destroyed = true;
    lookup.resolve(["93.184.215.14"]);

    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify((await reloading)["failure"]));
    Assert.isFalse(old.contents.calls.includes("reload"));
  }

  @TestMethod
  public async answersARuntimeCommandTheMainProcessFailsToCarryOutAsUnavailableAndLogsIt(): Promise<void> {
    const [electron, launcher, connection, process] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    WebViewHostTests.view(electron, 0).contents.isLoading = () => {
      throw new Error("The page is gone.");
    };

    const stopped = await this.commandAsync(launcher, connection, WebViewAction.Stop, "1");

    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify(stopped["failure"]));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The browser module's web view command Stop failed, so it was answered as unavailable: Error: The page is gone.").length);
    Assert.isTrue(process.errors.includes("web-view-host.test.ts:"), process.errors);
  }

  @TestMethod
  @TestData("the app's browser module", "browser", "Started")
  @TestData("another module of the app", "pages", "Refused")
  @TestData("an app that is no browser", null, "Refused")
  public async opensALocalAddressForThePersonOnlyInTheModuleThatMakesTheAppABrowser(_name: string, module: string | null, kind: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", WebViewHostTests.DECLARATION]]);
    process.localAddressModule = module;
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "1", []);

    const byPerson = await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "http://192.168.1.1/", false, true, false, true);
    const byModule = await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "http://192.168.1.1/", false, true, false);
    const byRuntime = await this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "http://192.168.1.1/");

    Assert.areEqual(kind, JsonReader.fromValue(byPerson).readString("kind"));
    Assert.areEqual("Refused", JsonReader.fromValue(byModule).readString("kind"));
    Assert.isTrue(JSON.stringify(byRuntime).includes("Refused"), JSON.stringify(byRuntime));
  }

  @TestMethod
  @TestData("an app without agents", false, "Started")
  @TestData("an app with agents", true, "Refused")
  @TestData("an app whose environment doesn't say", null, "Refused")
  public async opensALocalAddressWhoeverAsksOnlyInAnAppWithoutAgents(_name: string, hasAgents: boolean | null, kind: string): Promise<void> {
    const [electron, launcher, connection] = await this.startWithoutAgentsAsync(hasAgents);
    const navigate = (url: string, ...options: readonly unknown[]): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewNavigate", MainProcessStartFixture.trustedEvent("linux"), "browser", "1", url, ...options));

    const answers = [await navigate("http://192.168.1.1/", false, true, false, true), await navigate("http://nas/", false, true, false)];
    const byRuntime = await this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "https://intranet.example.com/");

    Assert.areEqual(`${kind},${kind}`, answers.map(t => JsonReader.fromValue(t).readString("kind")).join(","));
    Assert.isTrue(JSON.stringify(byRuntime).includes(kind), JSON.stringify(byRuntime));
  }

  @TestMethod
  public async opensAPageWhoseCertificateIsNotTrustedForThePersonInAnAppWithoutAgentsUntilTheChoicesAreCleared(): Promise<void> {
    const [electron, launcher, connection] = await this.startWithoutAgentsAsync(false);
    const { contents } = WebViewHostTests.view(electron, 0);
    const openAsync = (module: string, view: string, question: unknown): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewUntrustedOpen", MainProcessStartFixture.trustedEvent("linux"), module, view, question));
    const meetAsync = (): Promise<boolean> => WebViewHostTests.meetCertificateAsync(contents);

    const first = await meetAsync();
    const refused = [await openAsync("notes", "1", "1"), await openAsync("browser", "9", "1"), await openAsync("browser", "1", "7")];
    const isTaken = await openAsync("browser", "1", "1");
    const second = await meetAsync();
    await this.commandAsync(launcher, connection, WebViewAction.ClearProfile, null, { profileKey: "workspace-1", kinds: ["SiteData"] });
    const afterSites = await meetAsync();
    await this.commandAsync(launcher, connection, WebViewAction.ClearProfile, null, { profileKey: "workspace-1", kinds: ["Permissions"] });
    const afterPermissions = await meetAsync();

    Assert.areEqual("false,false,false,false,true,true,true,false", [first, ...refused, isTaken, second, afterSites, afterPermissions].join(","));
  }

  @TestMethod
  @TestData("the profile's permissions", "all")
  @TestData("the module's choices for every site", "every site")
  @TestData("the module's choices for the site", "site")
  public async keepsTheOpenedSitesOfEachProfileApartAndClosesTheConnectionsOfTheClearedOne(_name: string, way: string): Promise<void> {
    const [electron, launcher, connection] = await this.startWithoutAgentsAsync(false, new FakeRuntimeConnection(), WebViewDeclaration.fromJson({ permissions: ["Camera"] }));
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-2");
    const [first, second] = [WebViewHostTests.view(electron, 0).contents, WebViewHostTests.view(electron, 1).contents];
    const sessions = ["workspace-1", "workspace-2"].map(t => electron.webViews.session(`persist:browser.${t}`));
    const event = MainProcessStartFixture.trustedEvent("linux");
    const openAsync = (view: string): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewUntrustedOpen", event, "browser", view, "1"));
    const clearAsync = async (origin: string | null): Promise<unknown> => electron.ipcMain.invoke("desktop:webViewPermissionsClear", event, "browser", "workspace-1", origin);
    const meetBothAsync = async (): Promise<string> => [await WebViewHostTests.meetCertificateAsync(first), await WebViewHostTests.meetCertificateAsync(second)].join(",");
    const readCloses = (): string => sessions.map(t => t.connectionCloses).join(",");

    await clearAsync(null);
    const before = [await WebViewHostTests.meetCertificateAsync(first), await openAsync("1"), await meetBothAsync(), await openAsync("2"), await meetBothAsync()].join(" ");
    await clearAsync("https://other.example");
    const kept = `${await meetBothAsync()} ${readCloses()}`;
    if (way === "all")
      await this.commandAsync(launcher, connection, WebViewAction.ClearProfile, null, { profileKey: "workspace-1", kinds: ["Permissions"] });
    else
      await clearAsync(way === "site" ? "https://printer.example" : null);

    Assert.areEqual("false true true,false true true,true", before);
    Assert.areEqual("true,true 0,0", kept);
    Assert.areEqual("false,true 1,0", `${await meetBothAsync()} ${readCloses()}`);
  }

  @TestMethod
  public async saysThatAClearIsNotDoneWhenTheConnectionsToAnOpenedSiteStayOpenAndClosesThemTheNextTime(): Promise<void> {
    const [electron] = await this.startWithoutAgentsAsync(false, new FakeRuntimeConnection(), WebViewDeclaration.fromJson({ permissions: ["Camera"] }));
    const { contents } = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const event = MainProcessStartFixture.trustedEvent("linux");
    const clearAsync = async (): Promise<unknown> => electron.ipcMain.invoke("desktop:webViewPermissionsClear", event, "browser", "workspace-1", null);
    await WebViewHostTests.meetCertificateAsync(contents);
    await electron.ipcMain.invoke("desktop:webViewUntrustedOpen", event, "browser", "1", "1");
    const held = Promise.withResolvers<void>();
    session.clearHold = held.promise;

    let isAnswered = false;
    const clearing = clearAsync().finally(() => {
      isAnswered = true;
    });
    await Condition.waitAsync(() => session.connectionCloses === 1);
    await setImmediate();
    const isEarly = isAnswered;
    held.resolve();
    const isDone = await clearing;
    session.clearFailure = new ProfileNotClearedException();
    const isFailed = await clearAsync();
    session.clearFailure = null;

    Assert.areEqual("false,true,false,true", [isEarly, isDone, isFailed, await clearAsync()].join(","));
    Assert.areEqual(3, session.connectionCloses);
  }

  @TestMethod
  public async refusesARequestOfAnotherSiteToASiteThePersonOpenedThoughItsCertificateIsNotTrusted(): Promise<void> {
    const [electron] = await this.startWithoutAgentsAsync(false);
    const { contents } = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("printer.example", ["93.184.216.34"]);
    const askAsync = async (page: string): Promise<boolean> => session.requestAsync({ id: 1, url: "https://printer.example/a.svg", webContentsId: contents.id, resourceType: "image",
      frame: new FakeWebViewFrame(1, String.empty, null, page) });

    const before = await askAsync("https://other.example/");
    await WebViewHostTests.meetCertificateAsync(contents);
    await electron.ipcMain.invoke("desktop:webViewUntrustedOpen", MainProcessStartFixture.trustedEvent("linux"), "browser", "1", "1");

    Assert.areEqual("true,false,true", [before, await askAsync("https://other.example/"), await askAsync("https://printer.example/panel")].join(","));
  }

  @TestMethod
  @TestData("another site's page", "https://other.example/", "false,false")
  @TestData("the site's own page", "https://printer.example/panel", "true,true")
  public async asksTheCertificateRuleAgainBeforeARequestThatWaitedIsSent(_name: string, page: string, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const read = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.readWebViewBlockedPorts", () => read.promise);
    const [electron] = await this.startWithoutAgentsAsync(false, connection);
    const { contents } = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const request = { id: 1, url: "https://printer.example/a.svg", webContentsId: contents.id, resourceType: "image", frame: new FakeWebViewFrame(1, String.empty, null, page) };

    const asking = session.requestAsync(request);
    await WebViewHostTests.meetCertificateAsync(contents);
    await electron.ipcMain.invoke("desktop:webViewUntrustedOpen", MainProcessStartFixture.trustedEvent("linux"), "browser", "1", "1");
    read.resolve(Response.success("r", { serial: 1, ports: [4600] }));

    Assert.areEqual(expected, [await asking, await session.sendHeadersAsync(request)].join(","));
  }

  @TestMethod
  public async holdsNamesAndThisComputersAddressesInAnAppWithoutAgentsUntilTheRuntimeSaysItsPorts(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const read = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.readWebViewBlockedPorts", () => read.promise);
    const [electron, launcher] = await this.startWithoutAgentsAsync(false, connection);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const webContentsId = WebViewHostTests.view(electron, 0).contents.id;
    const urls = ["http://127.0.0.1:4600/", "http://127.0.0.1:4700/", "http://example.com:4600/", "http://example.com:4700/", "http://192.168.1.1:4600/"];
    const answers: string[] = [];
    const askAsync = async (round: string): Promise<unknown> =>
      Promise.all(urls.map(async (url, id) => answers.push(`${round} ${id} ${await session.requestAsync({ id: id + 1, url, webContentsId, resourceType: "image" })}`)));
    const listOf = (round: string): string => answers.filter(t => t.startsWith(round)).sort((a, b) => a.localeCompare(b)).map(t => t.slice(round.length + 1)).join(",");

    const first = askAsync("first");
    await setImmediate();
    const held = listOf("first");
    read.resolve(Response.success("r", { serial: 1, ports: [4600] }));
    await first;
    await askAsync("second");
    launcher.listener?.onEvent(new Event(ShellEvents.webViewBlockedPorts, { serial: 2, ports: [4700] }));
    await Condition.waitAsync(() => WebViewHostTests.portAcknowledgements(connection).length === 2);
    await askAsync("third");

    Assert.areEqual("4 true", held);
    Assert.areEqual("0 false,1 true,2 false,3 true,4 true", listOf("first"));
    Assert.areEqual("0 false,1 true,2 false,3 true,4 true", listOf("second"));
    Assert.areEqual("0 true,1 false,2 true,3 false,4 true", listOf("third"));
  }

  @TestMethod
  @TestData("the ports can't be read", "failed")
  @TestData("the runtime sends none that are valid", "invalid")
  public async refusesNamesInAnAppWithoutAgentsWhenItsPortsStayUnknown(_name: string, way: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.readWebViewBlockedPorts", way === "failed" ? Response.failure("r", new Failure(FailureCode.Internal, "The runtime is busy."))
      : Response.success("r", { serial: 1, ports: [0] }));
    const [electron] = await this.startWithoutAgentsAsync(false, connection);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const webContentsId = WebViewHostTests.view(electron, 0).contents.id;

    const passes = await Promise.all(["https://example.com/a.png", "http://127.0.0.1:4700/a.png", "http://192.168.1.1/a.png"]
      .map((url, id) => session.requestAsync({ id, url, webContentsId, resourceType: "image" })));

    Assert.areEqual("false,false,true", passes.join(","));
  }

  @TestMethod
  @TestData("a request's headers", "page", "headers", "block", false)
  @TestData("a request's headers on a port that stays free", "page", "headers", "keep", true)
  @TestData("a request's headers while the runtime comes back", "page", "headers", "return", false)
  @TestData("a request's headers while the runtime comes back with other ports", "page", "headers", "return free", true)
  @TestData("a page's headers", "main", "headers", "block", false)
  @TestData("a page's headers on a port that stays free", "main", "headers", "keep", true)
  @TestData("the headers of a page a redirect led to", "redirected", "headers", "block", false)
  @TestData("a page's answer", "main", "answer", "block", false)
  @TestData("a page's answer on a port that stays free", "main", "answer", "keep", true)
  @TestData("the answer of a page a redirect led to", "redirected", "answer", "block", false)
  @TestData("a frame's answer", "frame", "answer", "block", false)
  @TestData("a worker's headers", "worker", "headers", "block", false)
  @TestData("an answer", "page", "answer", "block", false)
  @TestData("an answer on a port that stays free", "page", "answer", "keep", true)
  @TestData("a worker's answer", "worker", "answer", "block", false)
  @TestData("a worker's answer on a port that stays free", "worker", "answer", "keep", true)
  public async asksOnceMoreAboutTheAppsPortsBeforeItLetsARequestOrItsAnswerGoOn(_name: string, asker: string, step: string, change: string, isAllowed: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.readWebViewBlockedPorts", Response.success("r", { serial: 1, ports: [4600] }));
    const [electron, launcher] = await this.startWithoutAgentsAsync(false, connection);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const { contents } = WebViewHostTests.view(electron, 0);
    contents.show("https://example.org/");
    session.addresses.set("example.com", ["93.184.216.34"]);
    const isPage = ["main", "redirected"].includes(asker);
    const request = { id: 1, url: "http://example.com:4700/a.js", resourceType: isPage ? "mainFrame" : asker === "frame" ? "subFrame" : "script", ip: "93.184.216.34",
      initiatorOrigin: "https://example.org", ...asker === "worker" ? {} : { webContentsId: contents.id }, ...asker === "frame" ? { frame: new FakeWebViewFrame(5) } : {} };
    if (asker === "redirected") {
      await session.requestAsync({ ...request, url: "http://example.com/" });
      session.redirect({ id: 1, url: "http://example.com/", redirectURL: request.url, webContentsId: contents.id });
    }
    const isAsked = await session.requestAsync(request);
    const route = Promise.withResolvers<string>();
    if (step === "answer")
      await session.answerHeadersAsync(request);
    session.proxies.set("example.com", route.promise);
    const answered = WebViewHostTests.settled(step === "answer" ? session.receiveAsync(request) : session.answerHeadersAsync(request).then(t => t?.cancel === false));
    await setImmediate();
    const isHeld = !answered.isSettled;

    if (change.startsWith("return")) {
      const next = new FakeRuntimeConnection();
      const read = Promise.withResolvers<Response>();
      next.deferred.set("desktop.readWebViewBlockedPorts", () => read.promise);
      launcher.answerNext(next);
      launcher.listener?.onDisconnected(null);
      route.resolve("DIRECT");
      await Condition.waitAsync(() => next.calls.includes("desktop.readWebViewBlockedPorts"));
      Assert.isFalse(answered.isSettled);
      read.resolve(Response.success("r", { serial: 1, ports: [change === "return" ? 4700 : 4600] }));
    }
    else {
      launcher.listener?.onEvent(new Event(ShellEvents.webViewBlockedPorts, { serial: 2, ports: [4600, ...change === "block" ? [4700] : []] }));
      await Condition.waitAsync(() => WebViewHostTests.portAcknowledgements(connection).length === 2);
      route.resolve("DIRECT");
    }

    Assert.areEqual(`true,true,${isAllowed}`, [isAsked, isHeld, await answered.answer].join(","));
    const refused = { address: request.url, origin: "http://example.com:4700", isRedirect: asker === "redirected" };
    const told = isPage ? [["NavigationRefused", { ...refused, fromPress: false, isAppPort: true }]] : asker === "frame" ? [["FrameNavigationRefused", { ...refused, frameId: 5 }]] : [];
    Assert.areEqual(JSON.stringify(isAllowed ? [] : told),
      JSON.stringify(WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => String(t["kind"]).endsWith("NavigationRefused")).map(t => [t["kind"], t["details"]])));
  }

  @TestMethod
  @TestData("an app without agents", false, "true,true,true,false,true,true,true,false,true")
  @TestData("an app with agents", true, "false,false,false,false,false,false,false,false,false")
  public async letsPagesReachTheNetworkWithoutAQuestionOnlyInAnAppWithoutAgents(_name: string, hasAgents: boolean, expected: string): Promise<void> {
    const [electron] = await this.startWithoutAgentsAsync(hasAgents);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const { contents } = WebViewHostTests.view(electron, 0);
    const permissions = ["local-network", "loopback-network", "local-network-access", "usb"];

    const asked = await Promise.all(permissions.map(t => session.askPermissionAsync(contents.id, t)));
    const page = { requestingUrl: "https://example.com/", isMainFrame: true };
    const checked = permissions.map(t => session.checkHandler?.(contents, t, page));
    const checkedForNoView = session.checkHandler?.(null, "local-network", page);

    Assert.areEqual(expected, [...asked, ...checked, checkedForNoView].join(","));
  }

  @TestMethod
  public async storesNoAnswerOfALocalAddressInAnAppWithoutAgents(): Promise<void> {
    const [electron] = await this.startWithoutAgentsAsync(false);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("intranet.example.com", ["192.168.1.21"]);
    session.addresses.set("example.com", ["93.184.216.34"]);
    const marks: boolean[] = [];

    for (const [id, name] of ["intranet.example.com", "example.com"].entries()) {
      const request = { id, url: `https://${name}/a.js`, webContentsId: WebViewHostTests.view(electron, 0).contents.id, resourceType: "script", requestHeaders: { Accept: "*/*" } };
      Assert.isTrue(await session.requestAsync(request), name);
      marks.push(Object.keys((await session.answerHeadersAsync(request))?.requestHeaders ?? {}).some(t => t.toLowerCase() === "if-unmodified-since"));
    }

    Assert.areEqual("true,false", marks.join(","));
    const started = { id: 1, url: "https://example.com/a.js", webContentsId: WebViewHostTests.view(electron, 0).contents.id, resourceType: "script" };
    session.startResponse({ ...started, fromCache: true });
    const kept = session.clearedAnswers.join(",");
    session.startResponse({ ...started, fromCache: false });
    Assert.areEqual("|https://example.com", [kept, session.clearedAnswers.join(",")].join("|"));
  }

  @TestMethod
  public async clearsTheOriginOfARedirectThatIsNeitherStoredNorShowsItsAddressInAnAppWithoutAgents(): Promise<void> {
    const [electron] = await this.startWithoutAgentsAsync(false);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const redirect = { id: 1, url: "https://example.com/a.js", redirectURL: "https://other.example/b.js", webContentsId: WebViewHostTests.view(electron, 0).contents.id };

    session.redirect({ ...redirect, fromCache: true });
    const kept = session.clearedAnswers.join(",");
    session.redirect({ ...redirect, fromCache: false });

    Assert.areEqual("|https://example.com", [kept, session.clearedAnswers.join(",")].join("|"));
  }

  @TestMethod
  @TestData("link", true)
  @TestData("no referrer", true)
  @TestData("different press", false)
  @TestData("one minute", true)
  @TestData("expired", false)
  @TestData("list at deadline", true)
  @TestData("list after deadline", false)
  @TestData("target previously controlled", false)
  @TestData("keeps asking", false)
  @TestData("missing", false)
  @TestData("omitted origin", false)
  @TestData("changed origin", false)
  @TestData("other workspace", false)
  @TestData("sixth press", false)
  @TestData("no disposition", false)
  @TestData("same view", false)
  @TestData("changed during lookup", false)
  @TestData("target controlled", false)
  @TestData("canceled", false)
  @TestData("competing", true)
  @TestData("changed address", false)
  @TestData("changed document", false)
  @TestData("controlled", false)
  @TestData("form", false)
  @TestData("restored", false)
  public async usesTheRecordedPressOnceForAnInternalLinkInANewTab(way: string, opens: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", WebViewHostTests.NEW_WINDOWS]]);
    const fake = new FakeElectron();
    fake.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, true]), listen: () => undefined };
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, fake, new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    const url = "https://intranet.example.com/report";
    const origin = "https://example.com";
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance: "first" });
    await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "1", []);
    const opener = WebViewHostTests.view(electron, 0).contents;
    opener.show(origin + "/");
    opener.onLink = code => Promise.resolve(code === `globalThis.noldovaTakePressedLink?.("${url}", 1)`);
    opener.inputInPage("mouseDown");
    if (way === "different press")
      opener.inputInPage("mouseDown");
    opener.openWindow(url, way === "no referrer" ? String.empty : origin + "/", way === "no disposition" ? null : "background-tab");
    const find = (): JsonObject | undefined => WebViewHostTests.windowEvents(window).find(t => t["kind"] === "NewWindowRequested");
    await Condition.waitAsync(() => !Object.isUndefined(find()));
    const details = WebViewHostTests.details(find() ?? {});
    const hasProof = way !== "different press" && way !== "no disposition";
    Assert.areEqual(hasProof, details["fromLink"] === true);
    Assert.isTrue(opener.links.includes("globalThis.noldovaNotePress?.(1)"));
    const press = details["linkPress"];
    Assert.areEqual(hasProof, Object.isString(press));
    if (way === "sixth press") {
      for (let number = 2; number <= 6; number += 1) {
        electron.webViews.time += 1000;
        opener.onLink = code => Promise.resolve(code === `globalThis.noldovaTakePressedLink?.("${url}", ${number})`);
        opener.inputInPage("mouseDown");
        opener.openWindow(url, origin + "/", "background-tab");
        await Condition.waitAsync(() => WebViewHostTests.requested(WebViewHostTests.windowEvents(window)).length === number);
      }
    }
    if (way === "changed document")
      opener.show(origin + "/next");
    if (way === "controlled")
      await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "1", true);
    await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance: "second" });
    if (way === "list at deadline" || way === "list after deadline")
      electron.webViews.time += way === "list at deadline" ? 60_000 : 60_001;
    await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "2", []);
    if (way === "target previously controlled") {
      await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "2", true);
      await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "2", false);
    }
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const lookup = Promise.withResolvers<readonly string[]>();
    const host = "intranet.example.com";
    const addresses = ["192.168.1.21"];
    session.addresses.set(host, addresses);
    const held = ["changed during lookup", "target controlled", "canceled", "competing", "one minute", "expired"].includes(way);
    if (held)
      session.lookups.set(host, lookup.promise);
    if (way === "competing")
      await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance: "third" });
    const navigateAsync = async (first: boolean, view: string = "2"): Promise<string> => {
      const target = first && way === "changed address" ? url + "/other" : url;
      const source = first && way === "omitted origin" ? undefined : first && way === "changed origin" ? "https://else.example.com" : details["origin"];
      const answer = await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", view, target, first && way === "restored", true, first && way === "keeps asking", false, source,
        first && way === "form" ? "form" : undefined, false, first && way === "missing" ? undefined : press);
      return JsonReader.fromValue(answer).readString("kind");
    };

    if (way === "other workspace") {
      await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance: "other" }, "workspace-2");
      await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "3", []);
      electron.webViews.session("persist:browser.workspace-2").addresses.set(host, addresses);
      Assert.areEqual("Refused", await navigateAsync(true, "3"));
    }
    if (way === "same view")
      Assert.areEqual("Refused", await navigateAsync(true, "1"));
    const first = navigateAsync(true);
    if (held) {
      await Condition.waitAsync(() => session.lookedUp.includes(host));
      if (way === "changed during lookup")
        opener.show(origin + "/next");
      if (way === "target controlled") {
        await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "2", true);
        await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "2", false);
      }
      if (way === "canceled")
        await electron.ipcMain.invoke("desktop:webViewAct", event, "browser", "2", "Stop");
      if (way === "one minute" || way === "expired")
        electron.webViews.time += way === "one minute" ? 60_000 : 60_001;
      session.lookups.delete(host);
      if (way === "competing") {
        await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "3", []);
        Assert.areEqual("Refused", await navigateAsync(false, "3"));
      }
      lookup.resolve(addresses);
    }
    Assert.areEqual(opens || way === "canceled" ? "Started" : "Refused", await first);
    Assert.areEqual(opens, WebViewHostTests.view(electron, 1).contents.calls.includes(`load ${url}`));
    if (way === "keeps asking" || way === "changed address" || way === "omitted origin") {
      await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance: "retry" });
      await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "3", []);
      Assert.areEqual("Refused", await navigateAsync(false, "3"));
    }
    Assert.areEqual("Refused", await navigateAsync(false));
  }

  @TestMethod
  public async sendsAPagesFormFromAnotherViewAsThatPagesRequest(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", WebViewDeclaration.fromJson({ newWindows: true })]]);
    process.localAddressModule = "browser";
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    const url = "http://127.0.0.1:1455/callback";
    const navigateAsync = (view: string, ...options: readonly unknown[]): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewNavigate", MainProcessStartFixture.trustedEvent("linux"), "browser", view, url, false, false, false, false, ...options));
    for (const view of ["1", "2"]) {
      await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance: view });
      await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, view, []);
    }
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const [opener, opened] = [WebViewHostTests.view(electron, 0).contents, WebViewHostTests.view(electron, 1).contents];
    const body = { contentType: "application/x-www-form-urlencoded", data: [{ type: "rawData", bytes: new TextEncoder().encode("code=1") }] };
    opener.openWindow("https://example.com/next", "https://example.com/", "foreground-tab", undefined, body);
    opener.openWindow(url, "https://example.com/", "foreground-tab", undefined, body);
    await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "NewWindowRequested").length === 2);
    const forms = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "NewWindowRequested").map(t => WebViewHostTests.details(t)["form"]);
    session.cookies = [{ name: "own", sameSite: "strict" }, { name: "shared", sameSite: "no_restriction" }];
    const sendAsync = async (id: number): Promise<string> => {
      const request = { id, url, webContentsId: opened.id, resourceType: "mainFrame", method: "POST", requestHeaders: { "Sec-Fetch-Site": "none", Cookie: "own=1; shared=2" } };
      await session.requestAsync(request);
      const headers = Object.entries((await session.answerHeadersAsync(request))?.requestHeaders ?? {});
      return JSON.stringify(Object.fromEntries(headers.filter(([t]) => t in request.requestHeaders)));
    };

    const answers = [await navigateAsync("2", "https://example.com", "unknown"), await navigateAsync("2", "https://example.com", forms[1]), await navigateAsync("2", null, forms[1])];
    const led = await sendAsync(1);
    session.cookies = null;
    await navigateAsync("2", "https://example.com");
    const unread = await sendAsync(2);
    await navigateAsync("2", "https://example.com");
    const plain = { id: 3, url, webContentsId: opened.id, resourceType: "mainFrame" };
    await session.requestAsync(plain);
    const withoutHeaders = await session.answerHeadersAsync(plain);
    await navigateAsync("2");
    const refused = await navigateAsync("2", 1);

    Assert.areEqual("undefined,string", forms.map(t => typeof t).join(","));
    Assert.areEqual(3, answers.filter(t => JsonReader.fromValue(t).readString("kind") === "Started").length);
    Assert.areEqual([`load ${url}`, `load ${url} with application/x-www-form-urlencoded`, `load ${url}`, `load ${url}`, `load ${url}`].join(","), opened.calls.filter(t => t.startsWith(`load ${url}`)).join(","));
    Assert.areEqual(JSON.stringify({ "Sec-Fetch-Site": "cross-site", Cookie: "shared=2" }), led);
    Assert.areEqual(JSON.stringify({ "Sec-Fetch-Site": "cross-site" }), unread);
    Assert.areEqual("false if-unmodified-since", `${withoutHeaders?.cancel} ${Object.keys(withoutHeaders?.requestHeaders ?? {}).join(",")}`);
    Assert.areEqual("Refused", JsonReader.fromValue(refused).readString("kind"));
  }

  @TestMethod
  @TestData("the first one first", 0, 1)
  @TestData("the second one first", 1, 0)
  public async opensEachNewWindowsAddressWithItsOwnLoginOnce(_name: string, first: number, second: number): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", WebViewDeclaration.fromJson({ newWindows: true })]]);
    process.agents = false;
    const fake = new FakeElectron();
    fake.webViews.takesLogins = true;
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, fake, new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    const url = "https://example.com/next";
    const logins = ["first", "second"].map(t => `https://${t}:word@example.com/next`);
    const navigateAsync = (view: string, form: unknown): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewNavigate", MainProcessStartFixture.trustedEvent("linux"), "browser",
      view, url, false, false, false, false, "https://example.com", form));
    for (const view of ["1", "2", "3"]) {
      await WebViewHostTests.openAsync(electron, { ...WebViewHostTests.PANE, instance: view });
      await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, view, []);
    }
    for (const login of logins)
      WebViewHostTests.view(electron, 0).contents.openWindow(url, "https://example.com/", "foreground-tab", undefined, null, login);
    const events = (): readonly unknown[] => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "NewWindowRequested").map(t => WebViewHostTests.details(t)["form"]);
    await Condition.waitAsync(() => events().length === 2);
    const forms = events();

    await Promise.all([first, second].map(t => navigateAsync(String(t + 2), forms[t])));
    const loads = [1, 2].map(t => WebViewHostTests.view(electron, t).contents.calls.filter(u => u.startsWith("load https:")).join());
    await navigateAsync("2", forms[1]);

    Assert.areEqual(logins.map(t => `load ${t}`).join("|"), loads.join("|"));
    Assert.areEqual(`load ${url}`, WebViewHostTests.view(electron, 1).contents.calls.at(-1));
    Assert.isFalse(JSON.stringify(WebViewHostTests.windowEvents(window)).includes("word"));
  }

  @TestMethod
  public async navigatesOnlyToAnAllowedOriginWhoseNameResolvesToAddressesTheCheckAllowsOrToNone(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const view = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.215.14", "2606:2800:21f:cb07:6820:80da:af6b:8b2c"]);
    session.addresses.set("a.example.org", ["10.0.0.5"]);

    const beforeOrigins = await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/");
    const set = await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED, "https://93.184.215.14"]);
    const answers = [
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/docs"),
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://93.184.215.14/"),
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://a.example.org/"),
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://b.example.org/"),
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.net/"),
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "about:blank"),
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", 7),
      await electron.ipcMain.invoke("desktop:webViewNavigate", event, "notes", "1", "https://example.com/")
    ];
    const byRuntime = await this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "https://example.com/runtime");

    Assert.areEqual(JSON.stringify({ kind: "Refused", origin: "https://example.com" }), JSON.stringify(beforeOrigins));
    Assert.areEqual(JSON.stringify({ call: this.calls - 1 }), JSON.stringify(set));
    Assert.areEqual(JSON.stringify([
      { kind: "Started" },
      { kind: "Started" },
      { kind: "Refused", origin: "https://a.example.org", isUnreachable: true },
      { kind: "Started" },
      { kind: "Refused", origin: "https://example.net" },
      { kind: "Started" },
      null,
      null
    ]), JSON.stringify(answers));
    Assert.areEqual(JSON.stringify({ call: this.calls, value: { kind: "Started" } }), JSON.stringify(byRuntime));
    Assert.areEqual("load https://example.com/docs,load https://93.184.215.14/,load https://b.example.org/,load about:blank,load https://example.com/runtime", view.contents.calls.join(","));
  }

  @TestMethod
  public async returnsEveryViewToItsListOnDisconnectEvenWhenStoppingOneThrows(): Promise<void> {
    const first = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(first, new FakeRuntimeConnection());
    const [electron, process] = await WebViewHostTests.startWithAsync(launcher);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.216.34"]);
    const request = (id: number): Promise<boolean> => session.requestAsync({
      id, url: "https://example.com/", webContentsId: WebViewHostTests.view(electron, id - 1).contents.id, resourceType: "mainFrame"
    });
    for (const id of [1, 2]) {
      await this.commandAsync(launcher, first, WebViewAction.SetPublicNavigation, String(id), []);
      Assert.isTrue(await request(id));
    }
    const contents = WebViewHostTests.view(electron, 0).contents;
    contents.loading = true;
    contents.stop = () => { throw new Error("stop failed"); };

    launcher.listener?.onDisconnected(null);

    Assert.isFalse(await request(1));
    Assert.isFalse(await request(2));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Web view 1 returned to its site list").length);
  }

  @TestMethod
  public async forgetsOnlyThePublicRequestThatEndedWithoutHeaders(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.216.34"]);
    const webContentsId = WebViewHostTests.view(electron, 0).contents.id;
    const first = { id: 1, url: "https://example.com/", webContentsId, resourceType: "mainFrame" };
    const second = { ...first, id: 2 };
    await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "1", []);
    Assert.isTrue(await session.requestAsync(first));
    Assert.isTrue(await session.requestAsync(second));

    session.endRequest(webContentsId, first.id);
    session.endRequest(-1, second.id);

    Assert.isFalse(await session.receiveAsync(first));
    Assert.isTrue(await session.receiveAsync(second));
  }

  @TestMethod
  @TestData(true, 2)
  @TestData(false, 1)
  public async loadsADroppedAddressOnceMoreWhileTheOlderPageLoadsOnlyWhenItsSessionSaysTheEngineBlockedIt(isBlocked: boolean, loads: number): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.216.34"]);
    const { contents } = WebViewHostTests.view(electron, 0);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED]);
    await this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "https://example.com/a");
    contents.loading = true;
    Assert.isTrue(await session.requestAsync({ id: 1, url: "https://example.com/a", webContentsId: contents.id, resourceType: "mainFrame" }));
    await this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "https://example.com/b");
    Assert.isTrue(await session.requestAsync({ id: 2, url: "https://example.com/b", webContentsId: contents.id, resourceType: "mainFrame" }));
    contents.show("https://example.com/a");

    if (isBlocked)
      session.endRequest(contents.id, 2, false, true);
    else
      session.endRequest(contents.id, 2, false);

    Assert.areEqual(loads, contents.calls.filter(t => t === "load https://example.com/b").length);
  }

  @TestMethod
  public async endsOnlyTheWaitOfTheViewWhoseRequestEndedWithoutAContentsId(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ filter: { requests: true } }) });
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.216.34"]);
    connection.answers.set("desktop.webViewFilterRequests", Response.success("r", ["Allow"]));
    const pages = [1, 2].map(t => WebViewHostTests.view(electron, t - 1).contents);
    for (const [index, contents] of pages.entries()) {
      await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, `${index + 1}`, [...WebViewHostTests.ALLOWED]);
      contents.show("https://example.com/");
      contents.loading = true;
      const load = { id: index + 1, url: `https://example.com/${index + 1}`, webContentsId: contents.id, resourceType: "mainFrame", statusCode: 200 };
      Assert.isTrue(await session.requestAsync(load) && await session.receiveAsync(load));
    }
    const readAsked = (): string => connection.payloads.filter((_, i) => connection.calls[i] === "desktop.webViewFilterRequests")
      .flatMap(t => Array.isArray(t) ? t.map(u => WebViewHostTests.json(u)) : []).map(t => `${String(t["url"])} ${String(t["pageOrigin"])}`).join(",");
    const held = pages.map((t, i) => session.requestAsync({ id: i + 11, url: `https://example.com/${i + 1}.png`, webContentsId: t.id, resourceType: "image" }));

    session.endRequest(undefined, 1);
    electron.webViews.clock.advance(10_000);
    await Condition.waitAsync(() => !String.isNullOrWhitespace(readAsked()));
    const first = readAsked();
    pages[1]?.show("https://example.com/2");

    Assert.areEqual("true,true", (await Promise.all(held)).join(","));
    Assert.areEqual("https://example.com/1.png null", first);
    Assert.areEqual("https://example.com/1.png null,https://example.com/2.png https://example.com", readAsked());
  }

  @TestMethod
  public async appliesPublicNavigationToOneViewOnlyAndRestrictsItAfterAnInvalidChange(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.216.34"]);
    const request = (id: number): Promise<boolean> => session.requestAsync({
      id, url: "https://example.com/", webContentsId: WebViewHostTests.view(electron, id - 1).contents.id, resourceType: "mainFrame"
    });

    await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "1", []);
    Assert.isTrue(await request(1));
    Assert.isFalse(await request(2));
    const answer = await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com/path"]);

    Assert.areEqual(JSON.stringify({ call: this.calls, failure: { kind: "NotAllowed" } }), JSON.stringify(answer));
    Assert.isFalse(await request(1));
  }

  @TestMethod
  @TestData("lookup")
  @TestData("completed")
  @TestData("headers")
  @TestData("held headers")
  @TestData("unrelated")
  public async withdrawsASecondSiteInEveryViewThatUsedIt(stage: string): Promise<void> {
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.DECLARATION, "browser");
    const first = await harness.openAsync(null);
    const second = await harness.openAsync(null, undefined, undefined, false, null, false, false, { name: "browser.pane", instance: "second" });
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const origin = "https://intranet.example.com";
    const reports = "https://reports.example.com";
    const url = origin + "/home";
    const ip = "192.168.1.21";
    const peer = "192.168.1.22";
    session.addresses.set("intranet.example.com", [ip]);
    session.addresses.set("reports.example.com", [peer]);
    const replace = (view: string, networkSites: string[]): WebViewCommand =>
      new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, view, { origins: [origin, reports], networkSites });
    for (const view of ["1", "2"])
      Assert.isNull((await harness.host.commandAsync(replace(view, [origin, reports]))).failure);
    const load = await harness.host.commandAsync(new WebViewCommand(2, "browser", WebViewAction.Navigate, "2", url));
    Assert.areEqual("Started", JsonReader.fromValue(load.value).readString("kind"));
    const page = { id: 1, url, webContentsId: second.contents.id, resourceType: "mainFrame" };
    Assert.isTrue(await session.requestAsync(page));
    Assert.isTrue(await session.receiveAsync({ ...page, ip, statusCode: 200 }));
    second.contents.show(url);
    const part = { ...page, id: 2, url: reports + "/report", resourceType: "xhr", initiatorOrigin: origin, frame: new FakeWebViewFrame(1, origin) };
    const lookup = Promise.withResolvers<readonly string[]>();
    if (stage === "lookup")
      session.lookups.set("reports.example.com", lookup.promise);
    const pending = stage === "lookup" ? session.requestAsync(part) : null;
    if (stage === "lookup")
      await Condition.waitAsync(() => session.lookedUp.includes("reports.example.com"));
    if (stage === "completed" || stage === "headers" || stage === "held headers")
      Assert.isTrue(await session.requestAsync(part));
    const before = session.lookedUp.length;
    if (stage === "held headers")
      session.lookups.set("reports.example.com", lookup.promise);
    const headers = stage === "held headers" ? session.sendHeadersAsync({ ...part, requestHeaders: {} }) : null;
    if (!Object.isNull(headers))
      await Condition.waitAsync(() => session.lookedUp.length > before);
    if (stage === "completed") {
      Assert.isTrue(await session.sendHeadersAsync({ ...part, requestHeaders: {} }));
      Assert.isTrue(await session.receiveAsync({ ...part, ip: peer, statusCode: 200 }));
      session.endRequest(second.contents.id, part.id);
    }

    Assert.isNull((await harness.host.commandAsync(replace("1", [origin]))).failure);
    Assert.isFalse(first.contents.calls.includes("load about:blank"));
    Assert.areEqual(stage !== "unrelated", second.contents.calls.includes("load about:blank"));
    Assert.isNull((await harness.host.commandAsync(replace("2", [origin, reports]))).failure);
    lookup.resolve([peer]);
    if (!Object.isNull(pending))
      Assert.isFalse(await pending);
    if (stage === "headers" || !Object.isNull(headers)) {
      const sent = await (headers ?? session.sendHeadersAsync({ ...part, requestHeaders: {} }));
      session.endRequest(second.contents.id, part.id, true);
      Assert.isFalse(sent);
    }
  }

  @TestMethod
  public async refusesToConfirmWithdrawalWhenTheSessionCannotCloseConnections(): Promise<void> {
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.DECLARATION, "browser");
    await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const site = "https://intranet.example.com";
    const grant = { origins: [site], networkSites: [site] };
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, "1", grant));
    Object.defineProperty(session, "closeConnectionsAsync", { value: undefined });

    const answer = await harness.host.commandAsync(new WebViewCommand(2, "browser", WebViewAction.SetAllowedOrigins, "1", []));

    Assert.areEqual(WebViewFailureKind.Unavailable, answer.failure?.kind);
  }

  @TestMethod
  @TestData("none")
  @TestData("connection")
  @TestData("document")
  @TestData("both")
  @TestData("disconnect")
  @TestData("disconnect while stopping fails")
  public async withdrawsANetworkSiteFromOtherViewsBeforeAnsweringAndRetriesAFailedClose(failure: string): Promise<void> {
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.DECLARATION, "browser");
    const first = await harness.openAsync(null);
    const second = await harness.openAsync(null, undefined, undefined, false, null, false, false, { name: "browser.pane", instance: "second" });
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const origin = "https://intranet.example.com";
    const url = origin + "/report";
    const ip = "192.168.1.21";
    session.addresses.set("intranet.example.com", [ip]);
    const grant = { origins: [origin], networkSites: [origin] };
    for (const view of ["1", "2"])
      await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, view, grant));
    const navigate = new WebViewCommand(2, "browser", WebViewAction.Navigate, "2", url);
    const load = await harness.host.commandAsync(navigate);
    Assert.areEqual("Started", JsonReader.fromValue(load.value).readString("kind"));
    const page = { id: 1, url, webContentsId: second.contents.id, resourceType: "mainFrame" };
    Assert.isTrue(await session.requestAsync(page));
    Assert.isTrue(await session.receiveAsync({ ...page, ip, statusCode: 200 }));
    second.contents.show(url);
    if (failure === "disconnect while stopping fails") {
      second.contents.stop = () => { throw new Error("stop failed"); };
      harness.host.revokePublicNavigation();
      await setImmediate();
      Assert.isTrue(harness.logs.some(t => t.includes("stop failed")));
      Assert.isFalse(await session.requestAsync({ ...page, id: 2 }));
      return;
    }
    if (failure === "disconnect") {
      harness.host.revokePublicNavigation();
      await setImmediate();
      Assert.isTrue(second.contents.calls.includes("load about:blank"));
      Assert.areEqual(1, session.connectionCloses);
      return;
    }
    const held = Promise.withResolvers<void>();
    session.clearHold = held.promise;
    if (failure === "connection" || failure === "both")
      session.clearFailure = new ProfileNotClearedException();
    if (failure === "document" || failure === "both")
      second.contents.loadFailure = new Error("The page did not leave.");
    const remove = new WebViewCommand(3, "browser", WebViewAction.SetAllowedOrigins, "1", [origin]);

    let isAnswered = false;
    const withdrawing = harness.host.commandAsync(remove).finally(() => {
      isAnswered = true;
    });
    await Condition.waitAsync(() => session.connectionCloses === 1 || isAnswered);
    const isEarly = isAnswered;
    const refused = await harness.host.commandAsync(navigate);
    const alsoRemoving = harness.host.commandAsync(new WebViewCommand(4, "browser", WebViewAction.SetAllowedOrigins, "2", [origin]));
    const restoring = harness.host.commandAsync(new WebViewCommand(5, "browser", WebViewAction.SetAllowedOrigins, "1", grant));
    held.resolve();
    const result = await withdrawing;
    session.clearFailure = null;
    second.contents.loadFailure = null;

    Assert.isFalse(isEarly);
    Assert.isTrue(JsonReader.fromValue(refused.value).readBoolean("isOnNetwork"));
    for (const answer of [result, await alsoRemoving])
      Assert.areEqual(failure === "none" ? null : WebViewFailureKind.Unavailable, answer.failure?.kind ?? null);
    Assert.areEqual(WebViewFailureKind.Unavailable, (await restoring).failure?.kind);
    Assert.isNull((await harness.host.commandAsync(remove)).failure);
    Assert.areEqual(failure === "none" ? 1 : 2, session.connectionCloses);
    Assert.areEqual(failure === "document" || failure === "both" ? 2 : 1, second.contents.calls.filter(t => t === "load about:blank").length);
    Assert.isFalse(first.contents.calls.includes("load about:blank"));
    Assert.isTrue(JsonReader.fromValue((await harness.host.commandAsync(navigate)).value).readBoolean("isOnNetwork"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async finishesBothWithdrawalsWhenAnotherViewRemovesADifferentSiteDuringCleanup(failsFirst: boolean): Promise<void> {
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.DECLARATION, "browser");
    await harness.openAsync(null);
    await harness.openAsync(null, undefined, undefined, false, null, false, false, { name: "browser.pane", instance: "second" });
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const sites = ["https://intranet.example.com", "https://mail.example.com"];
    const replace = (call: number, view: string, networkSites: string[]): WebViewCommand =>
      new WebViewCommand(call, "browser", WebViewAction.SetAllowedOrigins, view, { origins: sites, networkSites });
    for (const view of ["1", "2"])
      Assert.isNull((await harness.host.commandAsync(replace(1, view, sites))).failure);
    const held = Promise.withResolvers<void>();
    session.clearHold = held.promise;

    const first = harness.host.commandAsync(replace(2, "1", sites.slice(1)));
    await Condition.waitAsync(() => session.connectionCloses === 1);
    session.clearHold = Promise.resolve();
    const second = harness.host.commandAsync(replace(3, "2", []));
    await Condition.waitAsync(() => session.connectionCloses === 2);
    if (failsFirst)
      held.reject(new ProfileNotClearedException());
    else
      held.resolve();

    for (const answer of await Promise.all([first, second]))
      Assert.areEqual(failsFirst ? WebViewFailureKind.Unavailable : null, answer.failure?.kind ?? null);
    Assert.isNull((await harness.host.commandAsync(replace(4, "1", []))).failure);
    Assert.areEqual(failsFirst ? 3 : 2, session.connectionCloses);
  }

  @TestMethod
  @TestData("direct")
  @TestData("unknown route")
  @TestData("proxy")
  @TestData("public")
  @TestData("loopback")
  @TestData("changed peer")
  @TestData("pending")
  @TestData("already approved")
  public async requiresAnIndependentTabForControlOfAPersonalNetworkPage(way: string): Promise<void> {
    await using harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.DECLARATION, "browser");
    const view = await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const origin = "https://intranet.example.com:8443";
    const ip = "192.168.1.21";
    const page = { id: 1, url: origin + "/report", webContentsId: view.contents.id, resourceType: "mainFrame" };
    session.addresses.set("intranet.example.com", [ip]);
    const policy = { origins: [origin], networkSites: [origin] };
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPublicNavigation, "1", way === "already approved" ? policy : []));
    await harness.host.navigateAsync(1, "browser", "1", page.url, false, true, false, true);
    Assert.isTrue(await session.requestAsync(page));
    if (way !== "pending") {
      Assert.isTrue(await session.receiveAsync({ ...page, ip, statusCode: 200 }));
      view.contents.show(page.url);
    }
    const take = new WebViewCommand(2, "browser", WebViewAction.SetControlled, "1", true);

    if (way === "unknown route")
      session.proxies.set("intranet.example.com", new Error("No route"));
    if (way === "proxy")
      session.proxies.set("intranet.example.com", "PROXY proxy.example.com:8080");
    if (way === "public" || way === "loopback")
      session.addresses.set("intranet.example.com", [way === "public" ? "93.184.216.34" : "127.0.0.1"]);
    if (way === "changed peer")
      session.addresses.set("intranet.example.com", ["192.168.1.22"]);
    const before = session.freshLookups.length;
    const refused = await harness.host.commandAsync(take);

    Assert.areEqual(before, session.freshLookups.length);
    Assert.areEqual('{"kind":"NetworkReopenRequired"}', JSON.stringify(refused.failure?.toJson()));
    await harness.host.commandAsync(new WebViewCommand(3, "browser", WebViewAction.SetAllowedOrigins, "1", policy));
    const second = await harness.host.commandAsync(take);
    const read = await harness.host.commandAsync(new WebViewCommand(4, "browser", WebViewAction.Send, "1", {
      method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 1000
    }));

    Assert.areEqual('{"kind":"NetworkReopenRequired"}', JSON.stringify(second.failure?.toJson()));
    Assert.areEqual(WebViewFailureKind.NotAllowed, read.failure?.kind);
    await harness.host.navigateAsync(1, "browser", "1", "about:blank");
    Assert.areEqual(WebViewFailureKind.NetworkReopenRequired, (await harness.host.commandAsync(take)).failure?.kind);
    view.contents.show("about:blank");
    Assert.isNull((await harness.host.commandAsync(take)).failure);
  }

  @TestMethod
  @TestData("https://*.example.com")
  @TestData("https://internal.example.com/")
  @TestData("https://internal.example.com:443")
  @TestData("https://in*ternal.example.com")
  public async clearsBothListsWhenANetworkSiteIsNotAnExactOrigin(site: string): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.216.34"]);
    const webContentsId = WebViewHostTests.view(electron, 0).contents.id;
    const request = (id: number): Promise<boolean> => session.requestAsync({ id, url: "https://example.com/", webContentsId, resourceType: "mainFrame" });
    const origins = ["https://example.com"];
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", { origins, networkSites: ["https://internal.example.com"] });
    Assert.isTrue(await request(1));

    const answer = await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "1", { origins, networkSites: [site] });

    Assert.areEqual(JSON.stringify({ call: this.calls, failure: { kind: "NotAllowed" } }), JSON.stringify(answer));
    Assert.isFalse(await request(2));
  }

  @TestMethod
  public async rejectsAMalformedListAndClearsTheOldListUntilAValidOneArrives(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.216.34"]);
    const webContentsId = WebViewHostTests.view(electron, 0).contents.id;
    const request = (id: number): Promise<boolean> => session.requestAsync({ id, url: "https://example.com/", webContentsId, resourceType: "mainFrame" });
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    Assert.isTrue(await request(1));

    const answer = await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com/path"]);

    Assert.areEqual(JSON.stringify({ call: this.calls, failure: { kind: "NotAllowed" } }), JSON.stringify(answer));
    Assert.isFalse(await request(2));
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    Assert.isTrue(await request(3));
  }

  @TestMethod
  public async movesThroughTheHistoryReloadsAndStopsOrAnswersThatThereIsNoHistory(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const view = WebViewHostTests.view(electron, 0);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);

    const act = async (action: string): Promise<unknown> => electron.ipcMain.invoke("desktop:webViewAct", event, "browser", "1", action);
    const empty = [await act("Back"), await act("Forward"), await act("Reload"), await act("Stop"), await act("open")];
    view.contents.show("https://example.com/a");
    view.contents.show("https://example.net/b");
    view.contents.show("https://example.com/c");
    view.contents.index = 1;
    view.contents.url = "https://example.net/b";
    view.contents.loading = true;
    const moved = [await act("Back"), await act("Forward"), await act("Reload"), await act("Stop")];
    view.contents.index = 2;
    view.contents.url = "https://example.com/c";
    const fromLast = [await act("Back"), await act("Reload")];
    const byRuntime = await this.commandAsync(launcher, connection, WebViewAction.Forward, "1");

    Assert.areEqual(JSON.stringify([{ kind: "NoHistory" }, { kind: "NoHistory" }, { kind: "NoHistory" }, { kind: "NoHistory" }, null]), JSON.stringify(empty));
    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }, { kind: "Refused", origin: "https://example.net" }, { kind: "Started" }]), JSON.stringify(moved));
    Assert.areEqual(JSON.stringify([{ kind: "Refused", origin: "https://example.net" }, { kind: "Started" }]), JSON.stringify(fromLast));
    Assert.areEqual(JSON.stringify({ call: this.calls, value: { kind: "NoHistory" } }), JSON.stringify(byRuntime));
    Assert.areEqual("back,forward,stop,reload", view.contents.calls.join(","));
  }

  @TestMethod
  public async answersAReloadAndAStepBackToAnAllowedSiteThatCannotBeReachedAsUnreachable(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const view = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.215.14"]);
    session.addresses.set("example.net", ["127.0.0.1"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com", "https://example.net"]);
    view.contents.show("https://example.net/a");
    view.contents.show("https://example.com/b");

    const back = await electron.ipcMain.invoke("desktop:webViewAct", event, "browser", "1", "Back");
    view.contents.index = 0;
    view.contents.url = "https://example.net/a";
    const reload = await electron.ipcMain.invoke("desktop:webViewAct", event, "browser", "1", "Reload");

    const refused = { kind: "Refused", origin: "https://example.net", isUnreachable: true };
    Assert.areEqual(JSON.stringify([refused, refused]), JSON.stringify([back, reload]));
    Assert.areEqual("", view.contents.calls.join(","));
  }

  @TestMethod
  public async asksThePageWhetherItRespondsOnlyForALoadOfTheWindow(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    contents.show("https://example.com/a");

    await this.commandAsync(launcher, connection, WebViewAction.Reload, "1");
    await this.commandAsync(launcher, connection, WebViewAction.Navigate, "1", "https://example.com/b");
    await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/b", false, false);
    const asks = [contents.asks];
    await electron.ipcMain.invoke("desktop:webViewAct", event, "browser", "1", "Reload");
    asks.push(contents.asks);
    await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/b", false, true);
    asks.push(contents.asks);

    Assert.areEqual("0,1,2", asks.join(","));
    Assert.areEqual(5, contents.calls.length);
  }

  @TestMethod
  public async checksEveryRequestOfTheProfileAndReportsARefusedPage(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contentsId = WebViewHostTests.view(electron, 0).contents.id;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED]);
    for (const host of ["example.com", "cdn.example.net", "a.example.org"])
      session.addresses.set(host, ["93.184.215.14"]);

    const passes = [
      await session.requestAsync({ id: 1, url: "https://example.com/", webContentsId: contentsId, resourceType: "mainFrame" }),
      await session.requestAsync({ id: 2, url: "https://cdn.example.net/app.js", webContentsId: contentsId, resourceType: "script" }),
      await session.requestAsync({ id: 3, url: "https://a.example.org/frame", webContentsId: contentsId, resourceType: "subFrame" }),
      await session.requestAsync({ id: 4, url: "https://example.net/", webContentsId: contentsId, resourceType: "mainFrame" }),
      await session.requestAsync({ id: 5, url: "https://example.net/frame", webContentsId: contentsId, resourceType: "subFrame" }),
      await session.requestAsync({ id: 6, url: "http://192.168.1.1/a.png", webContentsId: contentsId, resourceType: "image" }),
      await session.requestAsync({ id: 7, url: "https://example.com/", resourceType: "mainFrame" }),
      await session.requestAsync({ id: 8, url: "https://example.com/", webContentsId: 999, resourceType: "mainFrame" }),
      await session.sendHeadersAsync({ id: 9, url: "https://example.com/sw.js", webContentsId: contentsId, resourceType: "script", requestHeaders: { "Service-Worker": "script" } }),
      await session.sendHeadersAsync({ id: 10, url: "https://example.com/a.js", webContentsId: contentsId, resourceType: "script", requestHeaders: {} })
    ];

    Assert.areEqual("true,true,true,false,false,false,false,false,false,true", passes.join(","));
    Assert.areEqual(JSON.stringify([{ module: "browser", view: "1", kind: "NavigationRefused", details: { address: "https://example.net/", origin: "https://example.net", isRedirect: false, fromPress: false } }]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "NavigationRefused")));
  }

  @TestMethod
  public async refusesTheCodeOfAServiceWorkerAndWouldAnswerItOnlyWithItsPolicyUntilTheRequestEnds(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const contentsId = WebViewHostTests.view(electron, 0).contents.id;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED]);
    session.addresses.set("example.com", ["93.184.215.14"]);
    const request = { id: 9, url: "https://example.com/sw.js", webContentsId: contentsId, resourceType: "script", requestHeaders: { "Service-Worker": "script" } };
    const readPolicyAsync = async (): Promise<string> => JSON.stringify((await session.answerResponseAsync(request)).responseHeaders ?? null);

    await session.requestAsync(request);
    const isSent = await session.sendHeadersAsync(request);
    const during = await readPolicyAsync();
    session.endRequest(contentsId, 9);
    await session.requestAsync(request);
    const after = await readPolicyAsync();

    Assert.isFalse(isSent);
    Assert.areEqual(JSON.stringify({ "content-security-policy": ["connect-src http: https: data: blob:"] }), during);
    Assert.areEqual("null", after);
  }

  @TestMethod
  public async judgesARequestThatNamesNoPageByEveryPageThatShowsTheOriginThatAsked(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ privacy: { settings: true } }) });
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-2");
    const [first, second, elsewhere] = [0, 1, 2].map(t => WebViewHostTests.view(electron, t).contents);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    session.addresses.set("example.com", ["93.184.215.14"]);
    const allowed = [...WebViewHostTests.ALLOWED, "http://192.168.1.1"];
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", allowed);
    first?.show("https://example.com/");
    second?.show("https://example.com/");
    elsewhere?.show("https://example.net/");
    const request = { url: "http://192.168.1.1/data.json", resourceType: "xhr", initiatorOrigin: "https://example.com" };
    const ask = (id: number, initiatorOrigin: string = request.initiatorOrigin): Promise<boolean> => session.requestAsync({ ...request, id, initiatorOrigin });
    const answered = { ...request, id: 3, statusCode: 200, ip: "192.168.1.1", responseHeaders: { "Set-Cookie": ["a=1"], "Vary": ["Origin"] } };

    const disagree = await ask(1);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "2", allowed);
    const agree = await ask(3);
    const open = await session.answerResponseAsync(answered);
    session.redirect({ id: 3, url: request.url, redirectURL: "https://example.com/data.json" });
    const forwarded = await session.requestAsync({ ...request, id: 3, url: "https://example.com/data.json" });
    const reached = await session.receiveAsync({ ...answered, url: "https://example.com/data.json", ip: "127.0.0.1" });
    await this.commandAsync(launcher, connection, WebViewAction.SetPrivacy, null, { profileKey: "workspace-1", privacy: new WebViewPrivacy(WebViewThirdPartyCookies.Block).toJson() });
    const sent = await session.answerHeadersAsync({ ...request, id: 4, requestHeaders: { Cookie: "a=1" } });
    await ask(4);
    const kept = await session.answerResponseAsync({ ...answered, id: 4 });
    session.endRequest(undefined, 4);
    const ended = await session.answerResponseAsync({ ...answered, id: 4 });
    const others = [await ask(5, "https://example.net"), await ask(6, "https://nowhere.example")];
    await ask(7);
    first?.show("https://example.net/");
    second?.show("https://example.net/");
    const left = await session.answerHeadersAsync({ ...request, id: 7, requestHeaders: { Cookie: "a=1" } });

    Assert.areEqual(JSON.stringify({ cancel: true }), JSON.stringify(left));
    Assert.areEqual("false,true,true,false,false,false", [disagree, agree, forwarded, reached, ...others].join(","));
    Assert.areEqual(JSON.stringify({ cancel: false }), JSON.stringify(open));
    Assert.areEqual("false,if-unmodified-since", [sent?.cancel, ...Object.keys(sent?.requestHeaders ?? {})].join(","));
    Assert.areEqual(JSON.stringify({ cancel: false, responseHeaders: { Vary: ["Origin"] } }), JSON.stringify(kept));
    Assert.areEqual(JSON.stringify({ cancel: true }), JSON.stringify(ended));
  }

  @TestMethod
  public async asksTheModulesFilterOnlyAboutRequestsItsOwnChecksAllowAndOnlyWhileTheViewIsFiltered(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ filter: { requests: true, inject: true } });
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: declaration });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED]);
    for (const host of ["example.com", "cdn.example.net"])
      session.addresses.set(host, ["93.184.215.14"]);
    connection.answers.set("desktop.webViewFilterRequests", Response.success("r", ["Block"]));
    connection.answers.set("desktop.webViewInjectRequest", Response.success("r", { styles: ".ad {}" }));
    const requestAsync = (url: string, resourceType: string): Promise<boolean> => session.requestAsync({ id: 1, url, webContentsId: contents.id, resourceType });

    const page = await requestAsync("https://example.com/", "mainFrame") && await session.receiveAsync({ id: 1, url: "https://example.com/", webContentsId: contents.id, resourceType: "mainFrame", statusCode: 200 });
    contents.show("https://example.com/");
    const blocked = [await requestAsync("https://cdn.example.net/ad.js", "script"), await requestAsync("https://example.com/frame", "subFrame")];
    const refused = [await requestAsync("http://192.168.1.1/a.png", "image"), await requestAsync("https://example.net/", "mainFrame")];
    const asked = connection.calls.filter(t => t === "desktop.webViewFilterRequests" || t === "desktop.webViewInjectRequest");
    const off = await this.commandAsync(launcher, connection, WebViewAction.SetFiltered, "1", false);
    const unfiltered = [await requestAsync("https://example.com/", "mainFrame"), await requestAsync("https://cdn.example.net/ad.js", "script")];
    const after = connection.calls.filter(t => t === "desktop.webViewFilterRequests" || t === "desktop.webViewInjectRequest");

    Assert.isTrue(page);
    Assert.areEqual("false,false|false,false|true,true", [blocked, refused, unfiltered].map(t => t.join(",")).join("|"));
    Assert.areEqual("desktop.webViewInjectRequest,desktop.webViewFilterRequests,desktop.webViewFilterRequests", asked.join(","));
    Assert.areEqual(asked.length, after.length);
    Assert.areEqual(".ad {}", contents.styles.join("|"));
    Assert.areEqual(JSON.stringify({ call: this.calls, value: null }), JSON.stringify({ call: this.calls, value: off["value"] ?? null }));
    Assert.areEqual("https://example.net/", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "NavigationRefused" || t["kind"] === "FrameNavigationRefused").map(t => WebViewHostTests.details(t)["address"]).join(","));
  }

  @TestMethod
  public async refusesToFilterAViewOfAModuleThatDeclaresNoFilter(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);

    const answer = await this.commandAsync(launcher, connection, WebViewAction.SetFiltered, "1", true);

    Assert.areEqual(JSON.stringify({ kind: "NotAllowed" }), JSON.stringify(answer["failure"]));
  }

  @TestMethod
  public async dropsAPreviousIconOnlyWhenTheMainFrameCommitsAnErrorPage(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const origin = "https://example.com";
    const icon = `${origin}/first.png`;
    const failed = "https://example.org/";
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [origin]);
    session.addresses.set("example.com", ["93.184.215.14"]);
    session.icons.set(icon, new Uint8Array([1]));
    const held = Promise.withResolvers<void>();
    session.iconHolds.push(held.promise);
    contents.show(`${origin}/first`);
    contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
    contents.emit("page-favicon-updated", {}, [icon]);
    await Condition.waitAsync(() => session.iconSignals.length === 1);

    contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", failed, true);
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", failed, false);
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", failed, true);
    Assert.areEqual(false, session.iconSignals[0]?.aborted);
    const before = WebViewHostTests.windowEvents(window).length;
    contents.url = failed;
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", failed, true);
    held.resolve();
    Assert.isTrue(session.iconSignals[0]?.aborted === true);
    await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).some(t => t["kind"] === "Favicon"));
    const events = WebViewHostTests.windowEvents(window).slice(before);
    Assert.areEqual("State,LoadFailed,Favicon", events.map(t => t["kind"]).join());
    Assert.areEqual(failed, events.map(t => WebViewHostTests.details(t)["address"])[0]);
    Assert.areEqual("[null]", JSON.stringify(events.filter(t => t["kind"] === "Favicon").map(t => WebViewHostTests.details(t)["image"])));
  }

  @TestMethod
  public async recoversTheCommittedDocumentsIconOnceWhenNavigationCancelsTheReportedIcon(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const origin = "https://example.com";
    const first = `${origin}/first.png`;
    const current = `${origin}/current.png`;
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [origin]);
    session.addresses.set("example.com", ["93.184.215.14"]);
    session.icons.set(first, new Uint8Array([1]));
    session.icons.set(current, new Uint8Array([2]));
    const held = Promise.withResolvers<void>();
    session.iconHolds.push(held.promise);
    contents.show(`${origin}/first`);
    contents.emit("page-favicon-updated", {}, [first]);
    await Condition.waitAsync(() => session.iconSignals.length === 1);

    contents.show(`${origin}/next`);
    held.resolve();
    const links = Promise.withResolvers<unknown>();
    contents.onIsolated = () => links.promise;
    contents.emit("did-stop-loading");
    contents.emit("did-stop-loading");
    Assert.isTrue(session.iconSignals[0]?.aborted === true);
    Assert.areEqual(1, contents.isolated.length);
    contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
    links.resolve([current]);
    await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).some(t => t["kind"] === "Favicon"));
    contents.emit("did-stop-loading");

    Assert.areEqual([first, current].join(), session.iconDispatches.join());
    Assert.areEqual(2, contents.isolated.length);
    const images = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Favicon").map(t => WebViewHostTests.details(t)["image"]);
    Assert.areEqual(`data:image/png;base64,${WebViewHostTests.PNG}`, images.join());
  }

  @TestMethod
  public async reportsNoIconAfterThePageCrashedWhileItsIconWasRead(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    const links = Promise.withResolvers<unknown>();
    contents.onIsolated = () => links.promise;
    contents.show("https://example.com/first");
    contents.emit("did-stop-loading");
    Assert.areEqual(1, contents.isolated.length);

    contents.emit("render-process-gone", {}, { reason: "crashed" });
    links.reject(new Error("The page crashed."));
    await setImmediate();

    const kinds = WebViewHostTests.windowEvents(window).map(t => t["kind"]);
    Assert.areEqual("Crashed", kinds.at(-1));
    Assert.isFalse(kinds.includes("Favicon"));
  }

  @TestMethod
  public async showsAnIconFromASecondPublicHostWithoutAllowingNavigationToIt(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    const icon = "https://assets.example.net/site.png";
    const fallback = "https://example.com/favicon.ico";
    session.addresses.set("assets.example.net", ["93.184.215.15"]);
    session.addresses.set("example.com", ["93.184.215.14"]);
    session.iconAddresses.set(icon, "10.0.0.1");
    session.icons.set(icon, new Uint8Array([1, 2, 3]));
    session.icons.set(fallback, new Uint8Array([4, 5, 6]));
    contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
    contents.show("https://example.com/", "Example");
    const icons = (): readonly unknown[] => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Favicon").map(t => WebViewHostTests.details(t)["image"]);

    const held = Promise.withResolvers<void>();
    session.iconHolds.push(held.promise);
    contents.emit("page-favicon-updated", {}, [icon, fallback]);
    await Condition.waitAsync(() => session.pinnedIconReads.length === 1);
    const main = await session.requestAsync({ id: 3, url: icon, resourceType: "mainFrame" });
    const frame = await session.requestAsync({ id: 4, url: icon, resourceType: "subFrame" });
    const other = await session.requestAsync({ id: 5, url: icon, resourceType: "other" });
    held.resolve();
    await Condition.waitAsync(() => icons().length === 1);

    Assert.areEqual("false,false,false", [main, frame, other].join(","));
    Assert.areEqual(`${icon} 93.184.215.15`, session.pinnedIconReads.join(","));
    Assert.areEqual(0, session.iconDispatches.length);
    Assert.areEqual(`data:image/png;base64,${WebViewHostTests.PNG}`, icons()[0]);
    Assert.isFalse(await session.requestAsync({ id: 1, url: icon, webContentsId: contents.id, resourceType: "mainFrame" }));
    Assert.isFalse(await session.requestAsync({ id: 2, url: icon, resourceType: "other" }));
  }

  @TestMethod
  public async refusesAPrivateIconConnectionAfterAPublicLookupEvenWithAProxy(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    const icon = "https://assets.example.net/icon.png";
    session.addresses.set("assets.example.net", ["93.184.215.15"]);
    session.proxies.set("assets.example.net", "PROXY 10.0.0.1:8080");
    session.iconAddresses.set(icon, "10.0.0.1");
    session.icons.set(icon, new Uint8Array([1, 2, 3]));
    contents.show("https://example.com/", "Example");

    const fallback = "https://example.com/favicon.ico";
    session.addresses.set("example.com", ["93.184.215.14"]);
    session.icons.set(fallback, new Uint8Array([4]));
    contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
    contents.emit("page-favicon-updated", {}, [icon, fallback]);
    await Condition.waitAsync(() => contents.isolated.length === 1);

    Assert.areEqual(0, session.pinnedIconReads.length);
    Assert.areEqual(fallback, session.iconDispatches.join());
    Assert.areEqual(fallback, session.iconResponses.join());
  }

  @TestMethod
  public async fetchesALocalPagesOwnIconThroughItsProfileLettingOnlyThatRequestPassWhileItRunsAndReportsItAndAnIconlessPageToTheWindowAlone(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const origin = "http://192.168.1.20";
    const icon = `${origin}/favicon.ico`;
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [origin]);
    contents.show(`${origin}/page`);
    session.iconAddresses.set(icon, "192.168.1.20");
    session.icons.set(icon, new Uint8Array([1, 2, 3]));
    contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
    const icons = (): readonly unknown[] => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Favicon").map(t => WebViewHostTests.details(t)["image"]);

    const before = await session.requestAsync({ id: 1, url: icon, resourceType: "other" });
    contents.emit("page-favicon-updated", {}, [icon]);
    await Condition.waitAsync(() => icons().length === 1);
    const after = await session.requestAsync({ id: 2, url: icon, resourceType: "other" });
    contents.emit("did-navigate");
    contents.emit("did-stop-loading");
    await Condition.waitAsync(() => icons().length === 2);

    Assert.areEqual("false,false", [before, after].join(","));
    Assert.areEqual(`${icon} allowed`, session.iconReads.join(","));
    Assert.areEqual(JSON.stringify([`data:image/png;base64,${WebViewHostTests.PNG}`, null]), JSON.stringify(icons()));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Favicon"));
  }

  @TestMethod
  public async showsTheDefaultIconAgainWhenAPageLoadsAfterACrashWithoutReportingOne(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const origin = "https://example.com";
    const icon = `${origin}/favicon.ico`;
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [origin]);
    session.addresses.set("example.com", ["93.184.215.14"]);
    session.icons.set(icon, new Uint8Array([1]));
    contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
    const icons = (): readonly unknown[] => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Favicon").map(t => WebViewHostTests.details(t)["image"]);
    contents.show(`${origin}/page`);
    contents.emit("page-favicon-updated", {}, [icon]);
    await Condition.waitAsync(() => icons().length === 1);

    contents.emit("render-process-gone", {}, { reason: "crashed" });
    contents.show(`${origin}/page`);
    contents.onIsolated = () => {
      contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
      return Promise.resolve([]);
    };
    contents.emit("did-stop-loading");
    await Condition.waitAsync(() => icons().length === 2);

    const image = `data:image/png;base64,${WebViewHostTests.PNG}`;
    Assert.areEqual(JSON.stringify([image, image]), JSON.stringify(icons()));
    Assert.areEqual([icon, icon].join(), session.iconDispatches.join());
  }

  @TestMethod
  public async refusesEveryLoopbackPortUntilTheRuntimesBlockedPortsArriveThenRefusesThemEvenWhenAllowedAndAcknowledgesEachNewerList(): Promise<void> {
    const [first, second] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    const read = Promise.withResolvers<Response>();
    first.deferred.set("desktop.readWebViewBlockedPorts", () => read.promise);
    second.answers.set("desktop.readWebViewBlockedPorts", Response.success("r", { serial: 1, ports: [4700] }));
    const launcher = new FakeRuntimeLauncher(first, second);
    const [electron] = await WebViewHostTests.startWithAsync(launcher);
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, first, WebViewAction.SetAllowedOrigins, "1", ["http://127.0.0.1:4600", "http://127.0.0.1:4700"]);
    const passes = (): Promise<string> => WebViewHostTests.loopbackPassesAsync(electron, [4600, 4700]);

    const beforeTheList = await passes();
    read.resolve(Response.success("r", { serial: 2, ports: [4600] }));
    await Condition.waitAsync(() => WebViewHostTests.portAcknowledgements(first).length === 1);
    const fromTheRead = await passes();
    launcher.listener?.onEvent(new Event(ShellEvents.webViewBlockedPorts, { serial: 3, ports: [4700] }));
    await Condition.waitAsync(() => WebViewHostTests.portAcknowledgements(first).length === 2);
    const fromTheEvent = await passes();
    launcher.listener?.onEvent(new Event(ShellEvents.webViewBlockedPorts, { serial: 1, ports: [] }));
    await setImmediate();
    const afterAnOlderList = await passes();
    launcher.listener?.onDisconnected(null);
    await Condition.waitAsync(() => WebViewHostTests.portAcknowledgements(second).length === 1);
    const fromTheNextRuntime = await passes();

    Assert.areEqual("false,false|false,true|true,false|true,false|true,false", [beforeTheList, fromTheRead, fromTheEvent, afterAnOlderList, fromTheNextRuntime].join("|"));
    Assert.areEqual("{\"serial\":2,\"ports\":[4600]},{\"serial\":3,\"ports\":[4700]}", WebViewHostTests.portAcknowledgements(first).join(","));
    Assert.areEqual("{\"serial\":1,\"ports\":[4700]}", WebViewHostTests.portAcknowledgements(second).join(","));
  }

  @TestMethod
  public async takesBlockedPortsOnlyFromTheConnectedRuntimeSoTheNextRuntimeAfterAnUpdateHasItsOwnApplied(): Promise<void> {
    const [first, second] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    const read = Promise.withResolvers<Response>();
    first.deferred.set("desktop.readWebViewBlockedPorts", () => read.promise);
    second.answers.set("desktop.readWebViewBlockedPorts", Response.success("r", { serial: 1, ports: [4700] }));
    const launcher = new FakeRuntimeLauncher(first, second);
    const [electron] = await WebViewHostTests.startWithAsync(launcher);
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, first, WebViewAction.SetAllowedOrigins, "1", ["http://127.0.0.1:4600", "http://127.0.0.1:4700"]);
    const passes = (): Promise<string> => WebViewHostTests.loopbackPassesAsync(electron, [4600, 4700]);

    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    launcher.listener?.onEvent(new Event(ShellEvents.webViewBlockedPorts, { serial: 5, ports: [4600] }));
    await setImmediate();
    const whileUpdating = await passes();
    const window = MainProcessStartFixture.firstWindow(electron);
    await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:updateSaveRequest"));
    const saveRequest = window.webContents.sent.find(t => t[0] === "desktop:updateSaveRequest");
    await electron.ipcMain.invoke("desktop:updateSaveAnswer", MainProcessStartFixture.trustedEvent("linux"), saveRequest?.[1], []);
    launcher.listener?.onDisconnected(null);
    await Condition.waitAsync(() => WebViewHostTests.portAcknowledgements(second).length === 1);
    const fromTheNextRuntime = await passes();
    read.resolve(Response.success("r", { serial: 9, ports: [4600] }));
    await setImmediate();
    const afterTheOldRuntimesLateAnswer = await passes();

    Assert.areEqual("false,false|true,false|true,false", [whileUpdating, fromTheNextRuntime, afterTheOldRuntimesLateAnswer].join("|"));
    Assert.areEqual(0, WebViewHostTests.portAcknowledgements(first).length);
    Assert.areEqual("{\"serial\":1,\"ports\":[4700]}", WebViewHostTests.portAcknowledgements(second).join(","));
  }

  @TestMethod
  public async keepsRefusingEveryLoopbackPortAndLogsBlockedPortsItCannotReadOrThatAreNotValid(): Promise<void> {
    const [failing, empty] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    failing.answers.set("desktop.readWebViewBlockedPorts", Response.failure("r", new Failure(FailureCode.Internal, "The runtime is busy.")));
    empty.answers.set("desktop.readWebViewBlockedPorts", Response.success("r", null));
    const launcher = new FakeRuntimeLauncher(failing);
    const [electron, process] = await WebViewHostTests.startWithAsync(launcher);
    const [, emptyProcess] = await WebViewHostTests.startWithAsync(new FakeRuntimeLauncher(empty));
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, failing, WebViewAction.SetAllowedOrigins, "1", ["http://127.0.0.1:4700"]);
    launcher.listener?.onEvent(new Event(ShellEvents.webViewBlockedPorts, { serial: 2, ports: [0] }));
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The runtime sent blocked loopback ports that are not valid, so they were not acknowledged: ").length === 1);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(emptyProcess, "The runtime's blocked loopback ports could not be read").length === 1);

    Assert.areEqual("false", await WebViewHostTests.loopbackPassesAsync(electron, [4700]));
    Assert.areEqual(0, WebViewHostTests.portAcknowledgements(failing).length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The runtime's blocked loopback ports could not be read, so web views refuse every loopback address: The runtime is busy.").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(emptyProcess, "The runtime's blocked loopback ports could not be read, so web views refuse every loopback address: null").length);
  }

  @TestMethod
  public async logsARefusedPageLoadWhoseWebContentsBelongToNoViewItOpenedButNoOtherRefusal(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const closedId = WebViewHostTests.view(electron, 0).contents.id;
    const contentsId = WebViewHostTests.view(electron, 1).contents.id;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");

    const passes = [
      await session.requestAsync({ id: 1, url: "https://example.com/next", webContentsId: 999, resourceType: "mainFrame" }),
      await session.requestAsync({ id: 2, url: "https://example.com/app.js", webContentsId: 999, resourceType: "script" }),
      await session.requestAsync({ id: 3, url: "https://example.com/", resourceType: "mainFrame" }),
      await session.requestAsync({ id: 4, url: "https://example.net/", webContentsId: contentsId, resourceType: "mainFrame" }),
      await session.requestAsync({ id: 5, url: "https://example.com/late", webContentsId: closedId, resourceType: "mainFrame" })
    ];

    Assert.areEqual("stop|", [WebViewHostTests.view(electron, 0).contents.calls.join(","), WebViewHostTests.view(electron, 1).contents.calls.join(",")].join("|"));
    Assert.areEqual("false,false,false,false,false", passes.join(","));
    Assert.areEqual("A page load was refused because its web contents 999 belong to no web view Noldova Desktop opened: https://example.com",
      MainProcessStartFixture.readErrors(process, "A page load was refused").join("|"));
  }

  @TestMethod
  public async keepsNoIdForAViewWhoseWebContentsWereDestroyedBeforeItClosedSoARefusedPageFromThemIsLogged(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    contents.destroyed = true;
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");

    const passes = await session.requestAsync({ id: 1, url: "https://example.com/late", webContentsId: contents.id, resourceType: "mainFrame" });
    const unread = await session.requestAsync({ id: 2, url: "nowhere", webContentsId: contents.id, resourceType: "mainFrame" });

    Assert.isFalse(passes);
    Assert.isFalse(unread);
    Assert.areEqual(["https://example.com", "null"].map(t => `A page load was refused because its web contents ${contents.id} belong to no web view Noldova Desktop opened: ${t}`).join("|"),
      MainProcessStartFixture.readErrors(process, "A page load was refused").join("|"));
  }

  @TestMethod
  public async forgetsAClosedViewsWebContentsOnceTheyAreDestroyedSoALaterRefusedPageFromThemIsLogged(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent("linux"), "browser", "1");
    await session.requestAsync({ id: 1, url: "https://example.com/before", webContentsId: contents.id, resourceType: "mainFrame" });

    contents.destroyed = true;
    contents.emit("destroyed");
    const after = await session.requestAsync({ id: 2, url: "https://example.com/after", webContentsId: contents.id, resourceType: "mainFrame" });

    Assert.isFalse(after);
    Assert.areEqual(`A page load was refused because its web contents ${contents.id} belong to no web view Noldova Desktop opened: https://example.com`,
      MainProcessStartFixture.readErrors(process, "A page load was refused").join("|"));
  }

  @TestMethod
  public async refusesAPagesNavigationFetchFrameAndWebSocketToAnAllowedPublicNameThatResolvesToALoopbackAddressAndLetsANameThatResolvesToNothingFailInTheEngine(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contentsId = WebViewHostTests.view(electron, 0).contents.id;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com", "https://cdn.example.com", "https://gone.example.com"]);
    session.addresses.set("example.com", ["93.184.215.14"]);
    session.addresses.set("cdn.example.com", ["93.184.215.14", "127.0.0.1"]);
    const request = (id: number, url: string, resourceType: string): Promise<boolean> => session.requestAsync({ id, url, webContentsId: contentsId, resourceType });

    const passes = [
      await request(1, "https://cdn.example.com/", "mainFrame"),
      await request(2, "https://cdn.example.com/data.json", "xhr"),
      await request(3, "https://cdn.example.com/frame", "subFrame"),
      await request(4, "wss://cdn.example.com/socket", "webSocket"),
      await request(5, "https://gone.example.com/data.json", "xhr"),
      await request(6, "https://example.com/", "mainFrame"),
      await request(7, "https://example.com/data.json", "xhr"),
      await request(8, "https://example.com/frame", "subFrame"),
      await request(9, "wss://example.com/socket", "webSocket"),
      await request(10, "https://gone.example.com/", "mainFrame")
    ];

    Assert.areEqual("false,false,false,false,true,true,true,true,true,true", passes.join(","));
    Assert.areEqual(JSON.stringify([{ address: "https://cdn.example.com/", origin: "https://cdn.example.com", isRedirect: false, fromPress: false, isUnreachable: true }]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "NavigationRefused").map(t => t["details"])));
  }

  @TestMethod
  public async refusesAResponseFromAnAddressItsNameMayNotReachWhateverItLoadsAndSaysWhetherARedirectLedThere(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contentsId = WebViewHostTests.view(electron, 0).contents.id;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);
    session.addresses.set("example.com", ["93.184.215.14"]);

    const passes = [
      await session.receiveAsync({ id: 1, url: "https://example.com/", webContentsId: contentsId, resourceType: "mainFrame", ip: "93.184.215.14" }),
      await session.receiveAsync({ id: 2, url: "https://example.com/", webContentsId: contentsId, resourceType: "mainFrame", ip: "10.0.0.5" }),
      await session.receiveAsync({ id: 3, url: "https://example.com/data.json", webContentsId: contentsId, resourceType: "xhr", ip: "127.0.0.1" }),
      await session.receiveAsync({ id: 4, url: "wss://example.com/socket", webContentsId: contentsId, resourceType: "webSocket", ip: "::1" }),
      await session.receiveAsync({ id: 5, url: "https://example.com/frame", webContentsId: contentsId, resourceType: "subFrame", frame: new FakeWebViewFrame(5), ip: "192.168.1.20" }),
      await session.receiveAsync({ id: 6, url: "https://example.com/cached.json", webContentsId: contentsId, resourceType: "xhr" })
    ];
    session.redirect({ id: 7, url: "https://example.com/", redirectURL: "https://example.com/home", webContentsId: contentsId, ip: "93.184.215.14" });
    const redirected = await session.requestAsync({ id: 7, url: "https://example.com/home", webContentsId: contentsId, resourceType: "mainFrame" });
    const landed = await session.receiveAsync({ id: 7, url: "https://example.com/home", webContentsId: contentsId, resourceType: "mainFrame", ip: "10.0.0.5" });

    Assert.areEqual("true,false,false,false,false,true,true,false", [...passes, redirected, landed].join(","));
    Assert.areEqual(JSON.stringify([
      { address: "https://example.com/", origin: "https://example.com", isRedirect: false, fromPress: false, isUnreachable: true },
      { address: "https://example.com/home", origin: "https://example.com", isRedirect: true, fromPress: false, isUnreachable: true }
    ]), JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "NavigationRefused").map(t => t["details"])));
    Assert.areEqual(JSON.stringify([{ address: "https://example.com/frame", origin: "https://example.com", isRedirect: false, frameId: 5 }]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "FrameNavigationRefused").map(t => t["details"])));
  }

  @TestMethod
  public async letsAResponseThroughTheProxyTheSessionUsesWhateverItsAddressAndJudgesItAsDirectWhenTheProxyIsUnknown(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const contentsId = WebViewHostTests.view(electron, 0).contents.id;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com", "https://cdn.example.com"]);
    session.proxies.set("example.com", "PROXY 10.0.0.1:8080");
    session.proxies.set("cdn.example.com", new Error("net::ERR_FAILED"));

    const proxied = await session.receiveAsync({ id: 1, url: "https://example.com/", webContentsId: contentsId, resourceType: "mainFrame", ip: "10.0.0.1" });
    const unknown = await session.receiveAsync({ id: 2, url: "https://cdn.example.com/", webContentsId: contentsId, resourceType: "mainFrame", ip: "10.0.0.1" });

    Assert.areEqual("true,false", [proxied, unknown].join(","));
  }

  @TestMethod
  public async refusesAPagesIconFromAnAddressItsNameMayNotReachAndAResponseNoViewAwaits(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED]);
    session.addresses.set("example.com", ["93.184.215.14"]);
    contents.show("https://example.com/", "Example");
    session.icons.set("https://example.com/private.png", new Uint8Array([4, 5, 6]));
    session.icons.set("https://example.com/favicon.ico", new Uint8Array([1, 2, 3]));
    session.iconAddresses.set("https://example.com/private.png", "127.0.0.1");
    session.iconAddresses.set("https://example.com/favicon.ico", "93.184.215.14");
    contents.onIsolated = () => Promise.resolve(WebViewHostTests.PNG);
    const icons = (): readonly unknown[] => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Favicon").map(t => WebViewHostTests.details(t)["image"]);

    contents.emit("page-favicon-updated", {}, ["https://example.com/private.png", "https://example.com/favicon.ico"]);
    await Condition.waitAsync(() => icons().length === 1);
    const unasked = await session.receiveAsync({ id: 1, url: "https://example.com/favicon.ico", resourceType: "other", ip: "93.184.215.14" });
    const stray = await session.receiveAsync({ id: 2, url: "https://example.com/favicon.ico", webContentsId: 999, resourceType: "other", ip: "93.184.215.14" });

    Assert.areEqual("https://example.com/private.png,https://example.com/favicon.ico", session.iconDispatches.join());
    Assert.areEqual("https://example.com/favicon.ico", session.iconResponses.join());
    Assert.areEqual("https://example.com/private.png refused,https://example.com/favicon.ico allowed", session.iconReads.join(","));
    Assert.areEqual(JSON.stringify([`data:image/png;base64,${WebViewHostTests.PNG}`]), JSON.stringify(icons()));
    Assert.areEqual("false,false", [unasked, stray].join(","));
  }

  @TestMethod
  public async refusesWithoutAskingWhatAPageAsksForAndReportsIt(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    contents.url = "https://example.com/page";
    let calledBack = 0;

    const popup = contents.openWindow("https://example.com/popup");
    const prevented = [
      session.download(new FakeWebViewDownloadItem(), contents.id),
      contents.prevent("certificate-error", "https://example.com/", "net::ERR_CERT_INVALID", {}, () => {
        calledBack += 1;
      }),
      contents.prevent("select-client-certificate", "https://example.com/", [], () => {
        calledBack += 1;
      }),
      contents.prevent("login", { url: "https://example.com/" }, {}, () => {
        calledBack += 1;
      }),
      contents.prevent("will-attach-webview"),
      contents.navigateFrame("https://example.net/", true),
      contents.navigateFrame("about:srcdoc", false)
    ];
    contents.debugger.receive("Page.fileChooserOpened", { frameId: "f", mode: "selectSingle" });

    Assert.areEqual(false, popup?.isAllowed);
    Assert.areEqual("true,false,true,true,true,true,false", prevented.join(","));
    Assert.areEqual(2, calledBack);
    Assert.areEqual("newWindow,download,certificate,authentication,nestedView,fileChooser",
      WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "RequestRefused").map(t => WebViewHostTests.details(t)["request"]).join(","));
    Assert.areEqual("https://example.com", WebViewHostTests.details(WebViewHostTests.windowEvents(window).find(t => t["kind"] === "RequestRefused"))["origin"]);
  }

  @TestMethod
  public async namesTheModuleItsWindowSentAndPaintsTheWindowsColorsOnAFramesRefusedPage(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    const frame = new FakeWebViewFrame(5);
    const opened = WebViewHostTests.json(await electron.ipcMain.invoke("desktop:webViewOpen", MainProcessStartFixture.trustedEvent("linux"), "browser", WebViewHostTests.PANE,
      "workspace-1", "Web <Browser>"));
    const guest = electron.webViews.createGuest(window.webContents.id, JsonReader.fromValue(opened).readString("partition"));
    await WebViewHostTests.attachAsync(electron, JsonReader.fromValue(opened).readObject("view").readString("id"), guest.contents.id);

    guest.contents.navigateFrame("https://example.net/", false, frame);
    const page = Buffer.from((frame.pages[0] ?? String.empty).slice("data:text/html;base64,".length), "base64").toString("utf8");

    Assert.isTrue(page.includes("<h1>Web &lt;Browser&gt; doesn't open https://example.net</h1>"));
    Assert.isTrue(page.includes("background:#181818;color:#CCCCCC;"));
    Assert.areEqual(5, WebViewHostTests.details(WebViewHostTests.windowEvents(window).find(t => t["kind"] === "FrameNavigationRefused"))["frameId"]);
  }

  @TestMethod
  public async reportsTheViewsStateWheneverItChangesUntilItsContentsAreDestroyed(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;

    contents.loading = true;
    contents.emit("did-start-loading");
    contents.emit("did-start-loading");
    contents.loading = false;
    contents.show("https://example.com/", "Example");
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.org/", true);
    contents.emit("did-fail-load", {}, -3, "ERR_ABORTED", "https://example.org/", true);
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://example.org/frame", false);
    contents.destroyed = true;
    contents.show("https://example.com/gone", "Gone");

    Assert.areEqual(JSON.stringify([
      { address: String.empty, title: String.empty, isLoading: true, canGoBack: false, canGoForward: false },
      { address: "https://example.com/", title: "Example", isLoading: false, canGoBack: false, canGoForward: false },
      { address: "https://example.org/", code: -105, description: "ERR_NAME_NOT_RESOLVED" }
    ]), JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "State" || t["kind"] === "LoadFailed").map(t => t["details"])));
  }

  @TestMethod
  public async reportsNoStateFromALoadThatEndsAfterItsViewCrashedUntilTheModuleNavigatesItAgain(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED]);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    const contents = WebViewHostTests.view(electron, 0).contents;

    contents.loading = true;
    contents.emit("did-start-loading");
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    contents.loading = false;
    contents.show("https://example.com/", "Example");
    contents.emit("page-title-updated");
    contents.emit("did-stop-loading");
    const navigated = await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/next");
    contents.show("https://example.com/next", "Next");

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(navigated));
    Assert.areEqual(JSON.stringify([
      { kind: "State", details: { address: String.empty, title: String.empty, isLoading: true, canGoBack: false, canGoForward: false } },
      { kind: "Crashed" },
      { kind: "State", details: { address: "https://example.com/next", title: "Next", isLoading: false, canGoBack: true, canGoForward: false } }
    ]), JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "State" || t["kind"] === "Crashed").map(t => ({ kind: t["kind"], details: t["details"] }))));
  }

  @TestMethod
  public async reportsTheStateOfThePageThatBackOrForwardLoadsInACrashedView(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", [...WebViewHostTests.ALLOWED]);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const act = async (action: string): Promise<unknown> => electron.ipcMain.invoke("desktop:webViewAct", event, "browser", "1", action);
    const move = (index: number, url: string, title: string): void => {
      contents.index = index;
      contents.url = url;
      contents.title = title;
      contents.emit("did-navigate");
    };

    contents.show("https://example.com/a", "A");
    contents.show("https://example.com/b", "B");
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    const back = await act("Back");
    move(0, "https://example.com/a", "A");
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    const forward = await act("Forward");
    move(1, "https://example.com/b", "B");

    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }]), JSON.stringify([back, forward]));
    Assert.areEqual(JSON.stringify([
      { kind: "State", details: { address: "https://example.com/a", title: "A", isLoading: false, canGoBack: false, canGoForward: false } },
      { kind: "State", details: { address: "https://example.com/b", title: "B", isLoading: false, canGoBack: true, canGoForward: false } },
      { kind: "Crashed" },
      { kind: "State", details: { address: "https://example.com/a", title: "A", isLoading: false, canGoBack: false, canGoForward: true } },
      { kind: "Crashed" },
      { kind: "State", details: { address: "https://example.com/b", title: "B", isLoading: false, canGoBack: true, canGoForward: false } }
    ]), JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "State" || t["kind"] === "Crashed").map(t => ({ kind: t["kind"], details: t["details"] }))));
  }

  @TestMethod
  public async relaysADeclaredCallAndRefusesOthersWithTheirKind(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const debuggee = WebViewHostTests.view(electron, 0).contents.debugger;
    debuggee.replies.set("Page.captureScreenshot", () => Promise.resolve({ data: "AAAA" }));
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent("linux", window.id), ["Mod+K"]);
    const send = (method: string, params: JsonObject, module: string = "browser", view: string = "1"): Promise<JsonObject> =>
      this.commandAsync(launcher, connection, WebViewAction.Send, view, { method, params, timeoutMilliseconds: 1000 }, module);

    const answers = [
      await send("Page.captureScreenshot", { format: "png" }),
      await send("Page.captureScreenshot", { format: "jpeg" }),
      await send("Page.printToPDF", {}),
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 2 }),
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 0 }),
      await send("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyK", modifiers: 2 }),
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "k", modifiers: 2.5 }),
      await send("Page.captureScreenshot", {}, "notes"),
      await send("Page.captureScreenshot", {}, "browser", "9")
    ].map(t => t["value"] ?? t["failure"]);

    Assert.areEqual(JSON.stringify([{ data: "AAAA" }, { kind: "NotAllowed" }, { kind: "NotAllowed" }, { kind: "ShortcutRefused" }, {}, { kind: "ShortcutRefused" }, {}, { kind: "NotOwned" },
      { kind: "ViewClosed" }]), JSON.stringify(answers));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.enable,Target.setAutoAttach,Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Emulation.setFocusEmulationEnabled,Page.captureScreenshot", debuggee.methods().join(","));
    Assert.areEqual("keyDown k,keyDown k", WebViewHostTests.view(electron, 0).contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async tellsItsWindowWhenACallToThePageStartsAndEndsHoldsThePagesFocusBeforeItAndReleasesItForThatWindowOnly(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const debuggee = WebViewHostTests.view(electron, 0).contents.debugger;
    const trusted = MainProcessStartFixture.trustedEvent("linux", window.id);

    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Page.captureScreenshot", params: { format: "png" }, timeoutMilliseconds: 1000 });
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Input.dispatchKeyEvent", params: { type: "keyDown", key: "k", code: "KeyK", modifiers: 0 }, timeoutMilliseconds: 1000 });
    electron.ipcMain.send("desktop:webViewFocusRelease", trusted, "notes", "1");
    electron.ipcMain.send("desktop:webViewFocusRelease", MainProcessStartFixture.trustedEvent("linux", window.id + 1), "browser", "1");
    electron.ipcMain.send("desktop:webViewFocusRelease", trusted, "browser", "1");
    electron.ipcMain.send("desktop:webViewFocusRelease", trusted, "browser", "1");

    Assert.areEqual(JSON.stringify([{ module: "browser", view: "1", kind: "Start" }, { module: "browser", view: "1", kind: "End" }]),
      JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:webViewInput").map(t => t[1])));
    Assert.areEqual(JSON.stringify(["Emulation.setFocusEmulationEnabled true", "Page.captureScreenshot", "Emulation.setFocusEmulationEnabled false"]),
      JSON.stringify(debuggee.sent.filter(t => t.method === "Emulation.setFocusEmulationEnabled" || t.method === "Page.captureScreenshot").map(t => t.method === "Page.captureScreenshot" ? t.method : `${t.method} ${JSON.stringify(t.params).includes("true")}`)));
  }

  @TestMethod
  public async takesABoxesAnswerOnlyFromTheViewsOwnWindowAndOnlyAWholeOne(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux", window.id);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const answers: string[] = [];
    contents.url = "https://example.com/";
    contents.askBox(new WebViewBoxRequestFixture(), (isAccepted, text) => answers.push(`${isAccepted} ${text}`));
    const accepted = { id: 1, outcome: "Accepted", text: "Ideas", stops: false };
    const answer = (value: unknown, module: string = "browser", event: typeof trusted = trusted): void => electron.ipcMain.send("desktop:webViewBox", event, module, "1", value);

    answer({ ...accepted, outcome: "Shown" });
    answer(accepted, "browser", MainProcessStartFixture.trustedEvent("linux", window.id + 1));
    answer(accepted, "notes");
    for (const refused of [null, "Accepted", { ...accepted, id: "1" }, { ...accepted, outcome: "Yes" }, { ...accepted, text: null }, { ...accepted, stops: 1 }])
      answer(refused);
    const before = answers.length;
    answer(accepted);

    Assert.areEqual(0, before);
    Assert.areEqual("true Ideas", answers.join(","));
    Assert.areEqual(1, window.webContents.sent.filter(t => t[0] === "desktop:webViewInput").length);
  }

  @TestMethod
  public async tellsOnlyTheViewsOwnWindowThatThePersonClickedAndOnlyForAWaitThatWindowStartedAndDidNotEnd(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux", window.id);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const watch = (event: typeof trusted, module: string, value: unknown): void => {
      electron.ipcMain.send("desktop:webViewDismissal", event, module, "1", value);
      contents.inputInPage("mouseDown");
    };

    watch(MainProcessStartFixture.trustedEvent("linux", window.id + 1), "browser", 1);
    watch(trusted, "notes", 1);
    for (const refused of ["1", 1.5, undefined])
      watch(trusted, "browser", refused);
    electron.ipcMain.send("desktop:webViewDismissal", trusted, "browser", "1", 3);
    watch(trusted, "browser", null);
    watch(trusted, "browser", 4);
    contents.inputInPage("mouseDown");

    Assert.areEqual(JSON.stringify([{ module: "browser", view: "1", kind: "Dismissed", dismissal: { watch: 4, reason: "Click" } }]),
      JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:webViewInput").map(t => WebViewHostTests.json(t[1])).filter(t => t["kind"] === "Dismissed")));
  }

  @TestMethod
  public async tellsOnlyTheViewsOwnWindowTheAddressOfALinkAndOnlyWhileThatWindowWatches(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux", window.id);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const watch = (event: typeof trusted, module: string, value: unknown): void => electron.ipcMain.send("desktop:webViewLink", event, module, "1", value);
    const sent = (): readonly unknown[] => window.webContents.sent.filter(t => t[0] === "desktop:webViewInput").map(t => t[1]);

    watch(MainProcessStartFixture.trustedEvent("linux", window.id + 1), "browser", true);
    watch(trusted, "notes", true);
    for (const refused of ["true", 1, null, undefined])
      watch(trusted, "browser", refused);
    contents.emit("update-target-url", {}, "https://example.com/before");
    const before = sent().length;
    watch(trusted, "browser", true);
    contents.emit("update-target-url", {}, "https://example.com/a");
    electron.webViews.clock.advance(16);
    await Condition.waitAsync(() => sent().length === 2);

    Assert.areEqual(0, before);
    Assert.areEqual(JSON.stringify([null, { address: "https://example.com/a", pointer: null }].map(link => ({ module: "browser", view: "1", kind: "Link", link }))), JSON.stringify(sent()));
  }

  @TestMethod
  public async sendsAPressItsWindowCaughtToTheViewsPageOnlyFromThatWindowAndOnlyWhenWellFormed(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux", window.id);
    const press = { kind: "mouseDown", x: 12.5, y: 30, button: 0, count: 2, modifiers: ["control"] };

    for (const refused of [null, { ...press, kind: "mouseMove" }, { ...press, button: 3 }, { ...press, x: -1 }, { ...press, y: -1 }, { ...press, x: "1" }, { ...press, count: 0 },
      { ...press, modifiers: ["hyper"] }])
      electron.ipcMain.send("desktop:webViewPress", trusted, "browser", "1", refused);
    electron.ipcMain.send("desktop:webViewPress", MainProcessStartFixture.trustedEvent("linux", window.id + 1), "browser", "1", press);
    electron.ipcMain.send("desktop:webViewPress", trusted, "notes", "1", press);
    electron.ipcMain.send("desktop:webViewPress", trusted, "browser", "1", press);
    electron.ipcMain.send("desktop:webViewPress", trusted, "browser", "1", { ...press, kind: "mouseUp", button: 2, modifiers: [] });
    electron.ipcMain.send("desktop:webViewPress", trusted, "browser", "1", { ...press, kind: "mouseMove", x: -4, globalX: 100, globalY: 200 });
    electron.ipcMain.send("desktop:webViewPress", trusted, "browser", "1", { ...press, kind: "mouseUp", y: -4 });
    electron.ipcMain.send("desktop:webViewPress", trusted, "browser", "1", { ...press, globalX: 100, globalY: 200 });
    electron.ipcMain.send("desktop:webViewPress", trusted, "browser", "1", { ...press, globalX: 100 });

    Assert.areEqual("mouseDown 12.5,30 left 2 control|mouseUp 12.5,30 right 2 |mouseUp 12.5,-4 left 2 control|mouseDown 12.5,30 left 2 control 100,200", WebViewHostTests.view(electron, 0).contents.mouseEvents
      .map(t => `${t.type} ${t.x},${t.y} ${t.button} ${t.clickCount} ${t.modifiers.join("+")}${Object.isUndefined(t.globalX) ? String.empty : ` ${t.globalX},${t.globalY}`}`).join("|"));
  }

  @TestMethod
  public async holdsWhatFollowsAPressOnTheWindowUntilTheWindowSendsItOnOrAnswersAndNothingBeforeItHasAView(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    window.webContents.pressMouse("mouseDown", "left", 40, 50);
    const early = window.webContents.ran.length;
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const up = { type: "mouseUp", button: "left", clickCount: 1, x: 12, y: 30, globalX: 40, globalY: 50 };

    window.webContents.pressMouse("mouseDown", "left", 40, 50);
    const isHeld = contents.prevent("before-mouse-event", up);
    electron.ipcMain.send("desktop:webViewPress", MainProcessStartFixture.trustedEvent("linux", window.id), "browser", "1", { kind: "mouseDown", x: 12, y: 30, button: 0, count: 1, modifiers: [] });
    const asked = window.webContents.ran.length - early;
    await Condition.waitAsync(() => contents.mouseEvents.length === 2);

    Assert.areEqual("0,1,true|mouseDown,mouseUp", [[early, asked, isHeld].join(","), contents.mouseEvents.map(t => t.type).join(",")].join("|"));
  }

  @TestMethod
  public async sendsHeldInputWithTheKeysThePersonHoldsInTheWindowOrInAPageButNotThoseFromBeforeTheWindowGotTheFocusBack(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    contents.onMouseEvent = event => void contents.prevent("before-mouse-event", event);
    const clickAsync = async (): Promise<void> => {
      window.webContents.script = () => Promise.resolve([{ id: contents.id, x: 28, y: 20 }]);
      window.webContents.pressMouse("mouseDown", "left", 5, 5);
      for (const type of ["mouseDown", "mouseUp"])
        contents.prevent("before-mouse-event", { type, button: "left", clickCount: 1, x: 12, y: 30, globalX: 40, globalY: 50 });
      const count = contents.mouseEvents.length + 2;
      await Condition.waitAsync(() => contents.mouseEvents.length === count);
    };

    window.webContents.pressKey("keyDown", "Control");
    await clickAsync();
    contents.keyInFrame("keyDown", "Shift");
    await clickAsync();
    window.gainFocus();
    await clickAsync();

    Assert.areEqual("mouseDown 12,30 control|mouseUp 12,30 control|mouseDown 12,30 shift|mouseUp 12,30 shift|mouseDown 12,30 |mouseUp 12,30 ",
      contents.mouseEvents.map(t => `${t.type} ${t.x},${t.y} ${t.modifiers.join("+")}`).join("|"));
  }

  @TestMethod
  @TestData("linux", true)
  @TestData("win32", true)
  @TestData("darwin", false)
  public async takesAnAppShortcutAndADeclaredKeyFromThePageAndLeavesItTheRest(platform: string, isF5Declared: boolean): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.KEYS }, platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent(platform, window.id), ["Mod+K"]);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const press = (input: JsonObject): boolean => contents.prevent("before-input-event", input);

    const prevented = [
      press(WebViewHostTests.input("r", "KeyR", true, platform)),
      press(WebViewHostTests.input("r", "KeyR", true, platform, "keyDown", true)),
      press(WebViewHostTests.input("r", "KeyR", true, platform, "keyUp")),
      press(WebViewHostTests.input("t", "KeyT", true, platform, "rawKeyDown")),
      press(WebViewHostTests.input("F5", "F5", false, platform)),
      press(WebViewHostTests.input("x", "KeyX", true, platform)),
      press(WebViewHostTests.input("Escape", "Escape", false, platform)),
      press(WebViewHostTests.input("k", "KeyK", true, platform)),
      press(WebViewHostTests.input("k", "KeyK", true, platform, "keyDown", true))
    ];
    await Condition.waitAsync(() => WebViewHostTests.shortcuts(window).length > 0 && WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Opened"));

    const isMac = platform === "darwin";
    Assert.areEqual([true, true, false, true, isF5Declared, false, false, true, true].join(","), prevented.join(","));
    Assert.areEqual(JSON.stringify(["reload", "newTab", ...isF5Declared ? ["reload"] : []]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Key").map(t => WebViewHostTests.details(t)["name"])));
    Assert.areEqual(JSON.stringify([{ key: "k", code: "KeyK", ctrlKey: !isMac, altKey: false, shiftKey: false, metaKey: isMac, press: 1 }]), JSON.stringify(WebViewHostTests.shortcuts(window)));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Key"));
    Assert.isTrue(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Opened"));
  }

  @TestMethod
  @TestData("linux", "[\"Mod+R\",\"F5\",\"Mod+T\"]")
  @TestData("darwin", "[\"Mod+R\",\"Mod+T\"]")
  public async tellsTheWindowTheKeysTheModuleDeclaresForItsPaneOnItsPlatform(platform: string, keys: string): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ ...WebViewHostTests.KEYS.toJson(), loadingKeys: [{ name: "stop", keys: ["Escape"] }] });
    const [electron] = await WebViewHostTests.startAsync({ browser: declaration }, platform);

    const answer = await WebViewHostTests.openUnattachedAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform);

    Assert.areEqual(keys, JSON.stringify(answer?.["keys"]));
  }

  @TestMethod
  @TestData("linux", "[\"Mod+R\",\"F5\",\"Mod+T\",\"Alt+ArrowLeft\",\"Alt+ArrowRight\"]")
  @TestData("darwin", "[\"Mod+R\",\"Mod+T\",\"Mod+BracketLeft\",\"Mod+BracketRight\"]")
  public async tellsTheWindowThatAPaneMovesItsOwnHistoryWithTheKeysForItAndItsPressesOnlyThere(platform: string, keys: string): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ ...WebViewHostTests.KEYS.toJson(), history: true });
    const [electron, , connection] = await WebViewHostTests.startAsync({ browser: declaration }, platform);

    const answer = JsonReader.fromValue(await WebViewHostTests.openUnattachedAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform));
    const { contents } = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, answer.readString("partition"));
    await WebViewHostTests.attachAsync(electron, answer.readObject("view").readString("id"), contents.id, "browser", platform);
    for (const type of ["mouseDown", "mouseUp"])
      contents.emit("before-mouse-event", {}, { type, button: "back", x: 4, y: 5 });
    contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press: "back", isTaken: false }) });
    const pressed = (): readonly unknown[] => WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === "History").map(t => WebViewHostTests.details(t));
    await Condition.waitAsync(() => pressed().length > 0);

    Assert.areEqual(`${keys} true`, `${JSON.stringify(answer.toJson()["keys"])} ${answer.readBoolean("history")}`);
    Assert.areEqual(JSON.stringify([{ action: "Back" }]), JSON.stringify(pressed()));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "History"));
  }

  @TestMethod
  @TestData("darwin", "Unknown", false, "show", "restore,focus")
  @TestData("linux", "Unknown", false, "", "restore,focus")
  @TestData("darwin", "Unknown", true, "", "")
  @TestData("darwin", "Stays", false, "", "")
  public async bringsItsWindowForwardOnlyWhenAVideoLeavesTheSmallWindowForItsPageAndThePersonIsElsewhere(platform: string, note: string, isFocused: boolean, app: string, calls: string): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync({ browser: new WebViewDeclaration() }, platform);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    await MainProcessStartFixture.showAsync(electron, platform, window);
    window.isFocusedNow = isFocused;
    window.isMinimizedNow = !isFocused;
    window.calls.length = 0;
    electron.app.calls.length = 0;

    for (const payload of ["Entered", note])
      contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteVideo", executionContextId: 1, payload });

    const expected = JSON.stringify([{ isOpen: true, isAskedBack: false }, { isOpen: false, isAskedBack: note === "Unknown" }]);
    const read = (events: readonly JsonObject[]): string => JSON.stringify(events.filter(t => t["kind"] === "PictureInPicture").map(t => WebViewHostTests.details(t)));
    electron.webViews.clock.advance(150);
    await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "PictureInPicture").length === 2);
    Assert.areEqual(expected, read(WebViewHostTests.windowEvents(window)));
    await Condition.waitAsync(() => WebViewHostTests.runtimeEvents(connection).filter(t => t["kind"] === "PictureInPicture").length === 2);
    Assert.areEqual(expected, read(WebViewHostTests.runtimeEvents(connection)));
    Assert.areEqual(app, electron.app.calls.filter(t => t === "show").join(","));
    Assert.areEqual(calls, window.calls.filter(t => t === "restore" || t === "focus").join(","));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async drawsTheButtonOnAVideoOnlyInTheViewsOfAModuleThatDeclaresIt(isDeclared: boolean): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ ...new WebViewDeclaration().toJson(), videoButton: isDeclared }) });
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    const sources = (): readonly string[] => contents.debugger.sent.map(t => String(Reflect.get(t.params, "source"))).filter(t => t.includes("noldovaPrintRule"));
    await Condition.waitAsync(() => sources().length > 0);

    Assert.areEqual(isDeclared, sources().every(t => t.includes("noldovaHideVideoButton = hideButton")));
  }

  @TestMethod
  public async saysThatAVideoLeftWhenItsFrameOrItsPagesConnectionEnds(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync({ browser: new WebViewDeclaration() });
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    const call = { name: "noldovaNoteVideo", executionContextId: 1, payload: "Entered" };

    contents.debugger.receive("Runtime.bindingCalled", call, "frame-1");
    contents.debugger.receive("Target.detachedFromTarget", { sessionId: "frame-1" });
    contents.debugger.receive("Runtime.bindingCalled", call);
    contents.debugger.lose();

    Assert.areEqual("true,false,true,false", WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === "PictureInPicture")
      .map(t => String(WebViewHostTests.details(t)["isOpen"])).join(","));
  }

  @TestMethod
  @TestData(true, "Back")
  @TestData(false, "")
  @TestData(null, "")
  public async movesAPaneByASwipeOnlyWhereTheEngineSaysTheMacsSettingIsOn(setting: boolean | null, expected: string): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ history: true }) }, "darwin");
    if (!Object.isNull(setting))
      Reflect.set(electron.webViews, "swipesHistory", () => setting);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", "darwin");
    const { contents } = WebViewHostTests.view(electron, 0);
    contents.history = ["https://example.com/1", "https://example.com/2"];
    contents.index = 1;

    contents.emit("input-event", {}, { type: "gestureScrollBegin" });
    contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ sideways: -300, down: 0, isFree: true, isInner: false }) });
    contents.emit("input-event", {}, { type: "gestureScrollEnd" });
    electron.webViews.clock.advance(100);
    for (let turn = 0; turn < 10; turn++)
      await Promise.resolve();

    Assert.areEqual(expected, WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === "History").map(t => WebViewHostTests.details(t)["action"]).join(","));
  }

  @TestMethod
  public async movesAPaneAsSoonAsTheFingersOfItsSwipeLift(): Promise<void> {
    const fake = new FakeElectron();
    const heard: ((phase: ScrollPhase) => void)[] = [];
    Reflect.set(fake.webViews, "watchScrollPhases", (hear: (phase: ScrollPhase) => void) => heard.push(hear));
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ history: true }) }, "darwin", fake);
    const window = MainProcessStartFixture.firstWindow(electron);
    heard.forEach(t => t(ScrollPhase.Begin));
    await WebViewHostTests.swipeInFrameAsync(electron, "darwin");
    const beforeTheLift = WebViewHostTests.historyOf(window);

    heard.forEach(t => t(ScrollPhase.Lift));
    await WebViewHostTests.passAsync(electron, 30);

    Assert.areEqual(1, heard.length);
    Assert.areEqual("|Back", `${beforeTheLift}|${WebViewHostTests.historyOf(window)}`);
  }

  @TestMethod
  @TestData("darwin", "Back")
  @TestData("linux", "")
  public async endsASwipeOverAnotherSitesFrameWithItsWindowsScroll(platform: string, expected: string): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ history: true }) }, platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.swipeInFrameAsync(electron, platform);
    const beforeTheEnd = WebViewHostTests.historyOf(window);

    window.webContents.scroll("End");
    await WebViewHostTests.passAsync(electron, 100);

    Assert.areEqual(`|${expected}`, `${beforeTheEnd}|${WebViewHostTests.historyOf(window)}`);
  }

  @TestMethod
  public async endsNoSwipeWithTheScrollOfAnotherWindow(): Promise<void> {
    const electron = new FakeElectron();
    const dock = new FakeDockHost();
    electron.app.dock = dock;
    const process = new FakeMainProcessEnvironment("darwin");
    process.webViews = new Map([["browser", WebViewDeclaration.fromJson({ history: true })]]);
    await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(new FakeRuntimeConnection()), electron, undefined, process, undefined, undefined, null, true);
    MainProcessStartFixture.click(electron.menu.templates.find(t => t === dock.menus[0])?.find(t => t.label === "New Window"));
    await Condition.waitAsync(() => electron.windows.length === 2);
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.swipeInFrameAsync(electron, "darwin");

    electron.windows[1]?.webContents.scroll("End");
    await WebViewHostTests.passAsync(electron, 100);
    const afterTheOther = WebViewHostTests.historyOf(window);
    window.webContents.scroll("End");
    await WebViewHostTests.passAsync(electron, 100);

    Assert.areEqual("|Back", `${afterTheOther}|${WebViewHostTests.historyOf(window)}`);
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public async givesThePaneItsDeclaredKeyAheadOfAnAppShortcutOnTheSameKeyAndItsLoadingKeyOnlyWhileThePageLoads(platform: string): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ ...WebViewHostTests.KEYS.toJson(), loadingKeys: [{ name: "stop", keys: ["Escape"] }] });
    const [electron, , connection] = await WebViewHostTests.startAsync({ browser: declaration }, platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent(platform, window.id), ["Mod+R", "Mod+K"]);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const press = (key: string, code: string, isMod: boolean): boolean => contents.prevent("before-input-event", WebViewHostTests.input(key, code, isMod, platform));

    contents.loading = true;
    const whileLoading = [press("r", "KeyR", true), press("Escape", "Escape", false), press("k", "KeyK", true)];
    WebViewHostTests.answer(electron, platform, window, 1, true);
    contents.loading = false;
    const afterLoading = [press("Escape", "Escape", false), press("r", "KeyR", true)];
    await Condition.waitAsync(() => WebViewHostTests.shortcuts(window).length > 0);

    const isMac = platform === "darwin";
    Assert.areEqual("true,true,true|false,true", `${whileLoading.join(",")}|${afterLoading.join(",")}`);
    Assert.areEqual(JSON.stringify(["reload", "stop", "reload"]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Key").map(t => WebViewHostTests.details(t)["name"])));
    Assert.areEqual(JSON.stringify([{ key: "k", code: "KeyK", ctrlKey: !isMac, altKey: false, shiftKey: false, metaKey: isMac, press: 1 }]), JSON.stringify(WebViewHostTests.shortcuts(window)));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Key"));
    Assert.areEqual(0, contents.inputs.length);
  }

  @TestMethod
  public async tellsThePaneAWatchedKeyDownAndUpOnceEachOutsideATextFieldWhileThePageStillGetsIt(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ ...WebViewHostTests.KEYS.toJson(), watchedKeys: [{ name: "pan", keys: ["Space"] }, { name: "help", keys: ["F1"] }] });
    const [electron, , connection] = await WebViewHostTests.startAsync({ browser: declaration });
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const press = (key: string, code: string, type: string, isAutoRepeat: boolean = false, shift: boolean = false): boolean =>
      contents.prevent("before-input-event", { ...WebViewHostTests.input(key, code, false, "linux", type, isAutoRepeat), shift });
    const settleAsync = (count: number): Promise<void> => Condition.waitAsync(() => WebViewHostTests.watched(window).length === count);

    const prevented = [press(" ", "Space", "keyDown"), press(" ", "Space", "keyDown", true), press("x", "KeyX", "keyDown"), press("x", "KeyX", "keyUp")];
    await settleAsync(1);
    prevented.push(press(" ", "Space", "keyUp", false, true));
    await settleAsync(2);
    contents.onEditableFocused = () => Promise.resolve(true);
    prevented.push(press(" ", "Space", "rawKeyDown"), press(" ", "Space", "keyUp"));
    contents.onEditableFocused = () => Promise.reject(new Error("The frame is gone."));
    prevented.push(press(" ", "Space", "keyDown"), press(" ", "Space", "keyUp"));
    contents.onEditableFocused = () => Promise.resolve(false);
    press("F1", "F1", "keyDown");
    await settleAsync(3);
    press(" ", "Space", "keyDown");
    await settleAsync(4);
    contents.emit("blur");
    await settleAsync(6);

    Assert.areEqual(JSON.stringify(Array.from({ length: 9 }, () => false)), JSON.stringify(prevented));
    Assert.areEqual(JSON.stringify([
      { name: "pan", isDown: true }, { name: "pan", isDown: false }, { name: "help", isDown: true }, { name: "pan", isDown: true },
      { name: "help", isDown: false }, { name: "pan", isDown: false }
    ].map(t => JSON.stringify(t))), JSON.stringify(WebViewHostTests.watched(window)));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "WatchedKey"));
  }

  @TestMethod
  @TestData("crash")
  @TestData("navigation")
  @TestData("detach")
  @TestData("unbind")
  public async releasesAHeldWatchedKeyWhenThePageGoes(how: string): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ ...WebViewHostTests.KEYS.toJson(), watchedKeys: [{ name: "pan", keys: ["Space"] }] });
    const [electron] = await WebViewHostTests.startAsync({ browser: declaration });
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    contents.prevent("before-input-event", WebViewHostTests.input(" ", "Space", false, "linux"));
    await Condition.waitAsync(() => WebViewHostTests.watched(window).length === 1);

    if (how === "crash")
      contents.emit("render-process-gone", {});
    else if (how === "navigation") {
      contents.debugger.receive("Page.frameNavigated", { frame: { id: "main" } });
      contents.debugger.receive("Page.frameStartedNavigating", { frameId: "main", navigationType: "differentDocument" });
    }
    else if (how === "detach")
      contents.debugger.lose();
    else
      contents.emit("destroyed");
    await Condition.waitAsync(() => WebViewHostTests.watched(window).length === 2);

    Assert.areEqual(JSON.stringify({ name: "pan", isDown: false }), WebViewHostTests.watched(window)[1]);
  }

  @TestMethod
  public async letsAKeyTheRelaySendsReachThePageAndJudgesThePersonsPressesAroundIt(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.KEYS });
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const prevented: boolean[] = [];
    const pressed: JsonObject[] = [];
    contents.onInput = () => {
      for (const input of pressed.splice(0))
        prevented.push(contents.prevent("before-input-event", input));
    };
    const relay = async (params: JsonObject, heard: JsonObject): Promise<void> => {
      pressed.push(heard);
      await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Input.dispatchKeyEvent", params, timeoutMilliseconds: 1000 });
    };
    const reload = WebViewHostTests.input("r", "KeyR", true, "linux");

    for (const sent of [{ key: "r", code: "KeyR", modifiers: 2 }, { key: "r", modifiers: 2 }, { key: "r", code: "KeyQ", modifiers: 2 }, { key: "R", code: "KeyR", modifiers: 2 }, { key: "r", code: "KeyR", modifiers: 10 }]) {
      await relay({ type: "keyDown", ...sent }, reload);
      prevented.push(contents.prevent("before-input-event", reload));
    }
    await relay({ type: "rawKeyDown", key: "r", modifiers: 2 }, { ...reload, code: "Numpad1" });
    await relay({ type: "keyUp", key: "r", code: "KeyR", modifiers: 2 }, { ...reload, type: "keyUp" });
    prevented.push(contents.prevent("before-input-event", WebViewHostTests.input("t", "KeyT", true, "linux")));

    Assert.areEqual("false,true,false,true,false,true,false,true,false,true,false,false,true", prevented.join(","));
    Assert.areEqual(6, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Key").length);
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public async givesADeclinedShortcutBackToThePageAsPressedWithTheKeysHeldBehindItInOrder(platform: string): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync(undefined, platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent(platform, window.id), ["Mod+T"]);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const isMac = platform === "darwin";
    const mod = isMac ? "meta" : "control";
    const newPage = WebViewHostTests.input("t", "KeyT", true, platform);
    const press = (input: JsonObject): boolean => contents.prevent("before-input-event", input);
    const sent = (): string => contents.inputs.map(t => `${t.type} ${t.keyCode} ${t.modifiers.join("+")}`).join(",");

    const held = [
      press(newPage),
      press({ ...newPage, isAutoRepeat: true }),
      press({ ...newPage, type: "keyUp" }),
      press(WebViewHostTests.input("a", "KeyA", false, platform)),
      press(WebViewHostTests.input("a", "KeyA", false, platform, "keyUp"))
    ];
    const beforeAnswer = sent();
    WebViewHostTests.answer(electron, platform, window, 1, false);
    const beforeReport = sent();
    const isReplayPassed = !press({ ...newPage, code: "KeyQ", modifiers: contents.inputs[0]?.modifiers ?? [] });
    await setImmediate();
    const replayed = sent();
    const passed = [
      press({ ...newPage, isAutoRepeat: true }),
      press(WebViewHostTests.input("a", "KeyA", false, platform, "keyDown", true)),
      press({ ...newPage, type: "keyUp" }),
      press(WebViewHostTests.input("a", "KeyA", false, platform)),
      press(WebViewHostTests.input("a", "KeyA", false, platform, "keyUp")),
      press(WebViewHostTests.input("a", "KeyA", false, platform, "char")),
      press(newPage),
      press({ ...newPage, isAutoRepeat: true }),
      press(WebViewHostTests.input("b", "KeyB", false, platform))
    ];
    contents.inputs.splice(0);
    WebViewHostTests.answer(electron, platform, window, 2, true);

    Assert.areEqual("true,true,true,true,true", held.join(","));
    Assert.areEqual(String.empty, beforeAnswer);
    Assert.areEqual(`keyDown t ${mod}+leftbuttondown+middlebuttondown`, beforeReport);
    Assert.isTrue(isReplayPassed);
    Assert.areEqual(`keyDown t ${mod}+leftbuttondown+middlebuttondown,keyDown t ${mod}+isautorepeat,keyUp t ${mod},keyDown a ,char a ,keyUp a `, replayed);
    Assert.areEqual("false,false,false,false,false,false,true,true,true", passed.join(","));
    Assert.areEqual(`keyDown t ${mod}+isautorepeat,keyDown b ,char b `, sent());
    Assert.areEqual(JSON.stringify([1, 2]), JSON.stringify(WebViewHostTests.shortcuts(window).map(t => t["press"])));
  }

  @TestMethod
  public async passesAKeyTheRelaySendsWhilePressAwaitsItsAnswerToThePageAsTheRelaysUnjudgedAndUncounted(): Promise<void> {
    const declaration = new WebViewDeclaration(WebViewHostTests.KEYS.methods, WebViewHostTests.KEYS.events, WebViewHostTests.KEYS.keys, true);
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: declaration });
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent("linux", window.id), ["Mod+J"]);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const reload = WebViewHostTests.input("r", "KeyR", true, "linux");
    const prevented: boolean[] = [];
    contents.onInput = () => prevented.push(contents.prevent("before-input-event", reload));

    prevented.push(contents.prevent("before-input-event", WebViewHostTests.input("j", "KeyJ", true, "linux")));
    const answering = this.commandAsync(launcher, connection, WebViewAction.Send, "1",
      { method: "Input.dispatchKeyEvent", params: { type: "keyDown", key: "r", code: "KeyR", modifiers: 2 }, timeoutMilliseconds: 1000 });
    await Condition.waitAsync(() => contents.inputs.length > 0);
    contents.inputs.splice(0);
    WebViewHostTests.answer(electron, "linux", window, 1, true);
    await answering;
    const passedOn = contents.inputs.map(t => `${t.type} ${t.keyCode} ${t.modifiers.join("+")}`).join(",");
    contents.emit("input-event", {}, { type: "keyDown" });
    void contents.openWindow("https://example.com/relayed");
    prevented.push(contents.prevent("before-input-event", WebViewHostTests.input("a", "KeyA", false, "linux")));
    contents.emit("input-event", {}, { type: "keyDown" });
    void contents.openWindow("https://example.com/pressed");
    await Condition.waitAsync(() => WebViewHostTests.requested(WebViewHostTests.windowEvents(window)).length === 2);

    Assert.areEqual("true,true,false,false", prevented.join(","));
    Assert.areEqual("keyDown r control+middlebuttondown+rightbuttondown", passedOn);
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Key").length);
    Assert.areEqual("false,true", WebViewHostTests.requested(WebViewHostTests.windowEvents(window)).map(t => String(t["hadRecentInput"])).join(","));
  }

  @TestMethod
  public async givesTheRelaysReleaseHeldBehindAPressToThePageWithoutCountingItForALaterPress(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.KEYS });
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent("linux", window.id), ["Mod+J"]);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const reload = WebViewHostTests.input("r", "KeyR", true, "linux");
    const prevented: boolean[] = [];
    contents.onInput = () => prevented.push(contents.prevent("before-input-event", { ...reload, type: "keyUp" }));

    contents.prevent("before-input-event", WebViewHostTests.input("j", "KeyJ", true, "linux"));
    const answering = this.commandAsync(launcher, connection, WebViewAction.Send, "1",
      { method: "Input.dispatchKeyEvent", params: { type: "keyUp", key: "r", code: "KeyR", modifiers: 2 }, timeoutMilliseconds: 1000 });
    await Condition.waitAsync(() => contents.inputs.length > 0);
    contents.inputs.splice(0);
    WebViewHostTests.answer(electron, "linux", window, 1, true);
    await answering;
    prevented.push(contents.prevent("before-input-event", reload));

    Assert.areEqual("true,false,true", prevented.join(","));
    Assert.areEqual("keyUp r", contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Key").length);
  }

  @TestMethod
  public async tellsThePaneNothingOfAWatchedKeyTheRelaySends(): Promise<void> {
    const declaration = WebViewDeclaration.fromJson({ ...WebViewHostTests.KEYS.toJson(), watchedKeys: [{ name: "pan", keys: ["Space"] }] });
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: declaration });
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    contents.onInput = event => contents.prevent("before-input-event", WebViewHostTests.input(" ", "Space", false, "linux", event.type));
    const send = (type: string): Promise<JsonObject> => this.commandAsync(launcher, connection, WebViewAction.Send, "1",
      { method: "Input.dispatchKeyEvent", params: { type, key: " ", code: "Space" }, timeoutMilliseconds: 1000 });

    await send("rawKeyDown");
    await send("keyUp");
    contents.prevent("before-input-event", WebViewHostTests.input(" ", "Space", false, "linux"));
    await send("keyUp");
    await Condition.waitAsync(() => WebViewHostTests.watched(window).length > 0);
    const whileHeld = WebViewHostTests.watched(window).join(",");
    contents.prevent("before-input-event", WebViewHostTests.input(" ", "Space", false, "linux", "keyUp"));
    await Condition.waitAsync(() => WebViewHostTests.watched(window).length > 1);

    Assert.areEqual("{\"name\":\"pan\",\"isDown\":true}", whileHeld);
    Assert.areEqual("{\"name\":\"pan\",\"isDown\":true},{\"name\":\"pan\",\"isDown\":false}", WebViewHostTests.watched(window).join(","));
  }

  @TestMethod
  public async replaysOnlyAPressItForwardedOnceAndNeverForASenderThatIsNotTheWindow(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent("linux", window.id), ["Mod+T"]);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;

    contents.prevent("before-input-event", WebViewHostTests.input("t", "KeyT", true, "linux"));
    for (const [press, hasRun] of [[2, false], ["1", false], [1.5, false], [null, false], [1, "no"], [1, null]])
      WebViewHostTests.answer(electron, "linux", window, press, hasRun);
    electron.ipcMain.send("desktop:webViewShortcutAnswer", MainProcessStartFixture.trustedEvent("linux", window.id + 1), 1, false);
    const beforeAnswer = contents.inputs.length;
    WebViewHostTests.answer(electron, "linux", window, 1, false);
    WebViewHostTests.answer(electron, "linux", window, 1, false);

    Assert.areEqual(0, beforeAnswer);
    Assert.areEqual("keyDown t control+leftbuttondown+middlebuttondown", contents.inputs.map(t => `${t.type} ${t.keyCode} ${t.modifiers.join("+")}`).join(","));
  }

  @TestMethod
  public async dropsTheAnswerForAViewThatClosedAndGivesNothingBackToAPageThatIsGone(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux", window.id);
    electron.ipcMain.send("desktop:webViewShortcuts", event, ["Mod+T"]);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const closing = WebViewHostTests.view(electron, 0).contents;
    const gone = WebViewHostTests.view(electron, 1).contents;
    const newPage = WebViewHostTests.input("t", "KeyT", true, "linux");
    const typed = WebViewHostTests.input("a", "KeyA", false, "linux");

    const held = [closing.prevent("before-input-event", newPage), closing.prevent("before-input-event", typed), gone.prevent("before-input-event", newPage), gone.prevent("before-input-event", typed)];
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "1");
    WebViewHostTests.answer(electron, "linux", window, 1, false);
    gone.destroyed = true;
    gone.emit("destroyed");
    WebViewHostTests.answer(electron, "linux", window, 2, false);

    Assert.areEqual("true,true,true,true", held.join(","));
    Assert.areEqual(0, closing.inputs.length + gone.inputs.length);
    Assert.areEqual(JSON.stringify([1, 2]), JSON.stringify(WebViewHostTests.shortcuts(window).map(t => t["press"])));
  }

  @TestMethod
  public async relaysEveryKeyUntilTheWindowSetsShortcutsAndKeepsThemOverAListThatIsNotValid(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux", MainProcessStartFixture.firstWindow(electron).id);
    const send = async (): Promise<JsonValue | undefined> => {
      const answer = await this.commandAsync(launcher, connection, WebViewAction.Send, "1",
        { method: "Input.dispatchKeyEvent", params: { type: "keyDown", key: "k", code: "KeyK", modifiers: 2 }, timeoutMilliseconds: 1000 });
      return answer["value"] ?? answer["failure"];
    };

    const before = await send();
    electron.ipcMain.send("desktop:webViewShortcuts", trusted, ["Mod+K"]);
    electron.ipcMain.send("desktop:webViewShortcuts", trusted, "Mod+J");
    electron.ipcMain.send("desktop:webViewShortcuts", trusted, ["Mod+J", 7]);
    electron.ipcMain.send("desktop:webViewShortcuts", trusted, ["Mod+Nope"]);
    const after = await send();

    Assert.areEqual(JSON.stringify([{}, { kind: "ShortcutRefused" }]), JSON.stringify([before, after]));
  }

  @TestMethod
  public async failsARelayCallThatTimesOutIsTooLargeOrThatTheEngineRefuses(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const debuggee = WebViewHostTests.view(electron, 0).contents.debugger;
    const send = (timeoutMilliseconds: number): Promise<JsonObject> =>
      this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds });

    debuggee.replies.set("Page.captureScreenshot", () => new Promise(() => undefined));
    const unanswered = send(1);
    await Condition.waitAsync(() => electron.webViews.clock.pending === 1);
    electron.webViews.clock.advance(1);
    const late = await unanswered;
    debuggee.replies.set("Page.captureScreenshot", () => Promise.resolve({ data: "A".repeat(4 * 1024 * 1024) }));
    const large = await send(1000);
    debuggee.replies.set("Page.captureScreenshot", () => Promise.reject(new Error("Unable to capture screenshot")));
    const refused = await send(1000);
    debuggee.replies.set("Page.captureScreenshot", () => Promise.reject("Target closed."));
    const refusedWithText = await send(1000);
    debuggee.replies.set("Page.captureScreenshot", () => Promise.resolve("text"));
    const shapeless = await send(1000);

    Assert.areEqual(JSON.stringify([
      { kind: "TimedOut" },
      { kind: "TooLarge" },
      { kind: "Protocol", code: -32000, message: "Unable to capture screenshot" },
      { kind: "Protocol", code: -32000, message: "Target closed." },
      { kind: "Protocol", code: -32000, message: "The engine's reply is not an object." }
    ]), JSON.stringify([late, large, refused, refusedWithText, shapeless].map(t => t["failure"])));
  }

  @TestMethod
  public async endsPendingCallsWhenTheViewCrashesItsProfileIsClearedOrItCloses(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    for (let count = 0; count < 3; count += 1)
      await WebViewHostTests.openAsync(electron);
    for (const view of electron.webViews.views)
      view.contents.debugger.replies.set("Page.captureScreenshot", () => new Promise(() => undefined));
    const send = (view: string): void => launcher.listener?.onEvent(new Event(ShellEvents.webViewCommand,
      new WebViewCommand(++this.calls, "browser", WebViewAction.Send, view, { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 10000 }).toJson()));

    send("1");
    send("2");
    await Condition.waitAsync(() => WebViewHostTests.screenshotsSent(electron) === 2);
    WebViewHostTests.view(electron, 0).contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "2");
    send("3");
    await Condition.waitAsync(() => WebViewHostTests.screenshotsSent(electron) === 3);
    const cleared = await this.commandAsync(launcher, connection, WebViewAction.ClearProfile, null, "workspace-1");
    const afterCrash = await this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 10 });
    await Condition.waitAsync(() => WebViewHostTests.answers(connection).length === 5);

    Assert.areEqual(JSON.stringify([{ kind: "Crashed" }, { kind: "ViewClosed" }, { kind: "ProfileCleared" }, null, { kind: "Crashed" }]),
      JSON.stringify(WebViewHostTests.answers(connection).map(t => t["failure"] ?? null)));
    Assert.areEqual(JSON.stringify({ call: this.calls - 1 }), JSON.stringify(cleared));
    Assert.areEqual(1, electron.webViews.session(WebViewHostTests.PARTITION).clears);
    Assert.areEqual(this.calls, afterCrash["call"]);
  }

  @TestMethod
  public async listsOnlyTheModulesOwnViewsAndFailsAProfileClearTheEngineRefuses(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.DECLARATION, notes: new WebViewDeclaration() });
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron, { name: "notes.page", instance: "n1" }, "a", "notes");

    const browser = await this.commandAsync(launcher, connection, WebViewAction.List);
    const notes = await this.commandAsync(launcher, connection, WebViewAction.List, null, null, "notes");
    electron.webViews.session("persist:notes.a").clearFailure = new ProfileNotClearedException();
    const refused = await this.commandAsync(launcher, connection, WebViewAction.ClearProfile, null, "a", "notes");

    Assert.areEqual(JSON.stringify([{ id: "1", module: "browser", pane: WebViewHostTests.PANE, profileKey: "workspace-1" }]), JSON.stringify(browser["value"]));
    Assert.areEqual(JSON.stringify([{ id: "2", module: "notes", pane: { name: "notes.page", instance: "n1" }, profileKey: "a" }]), JSON.stringify(notes["value"]));
    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify(refused["failure"]));
  }

  @TestMethod
  public async appliesAProfilesPrivacyToItsOwnPagesRequestsAndClearsOneSiteOnlyForAModuleThatDeclaresIt(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({
      browser: WebViewDeclaration.fromJson({ privacy: { settings: true } }), notes: WebViewDeclaration.fromJson({ privacy: { partitionConnections: true } }), plain: new WebViewDeclaration(),
      scripts: WebViewDeclaration.fromJson({ privacy: { settings: true, script: true } })
    });
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-2");
    const contents = [WebViewHostTests.view(electron, 0).contents, WebViewHostTests.view(electron, 1).contents];
    const sessions = [electron.webViews.session(WebViewHostTests.PARTITION), electron.webViews.session("persist:browser.workspace-2")];
    const privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, true).toJson();
    const answer = async (index: number, webContentsId: number | undefined): Promise<unknown> => sessions[index]?.answerHeadersAsync(
      { id: 1, url: "https://example.com/a.png", resourceType: "image", requestHeaders: { Accept: "*/*" }, ...Object.isUndefined(webContentsId) ? {} : { webContentsId } });
    const set = (module: string, settings: JsonObject = privacy): Promise<JsonObject> => this.commandAsync(launcher, connection, WebViewAction.SetPrivacy, null, { profileKey: "workspace-1", privacy: settings }, module);
    const clear = (module: string): Promise<JsonObject> => this.commandAsync(launcher, connection, WebViewAction.ClearSiteData, null, { profileKey: "workspace-1", origin: "https://example.com" }, module);
    sessions[0]?.addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com"]);

    const settled = [await set("browser"), await clear("browser"), await set("scripts", { ...privacy, script: "void 0;" })];
    const refused = [await set("notes"), await set("plain"), await set("unknown"), await clear("notes"), await set("browser", { ...privacy, script: "void 0;" })];
    await sessions[0]?.requestAsync({ id: 2, url: "https://example.com/", webContentsId: contents[0]?.id ?? 0, resourceType: "mainFrame" });
    for (const session of sessions)
      session.clearFailure = new ProfileNotClearedException();
    const failed = await clear("browser");

    Assert.areEqual("undefined,undefined,undefined", settled.map(t => String(t["failure"])).join(","));
    Assert.areEqual(JSON.stringify(Array.from({ length: 5 }, () => ({ kind: "NotAllowed" }))), JSON.stringify(refused.map(t => t["failure"])));
    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify(failed["failure"]));
    Assert.areEqual("https://example.com,https://example.com", sessions[0]?.clearedSites.join(","));
    Assert.areEqual(JSON.stringify([{ cancel: false, requestHeaders: { "Accept": "*/*", "Sec-GPC": "1" } }, { cancel: false }, { cancel: false }]),
      JSON.stringify([await answer(0, contents[0]?.id), await answer(0, undefined), await answer(1, contents[1]?.id)]));
    Assert.areEqual(true, contents[0]?.debugger.methods().includes("Network.setCookieControls"));
  }

  @TestMethod
  @TestData("https://[abc]")
  @TestData("https://127.1")
  @TestData("https://0x7f.0.0.1")
  public async refusesToClearASiteWhoseOriginIsNotTheOneItsUrlGives(origin: string): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ privacy: { settings: true } }) });
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);

    const answer = await this.commandAsync(launcher, connection, WebViewAction.ClearSiteData, null, { profileKey: "workspace-1", origin }, "browser");

    Assert.areEqual(JSON.stringify({ kind: "NotAllowed" }), JSON.stringify(answer["failure"]));
    Assert.areEqual(0, session.clearedSites.length);
  }

  @TestMethod
  public async answersWhichSitesStoreSomethingOnlyForAModuleThatDeclaresItAndTellsItsUseOfAPageToTheRuntimeAlone(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({
      browser: WebViewDeclaration.fromJson({ privacy: { siteUse: true } }), notes: WebViewDeclaration.fromJson({ privacy: { settings: true } }), plain: new WebViewDeclaration()
    });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const storage = electron.webViews.session(WebViewHostTests.PARTITION).storage;
    storage.cookieHosts.push("example.com");
    const find = (module: string, origins: readonly string[] = ["https://example.org", "https://www.example.com"]): Promise<JsonObject> =>
      this.commandAsync(launcher, connection, WebViewAction.FindStoredSites, null, { profileKey: "workspace-1", origins: [...origins] }, module);

    const found = await find("browser");
    const refused = [await find("notes"), await find("plain"), await find("unknown"), await find("browser", ["https://127.1"])];
    const dotted = await find("browser", ["https://example.com.", "https://example.com"]);
    storage.failure = new Error("The page is gone.");
    const failed = await find("browser");
    contents.show("https://example.com/a?secret=1");
    contents.inputInPage("mouseDown");
    await Condition.waitAsync(() => WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "PageUsed"));

    Assert.areEqual(JSON.stringify(["https://www.example.com"]), JSON.stringify(found["value"]));
    Assert.areEqual(JSON.stringify(Array.from({ length: 4 }, () => ({ kind: "NotAllowed" }))), JSON.stringify(refused.map(t => t["failure"])));
    Assert.areEqual(JSON.stringify(["https://example.com"]), JSON.stringify(dotted["value"] ?? dotted["failure"]));
    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify(failed["failure"]));
    Assert.areEqual(JSON.stringify([{ origin: "https://example.com" }]), JSON.stringify(WebViewHostTests.runtimeEvents(connection).filter(t => t["kind"] === "PageUsed").map(t => t["details"])));
    Assert.isFalse(WebViewHostTests.windowEvents(window).some(t => t["kind"] === "PageUsed"));
  }

  @TestMethod
  public async answersUnavailableWhenTheSessionOfAnEngineCannotReadWhatSitesStore(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ privacy: { siteUse: true } }) });
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    delete session.openStorageReader;

    const answer = await this.commandAsync(launcher, connection, WebViewAction.FindStoredSites, null, { profileKey: "workspace-1", origins: ["https://example.com"] }, "browser");

    Assert.areEqual(JSON.stringify({ kind: "Unavailable" }), JSON.stringify(answer["failure"]));
    Assert.areEqual(0, session.storage.opened.length);
  }

  @TestMethod
  public async letsThePageThatReadsStorageLoadOnlyItsEmptyDocumentAndOnlyWhileTheQuestionIsOpen(): Promise<void> {
    const [electron, launcher, connection, process] = await WebViewHostTests.startAsync({ browser: WebViewDeclaration.fromJson({ privacy: { siteUse: true } }) });
    await WebViewHostTests.openAsync(electron);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const held = Promise.withResolvers<void>();
    session.storage.hold = held.promise;
    session.storage.contentsId = 77;
    const empty = { id: 1, url: "data:text/html,", webContentsId: 77, resourceType: "mainFrame" };
    const before = await session.requestAsync(empty);

    const asking = this.commandAsync(launcher, connection, WebViewAction.FindStoredSites, null, { profileKey: "workspace-1", origins: ["https://example.com"] }, "browser");
    await Condition.waitAsync(() => session.storage.opened.length === 1);
    const open = [
      await session.requestAsync(empty),
      await session.receiveAsync(empty),
      await session.requestAsync({ ...empty, url: "https://example.com/" }),
      await session.receiveAsync({ ...empty, url: "https://example.com/" }),
      await session.requestAsync({ ...empty, resourceType: "subFrame" }),
      await session.requestAsync({ ...empty, webContentsId: 78 }),
      await session.requestAsync({ id: 1, url: empty.url, resourceType: "mainFrame" })
    ];
    held.resolve();
    const answer = await asking;
    const after = await session.requestAsync(empty);

    Assert.areEqual("false|true,true,false,false,false,false,false|false", [before, open.join(","), after].join("|"));
    Assert.areEqual(JSON.stringify([]), JSON.stringify(answer["value"]));
    Assert.areEqual(4, MainProcessStartFixture.readErrors(process, "A page load was refused").length);
  }

  @TestMethod
  public async passesOnAFailureToReadTheProfileRatherThanAnsweringUnavailable(): Promise<void> {
    const host = new WebViewHost(new UnreadableSessionEngineFixture(), new WebViewOriginCheck(), () => Promise.resolve(new Map([["browser", WebViewHostTests.DECLARATION]])), "linux",
      () => undefined, () => undefined, () => undefined, () => false, () => undefined, () => undefined, () => null, () => undefined, () => undefined, WebViewHostTests.createDownloads(),
      new FakeWebViewFilterCaller(), () => undefined, WebViewHostTests.createSessions(), () => "main", () => Promise.resolve([]), new SiteGate(), WebViewHostTests.createProfiles(), () => undefined,
      WebViewHostTests.createToolsPlace(), new FakeDisplayHost(), null, () => null, () => undefined, () => undefined);

    const thrown = await Assert.throwsAsync(async () => await host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.ClearProfile, null, "a")), RangeError);

    Assert.areEqual(UnreadableSessionEngineFixture.MESSAGE, thrown.message);
  }

  @TestMethod
  public async passesOnAFailureOfTheClearOtherThanTheProfileNotClearedRatherThanAnsweringUnavailable(): Promise<void> {
    const engine = new FakeWebViewEngine();
    engine.readSession(WebViewHostTests.PARTITION).clearFailure = new RangeError("The engine stopped.");
    const host = new WebViewHost(engine, new WebViewOriginCheck(), () => Promise.resolve(new Map([["browser", WebViewHostTests.DECLARATION]])), "linux",
      () => undefined, () => undefined, () => undefined, () => false, () => undefined, () => undefined, () => null, () => undefined, () => undefined, WebViewHostTests.createDownloads(),
      new FakeWebViewFilterCaller(), () => undefined, WebViewHostTests.createSessions(), () => "main", () => Promise.resolve([]), new SiteGate(), WebViewHostTests.createProfiles(), () => undefined,
      WebViewHostTests.createToolsPlace(), new FakeDisplayHost(), null, () => null, () => undefined, () => undefined);

    const thrown = await Assert.throwsAsync(async () => await host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.ClearProfile, null, "workspace-1")), RangeError);

    Assert.areEqual("The engine stopped.", thrown.message);
  }

  @TestMethod
  public async passesDeclaredProtocolEventsToTheRuntimeOnlyCutToTheLimitAndDropsOneThatCantBeCut(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const debuggee = WebViewHostTests.view(electron, 0).contents.debugger;

    debuggee.receive("Page.loadEventFired", { timestamp: 1 });
    debuggee.receive("Page.loadEventFired", { timestamp: 2 }, "child-session");
    debuggee.receive("Page.frameNavigated", { frame: {} });
    debuggee.receive("Page.loadEventFired", { timings: new Array<number>(20_000).fill(12_345), name: "d" });
    debuggee.receive("Page.loadEventFired", { long: "a".repeat(70_000), short: "b", nested: { longer: "c".repeat(80_000) } });
    await Condition.waitAsync(() => WebViewHostTests.runtimeEvents(connection).filter(t => t["kind"] === "Protocol").length === 2);
    const [small, cut] = WebViewHostTests.runtimeEvents(connection).filter(t => t["kind"] === "Protocol");
    const params = WebViewHostTests.json(WebViewHostTests.details(cut)["params"]);

    Assert.areEqual(JSON.stringify({ method: "Page.loadEventFired", params: { timestamp: 1 }, isCut: false }), JSON.stringify(small?.["details"]));
    Assert.isTrue(WebViewHostTests.details(cut)["isCut"] === true);
    Assert.isTrue(Buffer.byteLength(JSON.stringify(cut)) <= 64 * 1024, String(Buffer.byteLength(JSON.stringify(cut))));
    Assert.isTrue(Buffer.byteLength(JSON.stringify(cut)) > 64 * 1024 - 16, String(Buffer.byteLength(JSON.stringify(cut))));
    Assert.areEqual("b", params["short"]);
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Protocol").length);
  }

  @TestMethod
  public async keepsTheLatestEventsOfEachViewUntilTheRuntimeIsReadyAndMarksTheDrop(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    let connect: (connection: FakeRuntimeConnection) => void = () => undefined;
    const launcher = new FakeRuntimeLauncher(new Promise<FakeRuntimeConnection>(resolve => {
      connect = resolve;
    }));
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", WebViewHostTests.DECLARATION]]);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;

    for (let page = 0; page < 300; page += 1)
      contents.show(`https://example.com/${page}`);
    connect(connection);
    await Condition.waitAsync(() => WebViewHostTests.runtimeEvents(connection).length === 257);
    const events = WebViewHostTests.runtimeEvents(connection);

    Assert.areEqual(JSON.stringify({ module: "browser", view: "1", kind: "Dropped", details: { count: 45 } }), JSON.stringify(events[0]));
    Assert.areEqual("https://example.com/44", WebViewHostTests.details(events[1])["address"]);
    Assert.areEqual("https://example.com/299", WebViewHostTests.details(events[256])["address"]);
    Assert.areEqual("64,64,64,64,1", connection.calls.map((t, i) => [t, connection.payloads[i]] as const).filter(t => t[0] === "desktop.webViewEvents")
      .map(t => JsonReader.fromValue(t[1]).readObjectArray("events").length).join(","));
  }

  @TestMethod
  public async closesAWindowsViewsWhenItClosesOrLoadsItsPageAgain(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);

    window.webContents.startLoading();
    const afterReload = WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(",");
    await WebViewHostTests.openAsync(electron);
    window.destroy();
    const debuggee = WebViewHostTests.view(electron, 0).contents.debugger;
    debuggee.lose();
    await setImmediate();

    Assert.areEqual("1,2", afterReload);
    Assert.areEqual("stop", WebViewHostTests.view(electron, 2).contents.calls.join(","));
    Assert.areEqual("1,2", WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
    Assert.areEqual("1,2,3", WebViewHostTests.runtimeEvents(connection).filter(t => t["kind"] === "Closed").map(t => t["view"]).join(","));
    Assert.areEqual("1.3", debuggee.versions.join(","));
  }

  @TestMethod
  public async stopsTheLoadOfAViewsLivePageAndLetsGoOfItsDebuggerWhenItsWindowCloses(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const [first, second] = [WebViewHostTests.view(electron, 0), WebViewHostTests.view(electron, 1)];
    first.contents.destroyed = true;

    window.destroy();

    Assert.areEqual("|stop", [first.contents.calls.join(","), second.contents.calls.join(",")].join("|"));
    Assert.areEqual("0,1", [first.contents.debugger.detaches, second.contents.debugger.detaches].join(","));
  }

  @TestMethod
  public async closesAViewOnceWhenItsWindowLoadsAgainWhileItsPageAttaches(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    let release: (reply: object) => void = () => undefined;
    electron.webViews.prepare = t => {
      t.contents.debugger.replies.set("Page.enable", () => new Promise(resolve => {
        release = resolve;
      }));
    };

    await WebViewHostTests.openUnattachedAsync(electron);
    const view = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    const attaching = WebViewHostTests.attachAsync(electron, "1", view.contents.id);
    await Condition.waitAsync(() => view.contents.debugger.methods().includes("Page.enable"));
    window.webContents.startLoading();
    release({});
    const answer = await attaching;

    Assert.isNull(answer);
    Assert.areEqual("stop", view.contents.calls.join(","));
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "A web view lost its defaults, so it was closed.").length);
  }

  @TestMethod
  public async closesAViewOnceWhenItIsClosedWhileANavigationAttachesAgain(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    let refuse: (error: Error) => void = () => undefined;
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    contents.debugger.lose();
    contents.debugger.replies.set("Page.enable", () => new Promise((_resolve, reject) => {
      refuse = reject;
    }));

    const navigation = Promise.resolve(electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "about:blank"));
    await Condition.waitAsync(() => contents.debugger.methods().filter(t => t === "Page.enable").length === 2);
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "1");
    refuse(new Error("Target closed."));
    const answer = await navigation;
    await setImmediate();

    Assert.areEqual(JSON.stringify({ kind: "Started" }), JSON.stringify(answer));
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(0, MainProcessStartFixture.readErrors(process, "A web view lost its defaults, so it was closed.").length);
  }

  @TestMethod
  public async navigatesACrashedViewAfterAttachingAgainAndClosesTheViewWhenItCant(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const view = WebViewHostTests.view(electron, 0);
    const crash = (): void => {
      view.contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
      view.contents.debugger.lose();
    };
    const navigate = async (): Promise<unknown> => electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "about:blank");
    view.contents.loadFailure = new Error("ERR_ABORTED");

    crash();
    const reattached = await navigate();
    const versions = view.contents.debugger.versions.length;
    crash();
    view.contents.debugger.isRefusingAttach = true;
    const lost = await navigate();

    Assert.areEqual(JSON.stringify([{ kind: "Started" }, { kind: "Started" }]), JSON.stringify([reattached, lost]));
    Assert.areEqual(2, versions);
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "A web view lost its defaults, so it was closed.").length);
    Assert.areEqual("load about:blank,load about:blank,stop", view.contents.calls.join(","));
  }

  @TestMethod
  public async attachesAgainAfterADetachAndClosesTheViewWhenItCantFailingACallMeanwhile(): Promise<void> {
    const [electron, launcher, connection, process] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const debuggee = WebViewHostTests.view(electron, 0).contents.debugger;

    debuggee.lose();
    await Condition.waitAsync(() => debuggee.versions.length === 2);
    const reattached = debuggee.versions.length;
    debuggee.isRefusingAttach = true;
    debuggee.lose();
    launcher.listener?.onEvent(new Event(ShellEvents.webViewCommand,
      new WebViewCommand(++this.calls, "browser", WebViewAction.Send, "1", { method: "Page.captureScreenshot", params: {}, timeoutMilliseconds: 1000 }).toJson()));
    await Condition.waitAsync(() => WebViewHostTests.windowEvents(window).some(t => t["kind"] === "Closed") && WebViewHostTests.answers(connection).length === 1);

    Assert.areEqual(JSON.stringify({ kind: "ViewClosed" }), JSON.stringify(WebViewHostTests.answers(connection)[0]?.["failure"]));
    Assert.areEqual(2, reattached);
    Assert.areEqual(1, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Closed").length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "A web view lost its defaults, so it was closed.").length);
  }

  @TestMethod
  public async logsARuntimeCommandThatIsNotValidAndLeavesItUnanswered(): Promise<void> {
    const [, launcher, connection, process] = await WebViewHostTests.startAsync();

    launcher.listener?.onEvent(new Event(ShellEvents.webViewCommand, { call: 1, module: "browser", action: "open" }));
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The runtime sent a web view command that is not valid, so it was not answered: ").length > 0);

    Assert.areEqual(0, WebViewHostTests.answers(connection).length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The runtime sent a web view command that is not valid, so it was not answered: ").length);
  }

  @TestMethod
  public async passesANewWindowRequestToAModuleThatTakesThemWithItsReferrersOrigin(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.NEW_WINDOWS });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;

    const answers = [
      contents.openWindow("https://example.com/next", "https://example.com/page"),
      contents.openWindow("https://example.net/other", String.empty, "new-window"),
      contents.openWindow("https://example.com/data", "data:text/html,x", "background-tab")
    ];
    await Condition.waitAsync(() => WebViewHostTests.requested(WebViewHostTests.runtimeEvents(connection)).length === 3);

    const expected = JSON.stringify([
      { address: "https://example.com/next", hadRecentInput: false, origin: "https://example.com", disposition: "foreground-tab", fromPress: false, fromLink: false },
      { address: "https://example.net/other", hadRecentInput: false, origin: null, disposition: "new-window", fromPress: false, fromLink: false },
      { address: "https://example.com/data", hadRecentInput: false, origin: null, disposition: "background-tab", fromPress: false, fromLink: false }
    ]);
    Assert.areEqual("false,false,false", answers.map(t => t?.isAllowed).join(","));
    Assert.areEqual(expected, JSON.stringify(WebViewHostTests.requested(WebViewHostTests.windowEvents(window))));
    Assert.areEqual(expected, JSON.stringify(WebViewHostTests.requested(WebViewHostTests.runtimeEvents(connection))));
    Assert.areEqual(0, WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "RequestRefused").length);
  }

  @TestMethod
  public async refusesNewWindowRequestsOverFiveASecondAndAnAddressTooLong(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.NEW_WINDOWS });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    contents.url = "https://example.com/page";

    for (let index = 0; index < 6; index++)
      contents.openWindow(`https://example.com/${index}`);
    electron.webViews.time += 999;
    contents.openWindow("https://example.com/6");
    electron.webViews.time += 1;
    contents.openWindow("https://example.com/7");
    contents.openWindow(`https://example.com/${"a".repeat(32768)}`);
    const atOnce = WebViewHostTests.refusals(window);
    electron.webViews.clock.advance(1000);
    await Condition.waitAsync(() => WebViewHostTests.refusals(window) > 1);

    Assert.areEqual(1, atOnce);
    Assert.areEqual("0,1,2,3,4,7", WebViewHostTests.requested(WebViewHostTests.windowEvents(window)).map(t => String(t["address"]).slice(20)).join(","));
    Assert.areEqual(JSON.stringify(Array.from({ length: 2 }, () => ({ request: "newWindow", origin: "https://example.com" }))),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "RequestRefused").map(t => t["details"])));
  }

  @TestMethod
  public async saysWhetherThePersonsOwnInputReachedTheViewInTheLastFiveSeconds(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.NEW_WINDOWS });
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const send = (fails: boolean): Promise<JsonObject> => {
      contents.onInput = () => {
        contents.inputInPage("rawKeyDown");
        if (fails)
          throw new Error("The page is gone.");
      };
      return this.commandAsync(launcher, connection, WebViewAction.Send, "1", { method: "Input.dispatchKeyEvent", params: { type: "rawKeyDown", key: "k" }, timeoutMilliseconds: 1000 });
    };
    const ask = (): void => void contents.openWindow("https://example.com/next");

    ask();
    contents.inputInPage("mouseUp");
    ask();
    contents.inputInPage("mouseDown");
    electron.webViews.time += 4900;
    ask();
    electron.webViews.time += 200;
    ask();
    await send(false);
    ask();
    await send(true);
    ask();
    contents.inputInPage("keyDown");
    ask();
    await Condition.waitAsync(() => WebViewHostTests.requested(WebViewHostTests.windowEvents(window)).length === 7);

    Assert.areEqual("false,false,true,false,false,false,true", WebViewHostTests.requested(WebViewHostTests.windowEvents(window)).map(t => String(t["hadRecentInput"])).join(","));
  }

  @TestMethod
  public async zoomsAViewByStepsWithinTheEngineLimitsAndReportsEachChangeToTheWindowAlone(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const zoom = (change: unknown, view: string = "1", module: string = "browser"): unknown => electron.ipcMain.invoke("desktop:webViewZoom", event, module, view, change);

    const answers = [zoom(null), zoom("in"), zoom("in"), zoom(0.1), zoom("out"), zoom(7), zoom("in"), zoom("out"), zoom(1.07), zoom("out")];
    const refused = [zoom("sideways"), zoom("1"), zoom(Number.POSITIVE_INFINITY), zoom(1.5, "2"), zoom(1.5, "1", "notes")];
    contents.emit("zoom-changed", {}, "in");
    const afterWheelIn = zoom(null);
    contents.emit("zoom-changed", {}, "out");
    const afterWheelOut = zoom(null);
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    const crashed = [zoom("in"), zoom(2)];

    Assert.areEqual("1,1.1,1.25,0.25,0.25,5,5,4,1.07,1", (await Promise.all(answers)).join(","));
    Assert.areEqual(JSON.stringify([null, null, null, null, null]), JSON.stringify(await Promise.all(refused)));
    Assert.areEqual("1.1,1", [await afterWheelIn, await afterWheelOut].join(","));
    Assert.areEqual("1,1", (await Promise.all(crashed)).join(","));
    Assert.areEqual("zoom 1.1,zoom 1.25,zoom 0.25,zoom 5,zoom 4,zoom 1.07,zoom 1,zoom 1.1,zoom 1", contents.calls.filter(t => t.startsWith("zoom")).join(","));
    Assert.areEqual("1.1,1.25,0.25,5,4,1.07,1,1.1,1",
      WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Zoom").map(t => WebViewHostTests.details(t)["factor"]).join(","));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Zoom"));
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public async zoomsOnThePersonsZoomKeysInTheViewAfterTheAppsShortcuts(platform: string): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.KEYS }, platform);
    const window = MainProcessStartFixture.firstWindow(electron);
    electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent(platform, window.id), ["Mod+0"]);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const isMac = platform === "darwin";
    const press = (key: string, code: string, modifiers: { readonly mod?: boolean; readonly shift?: boolean; readonly alt?: boolean; readonly other?: boolean } = { mod: true },
      type: string = "keyDown"): boolean => {
      const mod = modifiers.mod === true;
      const other = modifiers.other === true;
      return contents.prevent("before-input-event",
        { type, key, code, isAutoRepeat: false, control: isMac ? other : mod, alt: modifiers.alt === true, shift: modifiers.shift === true, meta: isMac ? mod : other });
    };

    const beforeAnswer = [
      press("=", "Equal"),
      press("+", "Equal", { mod: true, shift: true }),
      press("+", "NumpadAdd"),
      press("-", "Minus"),
      press("-", "NumpadSubtract"),
      press("0", "Digit0")
    ];
    WebViewHostTests.answer(electron, platform, window, 1, true);
    const prevented = [
      ...beforeAnswer,
      press("0", "Numpad0"),
      press("+", String.empty),
      press("=", "Equal", {}),
      press("=", "Equal", { mod: true, alt: true }),
      press("=", "Equal", { other: true }),
      press("=", "Equal", { mod: true, other: true }),
      press("a", "KeyA"),
      press("=", "Equal", { mod: true }, "keyUp")
    ];
    await Condition.waitAsync(() => WebViewHostTests.shortcuts(window).length > 0);

    Assert.areEqual("true,true,true,true,true,true,true,true,false,false,false,false,false,false", prevented.join(","));
    Assert.areEqual("zoom 1.1,zoom 1.25,zoom 1.5,zoom 1.25,zoom 1.1,zoom 1,zoom 1.1", contents.calls.filter(t => t.startsWith("zoom")).join(","));
    Assert.areEqual(JSON.stringify(["0"]), JSON.stringify(WebViewHostTests.shortcuts(window).map(t => t["key"])));
  }

  @TestMethod
  public async findsInTheViewStepsThroughTheMatchesAndEndsTheSearchOnANewOneANavigationACrashOrAClose(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const find = (request: unknown, view: string = "1"): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewFind", event, "browser", view, request));
    const found = (requestId: number, active: number, matches: number, finalUpdate: boolean = true): void =>
      contents.emit("found-in-page", {}, { requestId, activeMatchOrdinal: active, matches, finalUpdate });

    const first = find({ text: "cat", matchCase: false });
    found(1, 1, 3, false);
    found(1, 1, 3);
    const next = find("next");
    found(2, 2, 3);
    const previous = find("previous");
    found(3, 3, 3);
    const replaced = find({ text: "dog", matchCase: true });
    const latest = find({ text: "dogs", matchCase: true });
    found(4, 1, 1);
    found(5, -1, 2);
    const ended = find({ text: String.empty, matchCase: false });
    const nextWithoutSearch = find("next");
    found(5, 1, 2);
    const refused = [find("sideways"), find(null), find([]), find({ text: 1, matchCase: false }), find({ text: "cat" }), find({ text: "cat", matchCase: false }, "9")];
    const navigated = find({ text: "cat", matchCase: false });
    contents.show("https://example.com/");
    const crashed = find({ text: "cat", matchCase: false });
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    const afterCrash = find({ text: "cat", matchCase: false });
    const closed = find({ text: "cat", matchCase: false }, "2");
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "2");

    Assert.areEqual(JSON.stringify([{ matches: 3, active: 1 }, { matches: 3, active: 2 }, { matches: 3, active: 3 }, { isEnded: true }, { matches: 2, active: 0 },
      { matches: 0, active: 0 }, { matches: 0, active: 0 }]), JSON.stringify(await Promise.all([first, next, previous, replaced, latest, ended, nextWithoutSearch])));
    Assert.areEqual(JSON.stringify([null, null, null, null, null, null]), JSON.stringify(await Promise.all(refused)));
    Assert.areEqual(JSON.stringify([{ isEnded: true }, { isEnded: true }, { isEnded: true }, null]),
      JSON.stringify(await Promise.all([navigated, crashed, afterCrash, closed])));
    Assert.areEqual([
      "find 1 cat true true false", "find 2 cat true false false", "find 3 cat false false false",
      "stop find clearSelection", "find 4 dog true true true", "stop find clearSelection", "find 5 dogs true true true", "stop find clearSelection",
      "find 6 cat true true false", "stop find clearSelection", "find 7 cat true true false", "stop find clearSelection"
    ].join(","), contents.calls.filter(t => t.includes("find")).join(","));
    Assert.areEqual(JSON.stringify([{ matches: 3, active: 1 }, { matches: 3, active: 2 }, { matches: 3, active: 3 }, { matches: 2, active: 0 }]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Found" && t["view"] === "1").map(t => t["details"])));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Found"));
  }

  @TestMethod
  public async givesAViewTheZoomsOfSitesAndRefusesWhatIsNone(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const zoom = (change: unknown): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewZoom", event, "browser", "1", change));

    const answers = [await zoom({ usual: 1.1, hosts: { "example.com": 1.5 } }), await zoom({ usual: 9 }), await zoom({ hosts: {} })];
    contents.show("https://example.com/");
    answers.push(await zoom(null));

    Assert.areEqual(JSON.stringify([1, null, null, 1.5]), JSON.stringify(answers));
  }

  @TestMethod
  public async putsTheViewsZoomBackWhenANavigationOrARestartedPageLosesIt(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const zoom = (change: unknown): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewZoom", event, "browser", "1", change));

    await zoom(1.25);
    contents.show("https://example.com/");
    contents.zoomFactor = 1;
    contents.show("https://example.org/");
    contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
    contents.zoomFactor = 1;
    contents.show("https://example.org/again");

    Assert.areEqual("zoom 1.25,zoom 1.25,zoom 1.25", contents.calls.filter(t => t.startsWith("zoom")).join(","));
    Assert.areEqual(1.25, contents.zoomFactor);
    Assert.areEqual(1.25, await zoom(null));
  }

  @TestMethod
  public async settlesAFindTheEngineNeverAnswersAsTimedOutAtItsDeadline(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const clock = electron.webViews.clock;
    const find = (request: unknown): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewFind", event, "browser", "1", request));
    let early: unknown;

    const unanswered = find({ text: "cat", matchCase: false }).then(t => {
      early = t;
      return t;
    });
    await Condition.waitAsync(() => clock.pending === 1);
    clock.advance(9999);
    await setImmediate();
    const beforeDeadline = early;
    clock.advance(1);
    const atDeadline = await unanswered;
    const answered = find("next");
    await Condition.waitAsync(() => clock.pending === 1);
    contents.emit("found-in-page", {}, { requestId: 2, activeMatchOrdinal: 2, matches: 3, finalUpdate: true });
    const raced = find("next");
    await Condition.waitAsync(() => clock.pending === 1);
    clock.advance(10_000);
    contents.emit("found-in-page", {}, { requestId: 3, activeMatchOrdinal: 3, matches: 3, finalUpdate: true });

    Assert.isUndefined(beforeDeadline);
    Assert.areEqual(JSON.stringify({ isTimedOut: true }), JSON.stringify(atDeadline));
    Assert.areEqual(JSON.stringify({ matches: 3, active: 2 }), JSON.stringify(await answered));
    Assert.areEqual(JSON.stringify({ matches: 3, active: 3 }), JSON.stringify(await raced));
    Assert.areEqual(0, clock.pending);
    Assert.areEqual("10000,10000,10000", clock.waits.join(","));
    Assert.areEqual(JSON.stringify([{ matches: 3, active: 2 }, { matches: 3, active: 3 }]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "Found").map(t => t["details"])));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "Found"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async waitsForTheRequestsAtTheQuitForALimitedTimeAndNotesACleanEndOnlyWhenAllEnded(hasEnded: boolean): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      await harness.openAsync(null);
      const session = harness.engine.readSession(WebViewHostTests.PARTITION);
      await session.sendHeadersAsync({ id: 7, url: "https://example.com/a.js", resourceType: "script" });
      let isSettled = false;
      harness.host.settleCaches(() => {
        isSettled = true;
      });
      const before = isSettled;
      if (hasEnded)
        session.endRequest(undefined, 7);
      else
        harness.engine.clock.advance(1000);
      await Condition.waitAsync(() => isSettled);

      const text = await readFile(join(harness.profile, "noldova-web-view-cache.txt"), "utf8");

      Assert.areEqual(`false,${hasEnded ? "Ended cleanly" : "In use"}`, [before, text].join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async clearsTheProfilesCacheWhenItsPrivacySettingsChangeButNotAsTheyAreFirstSetOrTheirScriptChanges(): Promise<void> {
    const declaration = new WebViewDeclaration([], [], [], false, [], [], null, new WebViewPrivacyDeclaration(true, false, true));
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), declaration);
    await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const setAsync = async (profileKey: string, cookies: WebViewThirdPartyCookies, script: string | null = null): Promise<number> => {
      const privacy = new WebViewPrivacy(cookies, undefined, undefined, undefined, undefined, script).toJson();
      const answer = await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPrivacy, null, { profileKey, privacy }));
      Assert.isNull(answer.failure);
      return session.clearedAnswers.length;
    };

    const counts = [await setAsync("workspace-1", WebViewThirdPartyCookies.Block), await setAsync("workspace-1", WebViewThirdPartyCookies.Block, "void 0;"),
      await setAsync("workspace-2", WebViewThirdPartyCookies.Block), await setAsync("workspace-2", WebViewThirdPartyCookies.Allow),
      await setAsync("workspace-1", WebViewThirdPartyCookies.Allow)];

    Assert.areEqual("0,0,0,0,1|every site", [counts.join(","), session.clearedAnswers.join(",")].join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async stopsThePageWhoseStoredAnswerOrRedirectCameFromTheNetworkOfThisComputer(isRedirect: boolean): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const guest = await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const stored = { id: 7, url: "https://example.com/a.js", resourceType: "script", fromCache: true };
    const stops = (): number => guest.contents.calls.filter(t => t === "stop").length;
    const answer = (details: { readonly webContentsId?: number; readonly ip: string }): void => isRedirect
      ? session.redirect({ ...stored, ...details, redirectURL: "https://example.com/b.js" }) : session.startResponse({ ...stored, ...details });

    answer({ webContentsId: guest.contents.id, ip: "203.0.113.7" });
    const before = stops();
    answer({ ip: "192.168.1.20" });
    const withoutPage = stops();
    answer({ webContentsId: guest.contents.id, ip: "192.168.1.20" });

    Assert.areEqual("0,0,1|every site,every site", [[before, withoutPage, stops()].join(","), session.clearedAnswers.join(",")].join("|"));
  }

  @TestMethod
  public async restoresTheSessionOfAViewThatAsksForItAfterARestartUntilTheViewsCloseOrProfileClearDropsIt(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using first = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await first.openAsync("tab-1");
      await first.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      const isTwin = Object.isNull(await first.host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1", null, WebViewHostTests.REFUSING, new WebViewHistoryRules("tab-1").toJson()));
      first.host.closeWindow(1);
      await first.settleAsync();
      const kept = await first.filesAsync();

      await using second = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const restored = await second.openAsync("tab-1");
      await second.host.navigateAsync(1, "browser", "1", "https://example.com/home", true);
      const plain = await second.openAsync(null);
      await second.host.navigateAsync(1, "browser", "2", "https://example.com/home");
      second.host.close(1, "browser", "1");
      await second.settleAsync();
      const closed = await second.filesAsync();

      await using third = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const last = await third.openAsync("tab-1");
      await third.host.navigateAsync(1, "browser", "1", "https://example.com/b", true);
      last.contents.show("https://example.com/b");
      third.host.saveSessions(2);
      await third.settleAsync();
      Assert.areEqual(0, await third.filesAsync());
      third.host.saveSessions();
      await third.settleAsync();
      const saved = await third.filesAsync();
      await third.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.ClearProfile, null, "workspace-1"));
      third.host.close(1, "browser", "1", true);
      await third.settleAsync();

      Assert.isTrue(isTwin);
      Assert.areEqual("1,0,1,0", [kept, closed, saved, await third.filesAsync()].join(","));
      Assert.areEqual("restore 0 https://example.com/a ", restored.contents.calls[0]);
      Assert.areEqual("load https://example.com/home", plain.contents.calls[0]);
      Assert.areEqual("load https://example.com/b", last.contents.calls[0]);
      Assert.areEqual(String.empty, [...first.logs, ...second.logs, ...third.logs].join("|"));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData(true, 1)
  @TestData(false, 0)
  public async putsAViewToSleepAndBringsItBackWhereItWasAlsoWhereTheSystemProtectsNoSecrets(isProtected: boolean, files: number): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      harness.storage.hasFixedKey = !isProtected;
      const guest = await harness.openAsync("tab-1");
      const page = new FakeFormPage(guest.contents);
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      page.main.isUnsent = true;

      const awake = await harness.host.sleepAsync(1, "browser", "1", false);
      const said = [await harness.host.sleepAsync(1, "browser", "1", true)];
      page.main.isUnsent = false;
      said.push(await harness.host.sleepAsync(1, "browser", "1", true));
      const isLeft = !guest.contents.destroyed && !guest.contents.calls.includes("close");
      const others = [await harness.host.sleepAsync(2, "browser", "1", false), await harness.host.sleepAsync(1, "notes", "1", false), await harness.host.sleepAsync(1, "browser", "9", false)];
      const asleep = await harness.host.sleepAsync(1, "browser", "1", false);
      const kept = await harness.filesAsync();
      const woken = await harness.openAsync("tab-1");
      await harness.host.navigateAsync(1, "browser", "2", "https://example.com/home", true);

      Assert.areEqual("TypedText,Asleep,true", [...said, isLeft].join(","));
      Assert.areEqual("TypedText,null,null,null,Asleep", [awake, ...others.map(t => String(t)), asleep].join(","));
      Assert.areEqual("true,1", [guest.contents.destroyed, harness.shown.filter(t => t.startsWith("1 Closed")).length].join(","));
      Assert.areEqual(files, kept);
      Assert.isTrue(woken.contents.calls[0]?.startsWith("restore 0 https://example.com/a ") === true, woken.contents.calls[0]);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async savesNothingMoreOfAViewThatMovedFromThatWindow(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await harness.openAsync("tab-1");
      const page = new FakeFormPage(guest.contents);
      page.main.isUnsent = false;
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      const pane = WebViewPane.fromJson({ name: "browser.pane" });
      const views = harness.host.holdForMove(1, [{ pane, accepted: new Set() }]);
      const isSaved = await views.saveAsync();
      const files = [await harness.filesAsync()];
      const required = views.filesWithPage.length;

      harness.host.holdForMove(2, [{ pane, accepted: new Set() }]).release();
      harness.host.holdForMove(1, [{ pane: WebViewPane.fromJson({ name: "browser.other" }), accepted: new Set() }]).release();
      files.push(await harness.filesAsync());
      views.release();
      harness.host.saveSessions(1);
      harness.host.close(1, "browser", "1", true);
      await Condition.waitAsync(async () => await harness.filesAsync() === 0);

      Assert.areEqual("true,1,1,0", [isSaved, ...files, required].join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData("stays", true)
  @TestData("moves on to another page", false)
  @TestData("changes its address itself", false)
  @TestData("is scrolled", false)
  @TestData("closes", false)
  @TestData("is replaced by another of its pane", false)
  @TestData("gets another beside it", false)
  public async knowsWhetherTheViewsAMoveSavedAreStillTheSameAndLetsOnlyThoseGo(way: string, isUnchanged: boolean): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await harness.openAsync("tab-1");
      new FakeFormPage(guest.contents).main.isUnsent = false;
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      const views = harness.host.holdForMove(1, [{ pane: WebViewPane.fromJson({ name: "browser.pane" }), accepted: new Set() }]);
      await views.saveAsync();
      const before = views.isUnchanged;

      if (way === "moves on to another page") {
        await harness.host.navigateAsync(1, "browser", "1", "https://example.com/b");
        guest.contents.show("https://example.com/b");
      }
      else if (way === "changes its address itself")
        guest.contents.showInPage("https://example.com/a#part");
      else if (way === "is scrolled")
        guest.contents.emit("input-event", {}, { type: "mouseWheel" });
      else if (way === "closes" || way === "is replaced by another of its pane")
        harness.host.close(1, "browser", "1", true);
      if (way === "is replaced by another of its pane" || way === "gets another beside it")
        await harness.openAsync("tab-2");
      await harness.settleAsync();
      const now = views.isUnchanged;
      const files = await harness.filesAsync();
      views.release();
      await harness.settleAsync();

      Assert.areEqual(`true,${isUnchanged}`, [before, now].join(","));
      Assert.areEqual(way === "closes" || way === "is replaced by another of its pane" ? files : files - 1, await harness.filesAsync());
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async saysWhatMovingAViewWouldLoseOnlyForAViewOfTheAskingWindow(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await harness.openAsync("tab-1");
      new FakeFormPage(guest.contents).main.isLost = true;
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");

      const losses = [await harness.host.findMoveLossesAsync(1, "browser", "1"), await harness.host.findMoveLossesAsync(2, "browser", "1"), await harness.host.findMoveLossesAsync(1, "browser", "9")];
      const pane = WebViewPane.fromJson({ name: "browser.pane" });
      const saved = [
        await harness.host.holdForMove(1, [{ pane, accepted: new Set() }]).saveAsync(), await harness.host.holdForMove(1, [{ pane, accepted: new Set(["TypedText"]) }]).saveAsync(),
        await harness.host.holdForMove(2, [{ pane, accepted: new Set() }]).saveAsync(), await harness.host.holdForMove(1, [{ pane: WebViewPane.fromJson({ name: "browser.other" }), accepted: new Set() }]).saveAsync()
      ];

      Assert.areEqual('[["TypedText"],null,null]', JSON.stringify(losses));
      Assert.areEqual("false,true,true,true", saved.join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData("shown", "Shown")
  @TestData("download", "Question")
  public async keepsAViewAwakeThatShowsOrAsksAboutADownloadOnlyOnceItsPageIsBeingChecked(way: string, expected: string): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads(folder));
      const { host } = harness;
      const guest = await harness.openAsync("tab-1", new WebViewDownloadRules(WebViewDownloads.ToDownloads, false, true));
      const page = new FakeFormPage(guest.contents);
      await host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      await host.commandAsync(new WebViewCommand(2, "browser", WebViewAction.SetDownloads, "1", WebViewDownloadPermit.Wait));
      const refused = [host.setShown(1, "browser", "1", "true"), host.setShown(1, "notes", "1", true), host.setShown(2, "browser", "1", true)];
      const before = await host.sleepAsync(1, "browser", "1", true);
      page.onRead = () => {
        page.onRead = () => undefined;
        if (way === "shown")
          host.setShown(1, "browser", "1", true);
        else
          harness.engine.readSession(WebViewHostTests.PARTITION).download(new FakeWebViewDownloadItem(), guest.contents.id);
      };

      const answer = await host.sleepAsync(1, "browser", "1", false);
      const isAsked = guest.contents.calls.includes("close");
      harness.downloads.release();

      Assert.areEqual("false,false,false", refused.join(","));
      Assert.areEqual(`Asleep,${expected},false`, [before, answer, isAsked].join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async hearsFromTheViewsOwnWindowThatItShows(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const window = MainProcessStartFixture.firstWindow(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux", window.id);
    const askAsync = (): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:webViewSleep", trusted, "browser", "1", true));

    electron.ipcMain.send("desktop:webViewShown", MainProcessStartFixture.trustedEvent("linux", window.id + 1), "browser", "1", true);
    const before = await askAsync();
    electron.ipcMain.send("desktop:webViewShown", trusted, "browser", "1", true);
    const shown = await askAsync();
    electron.ipcMain.send("desktop:webViewShown", trusted, "browser", "1", false);

    Assert.areEqual("NoSession,Shown,NoSession", [before, shown, await askAsync()].join(","));
  }

  @TestMethod
  @TestData(0, 1)
  @TestData(1, 0)
  public async hearsFromTheViewsOwnWindowAloneThatItsTabIsSelected(sender: number, renewals: number): Promise<void> {
    await WebViewHostTests.runWithProfilesAsync(async electron => {
      const connection = new FakeRuntimeConnection();
      const launcher = new FakeRuntimeLauncher(connection);
      const process = new FakeMainProcessEnvironment("linux");
      process.webViews = new Map([["browser", WebViewDeclaration.fromJson({ permissions: ["Autoplay"] })]]);
      await MainProcessStartFixture.startReadyAsync("linux", launcher, electron, new FakeDeviceIdentity(), process, undefined, undefined, null, true);
      const window = MainProcessStartFixture.firstWindow(electron);
      const trusted = MainProcessStartFixture.trustedEvent("linux", window.id);
      electron.ipcMain.invoke("desktop:windowAction", trusted, "NewWindow");
      await Condition.waitAsync(() => electron.windows.length === 2);
      const selecting = electron.windows[sender];
      Assert.isDefined(selecting);
      await electron.ipcMain.invoke("desktop:webViewPermissionSet", trusted, "browser", "workspace-1", { origin: "https://example.com", permission: "Autoplay", setting: "Allow" });
      await WebViewHostTests.openAsync(electron);
      await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", WebViewHostTests.ALLOWED);
      const countRenewals = (): number => window.webContents.sent.filter(t => t[0] === "desktop:webViewInput" && JSON.stringify(t[1]).includes("Renew")).length;

      electron.ipcMain.send("desktop:webViewSelected", MainProcessStartFixture.trustedEvent("linux", selecting.id), "browser", "1", true);
      const navigated = Promise.resolve(electron.ipcMain.invoke("desktop:webViewNavigate", trusted, "browser", "1", "https://example.com/", false, true, false, false, undefined, undefined, true));
      try {
        if (countRenewals() > 0) {
          const next = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
          electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
          electron.webViews.startsSound(window.webContents.id, WebViewHostTests.PARTITION, "1");
          electron.webViews.attached(window.webContents.id, next.contents);
          await WebViewHostTests.attachAsync(electron, "1", next.contents.id);
        }
        await navigated;

        Assert.areEqual(renewals, countRenewals());
        Assert.areEqual("load https://example.com/", SoundHostHarness.loadsOf(WebViewHostTests.view(electron, renewals)));
      }
      finally {
        electron.ipcMain.send("desktop:webViewClose", trusted, "browser", "1");
        await navigated;
      }
    });
  }

  @TestMethod
  public async answersWhatAMoveWouldLoseOnlyToATrustedPage(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    await WebViewHostTests.openAsync(electron);
    const trusted = MainProcessStartFixture.trustedEvent("linux", MainProcessStartFixture.firstWindow(electron).id);

    const answers = await Promise.all([trusted, { ...trusted, senderFrame: null }].map(t => electron.ipcMain.invoke("desktop:webViewMoveLosses", t, "browser", "1")));

    Assert.areEqual("true,false", answers.map(t => Array.isArray(t)).join(","));
  }

  @TestMethod
  public async keepsAViewWhoseWindowAsksForItsPageAgainWhileItsSessionIsWritten(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await harness.openAsync("tab-1");
      new FakeFormPage(guest.contents);
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      const asked = Promise.withResolvers<JsonObject | null>();
      guest.contents.onClose = () => {
        guest.contents.endPage();
        asked.resolve(setImmediate().then(() => harness.host.attachAsync(1, "browser", "1", guest.contents.id)));
      };

      const answer = await harness.host.sleepAsync(1, "browser", "1", false);

      Assert.areEqual('{"isAttached":true}', JSON.stringify(await asked.promise));
      Assert.areEqual("Asleep", answer);
      Assert.areEqual(1, await harness.filesAsync());
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async answersNothingForAViewThatClosesWhileItIsAskedToSleep(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await harness.openAsync("tab-1");
      new FakeFormPage(guest.contents);
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      guest.contents.onClose = () => harness.host.close(1, "browser", "1");

      const answer = await harness.host.sleepAsync(1, "browser", "1", false);
      await harness.settleAsync();

      Assert.isNull(answer);
      Assert.areEqual(0, await harness.filesAsync());
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async takesASiteOrEverythingOutOfTheKeptSessionsOfAProfileAndAnOpenViewWritesNothingOfItBack(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const site = { profileKey: "workspace-1", entries: { hosts: ["example.com"] } };
      await using first = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await first.openAsync("tab-1");
      await first.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      first.host.saveSessions();
      await first.settleAsync();
      const counts = [await first.filesAsync()];

      const removed = await first.removeAsync(site);
      first.host.saveSessions();
      await first.settleAsync();
      counts.push(await first.filesAsync());
      guest.contents.showInPage("https://example.com/a?part=2");
      first.host.saveSessions();
      await first.settleAsync();
      counts.push(await first.filesAsync());
      guest.contents.show("https://example.org/b");
      first.host.saveSessions();
      await first.settleAsync();
      counts.push(await first.filesAsync());
      const cleared = await first.removeAsync();
      first.host.closeWindow(1);
      await first.settleAsync();
      counts.push(await first.filesAsync());

      Assert.areEqual("1,0,0,1,0", counts.join(","));
      Assert.areEqual("null,null", [removed, cleared].map(t => String(t.failure)).join(","));
      Assert.isFalse(first.told.some(t => t.includes("ProfileCleared")));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData("example.com", "load https://example.com/home")
  @TestData("example.org", "restore 0 https://example.com/a ")
  public async opensAViewWithoutTheSiteTakenOutBeforeItsPageLoaded(host: string, call: string): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using first = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await first.openAsync("tab-1");
      await first.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      first.host.closeWindow(1);
      await first.settleAsync();
      await using second = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const opened = await second.openAsync("tab-1");

      await second.removeAsync({ profileKey: "workspace-1", entries: { hosts: [host] } });
      await second.host.navigateAsync(1, "browser", "1", "https://example.com/home", true);

      Assert.areEqual(call, opened.contents.calls[0]);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData(false, "restore 0 https://example.com/b ")
  @TestData(true, "load https://example.com/home")
  public async takesOutOfAViewThatIsJustOpeningOnlyWhatTheCallNames(isAll: boolean, call: string): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using first = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await first.openAsync("tab-1");
      await first.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      guest.contents.show("https://example.com/b");
      first.host.closeWindow(1);
      await first.settleAsync();
      await using second = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const answer = Promise.withResolvers<boolean>();
      second.storage.answer = answer.promise;

      const opening = second.openAsync("tab-1");
      await Condition.waitAsync(() => second.storage.asks > 0);
      const removing = second.removeAsync(isAll ? "workspace-1" : { profileKey: "workspace-1", entries: { addresses: ["https://example.com/a"] } });
      await setImmediate();
      answer.resolve(true);
      const opened = await opening;
      await removing;
      await second.host.navigateAsync(1, "browser", "1", "https://example.com/home", true);

      Assert.areEqual(call, opened.contents.calls[0]);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async saysThatASiteCouldNotBeTakenOutOfTheKeptSessions(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      await FolderCreation.createAsync(join(harness.profile, "noldova-web-view-sessions", "0-folder.session", "inner"));

      const answer = await harness.removeAsync({ profileKey: "workspace-1", entries: { addresses: ["https://example.com/"] } });

      Assert.areEqual(WebViewFailureKind.Unavailable, answer.failure?.kind);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async opensAViewWithACopyOfAnotherOpenViewsHistoryAndNoneOfAViewItDoesntFindOrAfterAClear(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const source = await harness.openAsync(null, undefined, undefined, true);
    await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
    source.contents.show("https://example.com/a");
    source.contents.show("https://example.com/b");
    const before = source.contents.calls.join("|");

    const copy = await harness.openAsync(null, undefined, undefined, false, "1");
    await harness.host.navigateAsync(1, "browser", "2", "https://example.com/home", true);
    const missing = await harness.openAsync(null, undefined, undefined, false, "9");
    await harness.host.navigateAsync(1, "browser", "3", "https://example.com/home", true);
    await harness.clearAsync();
    const cleared = await harness.openAsync(null, undefined, undefined, false, "1");
    await harness.host.navigateAsync(1, "browser", "4", "https://example.com/home", true);

    Assert.areEqual("restore 1 https://example.com/a  https://example.com/b ", copy.contents.calls[0]);
    Assert.areEqual("load https://example.com/home", missing.contents.calls[0]);
    Assert.areEqual("load https://example.com/home", cleared.contents.calls[0]);
    Assert.areEqual(before, source.contents.calls.join("|"));
  }

  @TestMethod
  public async givesAClosedViewsHistoryToOneLaterViewAndNoneOfAViewThatDidntAskOrOnlyLetGo(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const openAsync = async (view: string, historyOf: string | null, keepsClosedHistory: boolean): Promise<FakeWebView> => {
      const guest = await harness.openAsync(null, undefined, undefined, true, historyOf, false, keepsClosedHistory);
      await harness.host.navigateAsync(1, "browser", view, "https://example.com/home", true);
      return guest;
    };
    for (const [view, keeps] of [["1", true], ["2", false], ["3", true]] as const) {
      const guest = await openAsync(view, null, keeps);
      guest.contents.show("https://example.com/a");
      guest.contents.show("https://example.com/b");
      harness.host.close(1, "browser", view, view === "3");
    }

    const firsts = [await openAsync("4", "1", false), await openAsync("5", "1", false), await openAsync("6", "2", false), await openAsync("7", "3", false)].map(t => t.contents.calls[0]);

    Assert.areEqual("restore 1 https://example.com/a  https://example.com/b ", firsts[0]);
    Assert.areEqual(Array.from({ length: 3 }, () => "load https://example.com/home").join("|"), firsts.slice(1).join("|"));
  }

  @TestMethod
  public async keepsAClosedViewsHistoryWhenTheWindowClosesBeforeTheViewThatAskedForItOpened(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const first = await harness.openAsync(null, undefined, undefined, false, null, false, true);
    await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a", true);
    first.contents.show("https://example.com/a");
    harness.host.close(1, "browser", "1");
    let closes = 0;
    Object.defineProperty(harness.engine.readSession(WebViewHostTests.PARTITION), "folder", {
      get: () => {
        if (closes === 0)
          harness.host.closeWindow(1);
        closes += 1;
        return null;
      }
    });

    const lost = await harness.host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1", null, undefined, new WebViewHistoryRules("tab-2", false, "1").toJson());
    const calls: (string | undefined)[] = [];
    for (const view of ["3", "4"]) {
      const guest = await harness.openAsync(null, undefined, undefined, false, "1");
      await harness.host.navigateAsync(1, "browser", view, "https://example.com/home", true);
      calls.push(guest.contents.calls[0]);
    }

    Assert.isNull(lost);
    Assert.isTrue(closes > 0);
    Assert.areEqual("restore 0 https://example.com/a |load https://example.com/home", calls.join("|"));
  }

  @TestMethod
  public async givesTheHistoryOfAViewThatOnlyKeepsItForALaterOneAlsoWhenItsPageIsGone(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const openAsync = async (view: string, historyOf: string | null): Promise<FakeWebView> => {
      const guest = await harness.openAsync(null, undefined, undefined, false, historyOf, false, true);
      await harness.host.navigateAsync(1, "browser", view, "https://example.com/home", true);
      return guest;
    };
    const first = await openAsync("1", null);
    first.contents.show("https://example.com/a");
    harness.host.close(1, "browser", "1");

    const second = await openAsync("2", "1");
    second.contents.destroyed = true;
    harness.host.close(1, "browser", "2");
    const third = await openAsync("3", "2");

    Assert.areEqual("restore 0 https://example.com/a ", second.contents.calls[0]);
    Assert.areEqual("restore 0 https://example.com/a ", third.contents.calls[0]);
  }

  @TestMethod
  @TestData(false, "restore 0 https://example.com/a ")
  @TestData(true, "load https://example.com/home")
  public async givesAClosedViewsHistoryToALaterViewButNotToTheNextRuntimesAlsoWhenItWasClosedBetweenTheTwo(isBetween: boolean, call: string): Promise<void> {
    const [first, second] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    second.answers.set("desktop.readWebViewBlockedPorts", Response.success("r", { serial: 1, ports: [] }));
    const launcher = new FakeRuntimeLauncher(first, second);
    const [electron] = await WebViewHostTests.startWithAsync(launcher);
    const event = MainProcessStartFixture.trustedEvent("linux");
    const openAsync = async (view: string, historyOf: string | null, connection: FakeRuntimeConnection): Promise<FakeWebView> => {
      await electron.ipcMain.invoke("desktop:webViewOpen", event, "browser", WebViewHostTests.PANE, "workspace-1", null, new WebViewDownloadRules().toJson(), new WebViewHistoryRules(null, false, historyOf, false, true).toJson());
      electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
      await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, view, ["https://example.com"]);
      const windowId = MainProcessStartFixture.firstWindow(electron).webContents.id;
      const guest = electron.webViews.createGuest(windowId, WebViewHostTests.PARTITION);
      const isPristine = electron.webViews.claim(windowId, WebViewHostTests.PARTITION, view);
      electron.webViews.attached(windowId, guest.contents);
      if (!isPristine)
        await WebViewHostTests.attachAsync(electron, view, guest.contents.id);
      return guest;
    };
    const closing = await openAsync("1", null, first);
    await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "1", "https://example.com/a", true);
    closing.contents.show("https://example.com/a");

    if (isBetween)
      launcher.listener?.onDisconnected(null);
    electron.ipcMain.send("desktop:webViewClose", event, "browser", "1");
    if (isBetween)
      await Condition.waitAsync(() => WebViewHostTests.portAcknowledgements(second).length === 1);
    const later = await openAsync("2", "1", isBetween ? second : first);
    await electron.ipcMain.invoke("desktop:webViewNavigate", event, "browser", "2", "https://example.com/home", true);

    Assert.areEqual(call, later.contents.calls[0]);
  }

  @TestMethod
  @TestData("clear")
  @TestData("clear files")
  @TestData("remove")
  @TestData("remove another site")
  @TestData("drop")
  public async dropsAClosedViewsHistoryWithTheProfileTheSiteOrTheRuntime(way: string): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const source = await harness.openAsync(null, undefined, undefined, true, null, false, true);
    await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
    source.contents.show("https://example.com/a");
    harness.host.close(1, "browser", "1");

    if (way === "drop")
      harness.host.dropClosed();
    else if (way.startsWith("clear"))
      await harness.clearAsync(way === "clear" ? undefined : { profileKey: "workspace-1", kinds: ["SavedFiles"] });
    else
      await harness.removeAsync({ profileKey: "workspace-1", entries: { hosts: [way === "remove" ? "example.com" : "example.org"] } });
    const later = await harness.openAsync(null, undefined, undefined, true, "1");
    await harness.host.navigateAsync(1, "browser", "2", "https://example.com/home", true);

    Assert.areEqual(way === "clear files" || way === "remove another site" ? "restore 0 https://example.com/a " : "load https://example.com/home", later.contents.calls[0]);
  }

  @TestMethod
  public async opensACopyWithoutTheSiteTakenOutOfTheViewItCopies(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const source = await harness.openAsync(null, undefined, undefined, true);
    await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
    source.contents.show("https://example.org/a");
    source.contents.show("https://example.com/b");

    await harness.removeAsync({ profileKey: "workspace-1", entries: { hosts: ["example.org"] } });
    const copy = await harness.openAsync(null, undefined, undefined, true, "1");
    await harness.host.navigateAsync(1, "browser", "2", "https://example.com/home", true);

    Assert.areEqual("restore 0 https://example.com/b ", copy.contents.calls[0]);
  }

  @TestMethod
  @TestData(true, "state of https://example.com/a")
  @TestData(false, String.empty)
  public async copiesTheFormTextOfAViewThatKeepsItButNoneOfAPageWithASecret(keepsFormText: boolean, text: string): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const source = await harness.openAsync(null, undefined, undefined, keepsFormText);
    const page = new FakeFormPage(source.contents);
    const showAsync = async (url: string): Promise<void> => {
      Assert.isTrue(await harness.engine.readSession(WebViewHostTests.PARTITION).receiveAsync({ id: 1, url, webContentsId: source.contents.id, resourceType: "mainFrame", method: "GET", ip: "93.184.216.34" }));
      source.contents.show(url);
    };
    await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");

    await showAsync("https://example.com/a");
    const clean = await harness.openAsync(null, undefined, undefined, false, "1");
    await harness.host.navigateAsync(1, "browser", "2", "https://example.com/home", true);
    page.main.loader = "load-2";
    page.main.state = "Secret";
    await showAsync("https://example.com/b");
    const secret = await harness.openAsync(null, undefined, undefined, false, "1");
    await harness.host.navigateAsync(1, "browser", "3", "https://example.com/home", true);

    Assert.areEqual(`restore 0 https://example.com/a ${text}`, clean.contents.calls[0]);
    Assert.areEqual(`restore 1 https://example.com/a ${text} https://example.com/b `, secret.contents.calls[0]);
  }

  @TestMethod
  public async copiesNoHistoryIntoAnotherProfileOrWindow(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const source = await harness.openAsync(null);
    await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
    source.contents.show("https://example.com/a");
    const rules = new WebViewHistoryRules(null, false, "1").toJson();

    await harness.host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-2", null, WebViewHostTests.REFUSING, rules);
    const other = harness.engine.createGuest(1, "persist:browser.workspace-2");
    harness.engine.session("persist:browser.workspace-2").addresses.set("example.com", ["93.184.216.34"]);
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, "2", ["https://example.com"]));
    await harness.host.attachAsync(1, "browser", "2", other.contents.id);
    await harness.host.navigateAsync(1, "browser", "2", "https://example.com/home", true);

    Assert.isFalse(other.contents.calls.some(t => t.startsWith("restore")));
    Assert.isTrue(other.contents.calls.includes("load https://example.com/home"));
  }

  @TestMethod
  public async opensTheSitesInATemporarySessionWhileTheirSavedSignInsCantBeRead(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const declaration = new WebViewDeclaration([], [], [], false, [], [], null, new WebViewPrivacyDeclaration(true, false, false, true), false, null, false, [WebViewPermission.Camera]);
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads(), declaration);
      await CookiesFileFixture.writeAsync(join(harness.profile, "Cookies"), ["v11abc"]);
      await FolderCreation.createAsync(join(harness.profile, "noldova-web-view-sessions"));
      await writeFile(join(harness.profile, "noldova-web-view-sessions", "kept.session"), "sealed");
      const sounds = join(harness.profile, "noldova-web-view-sound-sites.json");
      await writeFile(sounds, '{"sites":["example.com"]}');
      harness.storage.hasFixedKey = true;
      const site = { profileKey: "workspace-1", origin: "https://example.com" };
      const camera = { origin: "https://example.com", permission: "Camera", setting: "Allow" };

      const isSet = await harness.host.setPermissionAsync("browser", "workspace-1", camera);
      const opened = await harness.host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1");
      harness.engine.session("browser.workspace-1").addresses.set("example.com", ["93.184.216.34"]);
      const guest = await harness.openAsync(null, undefined, "browser.workspace-1");
      await harness.host.navigateAsync(1, "browser", "2", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      const refused = [await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.ClearSiteData, null, site)),
        await harness.host.commandAsync(new WebViewCommand(2, "browser", WebViewAction.FindStoredSites, null, { profileKey: "workspace-1", origins: ["https://example.com"] }))];
      const isKeptOpen = !Object.isNull(harness.engine.session(WebViewHostTests.PARTITION).deviceHandler);
      const permissions = await harness.host.readPermissionsAsync("browser", "workspace-1");
      const files = await harness.filesAsync();
      const keptSounds = await readFile(sounds, "utf8");
      const cleared = await harness.clearAsync();
      const areSoundsGone = await FilePresence.isMissingAsync(sounds);
      const sessions = ["browser.workspace-1", WebViewHostTests.PARTITION].map(t => harness.engine.session(t).clears);

      Assert.isTrue(isSet);
      Assert.areEqual("browser.workspace-1", opened?.["partition"]);
      Assert.areEqual("true", [...new Set(harness.temporaryNotes)].join(","));
      Assert.areEqual("Unavailable,Unavailable", refused.map(t => t.failure?.kind).join(","));
      Assert.isFalse(isKeptOpen);
      Assert.areEqual(JSON.stringify([camera]), JSON.stringify(permissions));
      Assert.areEqual("1,0", [files, await harness.filesAsync()].join(","));
      Assert.areEqual('{"sites":["example.com"]},true', [keptSounds, areSoundsGone].join(","));
      Assert.isNull(cleared.failure);
      Assert.areEqual("1,1", sessions.join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData("all", true, true)
  @TestData("SiteData", true, false)
  @TestData("Permissions", false, true)
  @TestData("SiteData,Permissions", true, true)
  @TestData("SavedFiles", false, false)
  @TestData("SavedFiles,Permissions", false, true)
  public async clearsTheKindsOfAProfileTheModuleNamesAndKeepsTheOther(kinds: string, clearsSites: boolean, clearsPermissions: boolean): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const declaration = new WebViewDeclaration([], [], [], false, [], [], null, null, false, null, false, [WebViewPermission.Camera]);
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads(), declaration);
      const camera = { origin: "https://example.com", permission: "Camera", setting: "Allow" };
      const isSet = await harness.host.setPermissionAsync("browser", "workspace-1", camera);
      const guest = await harness.openAsync("tab-1");
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      harness.host.saveSessions();
      await harness.settleAsync();
      const before = await harness.filesAsync();

      const cleared = await harness.clearAsync(kinds === "all" ? "workspace-1" : { profileKey: "workspace-1", kinds: kinds.split(",") });

      await using later = new SessionHostHarness(folder, WebViewHostTests.createDownloads(), declaration);
      const kept = [harness, later].map(t => t.host.readPermissionsAsync("browser", "workspace-1"));
      Assert.isTrue(isSet);
      Assert.isNull(cleared.failure);
      Assert.areEqual(clearsSites ? "1,0" : "1,1", [before, await harness.filesAsync()].join(","));
      Assert.areEqual(clearsSites ? 1 : 0, harness.engine.session(WebViewHostTests.PARTITION).clears);
      Assert.areEqual(clearsSites, harness.shown.some(t => t.includes("ProfileCleared")));
      Assert.areEqual(JSON.stringify(Array.from({ length: 2 }, () => clearsPermissions ? [] : [camera])), JSON.stringify(await Promise.all(kept)));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData("all", "1|every site")
  @TestData("SiteData", "1|")
  @TestData("Permissions", "0|")
  @TestData("SavedFiles", "0|every site")
  @TestData("SavedFiles,Permissions", "0|every site")
  public async clearsTheSavedFilesAloneOnlyWhenTheModuleNamesThem(kinds: string, expected: string): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);

    const cleared = await harness.clearAsync(kinds === "all" ? "workspace-1" : { profileKey: "workspace-1", kinds: kinds.split(",") });

    Assert.isNull(cleared.failure);
    Assert.areEqual(expected, [session.clears, session.clearedAnswers.join(",")].join("|"));
  }

  @TestMethod
  public async failsWhenTheSavedFilesOfAProfileCantBeCleared(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    await harness.openAsync(null);
    harness.engine.readSession(WebViewHostTests.PARTITION).clearFailure = new ProfileNotClearedException();

    const answer = await harness.clearAsync({ profileKey: "workspace-1", kinds: ["SavedFiles"] });

    Assert.areEqual("Unavailable", answer.failure?.kind);
  }

  @TestMethod
  public async dropsTheSessionsOfPanesTheWindowNoLongerHasOpenAndRefusesAListItCantRead(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await harness.openAsync("tab-1");
      await harness.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      harness.host.close(1, "browser", "1", true);

      const answers = [harness.host.keepPanes(1, [WebViewHostTests.PANE]), harness.host.keepPanes(1, "none"), harness.host.keepPanes(1, [{}]), harness.host.keepPanes(9, [])];
      await harness.settleAsync();
      const kept = await harness.filesAsync();
      const dropped = harness.host.keepPanes(1, [{ name: "browser.other" }]);
      await harness.settleAsync();

      Assert.areEqual("true,false,false,false,true", [...answers, dropped].join(","));
      Assert.areEqual("1,0", [kept, await harness.filesAsync()].join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async opensOneOfTwoViewsThatAskForTheSameSessionAtOnce(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const { host } = harness;

      const opened = await Promise.all(["tab-1", "tab-1", "tab-2"].map(t => host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1", null, WebViewHostTests.REFUSING, new WebViewHistoryRules(t).toJson())));

      Assert.areEqual(1, opened.slice(0, 2).filter(t => !Object.isNull(t)).length);
      Assert.isNotNull(opened[2]);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async opensAViewThatKeepsNoSessionWhenItsWindowHasNoKey(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads());

      const opened = await harness.host.openAsync(2, "browser", WebViewHostTests.PANE, "workspace-1", null, WebViewHostTests.REFUSING, new WebViewHistoryRules("tab-1").toJson());
      harness.host.closeWindow(2);
      await harness.settleAsync();

      Assert.isNotNull(opened);
      Assert.areEqual(0, await harness.filesAsync());
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData(false, "2,0,1,restore 0 https://example.com/new ")
  @TestData(true, "2,0,0,load https://example.com/home")
  public async bringsTheOldSessionOfAViewThatStartsFreshBackNeitherThenNorAtTheNextStart(isLocked: boolean, expected: string): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using first = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      for (const [view, key] of [["1", "tab-1"], ["2", "tab-2"]] as const) {
        const guest = await first.openAsync(key);
        await first.host.navigateAsync(1, "browser", view, "https://example.com/old");
        guest.contents.show("https://example.com/old");
      }
      first.host.closeWindow(1);
      await first.settleAsync();
      const counts = [await first.filesAsync()];
      await using second = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      second.storage.hasFixedKey = isLocked;
      const guest = await second.openAsync("tab-1", undefined, undefined, false, null, true);
      await second.openAsync("tab-2", undefined, undefined, false, null, true);
      await second.settleAsync();
      counts.push(await second.filesAsync());
      await second.host.navigateAsync(1, "browser", "1", "https://example.com/new", true);
      const opened = guest.contents.calls.filter(t => !t.startsWith("close")).join(",");
      guest.contents.show("https://example.com/new");
      second.host.closeWindow(1);
      await second.settleAsync();
      counts.push(await second.filesAsync());
      await using third = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const reopened = await third.openAsync("tab-1");
      await third.host.navigateAsync(1, "browser", "1", "https://example.com/home", true);

      Assert.areEqual("load https://example.com/new", opened);
      Assert.isTrue([...counts, reopened.contents.calls[0]].join(",").startsWith(expected), [...counts, reopened.contents.calls[0]].join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  @TestData(true, "1,0,load https://example.com/home")
  @TestData(false, "1,1,restore 0 https://example.com/old ")
  public async dropsTheOldSessionOfAViewThatStartsFreshInATemporarySessionTooAndKeepsAnothers(startsFresh: boolean, expected: string): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using first = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const old = await first.openAsync("tab-1");
      await first.host.navigateAsync(1, "browser", "1", "https://example.com/old");
      old.contents.show("https://example.com/old");
      first.host.closeWindow(1);
      await first.settleAsync();
      const counts = [await first.filesAsync()];
      await CookiesFileFixture.writeAsync(join(first.profile, "Cookies"), ["v11abc"]);
      await using second = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      second.storage.hasFixedKey = true;
      const guest = await second.openAsync("tab-1", undefined, "browser.workspace-1", false, null, startsFresh);
      second.engine.session("browser.workspace-1").addresses.set("example.com", ["93.184.216.34"]);
      await second.host.navigateAsync(1, "browser", "1", "https://example.com/new", true);
      guest.contents.show("https://example.com/new");
      second.host.closeWindow(1);
      await second.settleAsync();
      counts.push(await second.filesAsync());
      await rm(join(first.profile, "Cookies"));
      await using third = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const reopened = await third.openAsync("tab-1");
      await third.host.navigateAsync(1, "browser", "1", "https://example.com/home", true);

      const actual = [...counts, reopened.contents.calls[0]].join(",");
      Assert.areEqual("true", [...new Set(second.temporaryNotes)].join(","));
      Assert.isTrue(actual.startsWith(expected), actual);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async restoresAndKeepsNothingFromBeforeAClearThatCameWhileTheViewWasOpening(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await using first = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const guest = await first.openAsync("tab-1");
      await first.host.navigateAsync(1, "browser", "1", "https://example.com/a");
      guest.contents.show("https://example.com/a");
      first.host.closeWindow(1);
      await first.settleAsync();
      const kept = await first.filesAsync();
      await using second = new SessionHostHarness(folder, WebViewHostTests.createDownloads());
      const cleared: Promise<WebViewAnswered>[] = [];
      second.storage.onDecrypt = () => {
        cleared.push(second.clearAsync());
      };

      const reopened = await second.openAsync("tab-1");
      await second.host.navigateAsync(1, "browser", "1", "https://example.com/home", true);
      const answers = await Promise.all(cleared);
      await second.settleAsync();

      Assert.areEqual(1, kept);
      Assert.areEqual("null", answers.map(t => JSON.stringify(t.failure)).join(","));
      Assert.areEqual("load https://example.com/home", reopened.contents.calls.join(","));
      Assert.areEqual(0, await second.filesAsync());
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async failsAProfileClearWhoseKeptSessionsCantBeRemovedButStillClearsTheRest(): Promise<void> {
    const harness = new SessionHostHarness("\0", WebViewHostTests.createDownloads());

    const answered = await harness.clearAsync();

    Assert.areEqual("Unavailable", answered.failure?.kind);
    Assert.areEqual(1, harness.engine.readSession(WebViewHostTests.PARTITION).clears);
    Assert.areEqual(8, harness.logs.length);
    Assert.areEqual(2, harness.logs.filter(t => t.startsWith("The cookies of module \"browser\" can't be read, so they count as protected: ")).length);
    Assert.areEqual(1, harness.logs.filter(t => t.startsWith("Whether a profile's cache ended cleanly could not be kept: ")).length);
    Assert.areEqual("read,saved", harness.logs.flatMap(u => /^The permissions of browser's sites could not be (read|saved), /.exec(u)?.[1] ?? []).join(","));
    Assert.areEqual("read,saved", harness.logs.flatMap(u => /^The sites of browser that may start their sound could not be (read|saved), /.exec(u)?.[1] ?? []).join(","));
  }

  @TestMethod
  public async refusesASessionKeyThatIsntOne(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());

    const answers = await Promise.all(["", "tab 1", "../tab", "a".repeat(65), 1].map(t => harness.host.openAsync(1, "browser", WebViewHostTests.PANE, "workspace-1", null, WebViewHostTests.REFUSING, { ...new WebViewHistoryRules().toJson(), sessionKey: t })));

    Assert.areEqual("null,null,null,null,null", answers.map(t => String(t)).join(","));
  }

  @TestMethod
  public async routesAPopUpsRequestsByItsOwnContentsToItsOwnTabsAllowedSitesSoOneSitesRuleCantReachAnotherSitesPopUp(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const first = await harness.openAsync(null);
    const second = await harness.openAsync(null);
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetAllowedOrigins, "2", ["https://example.net"]));
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    session.addresses.set("example.net", ["93.184.215.14"]);
    const fromFirst = new FakePopUpWindow(801);
    const fromSecond = new FakePopUpWindow(802);
    const open = (guest: FakeWebView, popUp: FakePopUpWindow, url: string): void => {
      guest.contents.inputInPage("mouseDown");
      guest.contents.openWindow(url, "https://example.com/", "new-window", "popup")?.open?.(popUp);
    };
    const page = (id: number, url: string, contentsId: number, resourceType: string = "mainFrame"): Promise<boolean> => session.requestAsync({ id, url, webContentsId: contentsId, resourceType });

    open(first, fromFirst, "https://example.com/sign-in");
    open(second, fromSecond, "https://example.net/sign-in");
    const pages = [
      await page(1, "https://example.com/sign-in", 801),
      await page(2, "https://example.net/sign-in", 801, "subFrame"),
      await page(3, "https://example.net/sign-in", 802),
      await page(4, "https://example.com/sign-in", 802, "subFrame")
    ];
    const received = await session.receiveAsync({ id: 1, url: "https://example.com/sign-in", webContentsId: 801, resourceType: "mainFrame", statusCode: 200 });
    session.redirect({ id: 5, url: "https://example.net/a", redirectURL: "https://example.net/b", webContentsId: 802, ip: "93.184.215.14" });
    const headers = await session.sendHeadersAsync({ id: 6, url: "https://example.net/a.js", webContentsId: 802, resourceType: "script", requestHeaders: {} });
    const asked = [session.askPermission(801, "media"), session.askPermission(801, "fullscreen"), session.askDisplayMedia(802), session.download(new FakeWebViewDownloadItem(), 801)];
    fromFirst.close();
    const afterClose = await page(7, "https://example.com/after", 801);

    Assert.areEqual("true,false,true,false", pages.join(","));
    Assert.areEqual("true,true", [received, headers].join(","));
    Assert.areEqual("false,false,true,true", asked.join(","));
    Assert.isFalse(afterClose);
    Assert.areEqual(2, harness.logs.filter(t => t.includes("opened a pop-up")).length);
    Assert.isFalse(harness.logs.some(t => t.includes("example.")), harness.logs.join("|"));
  }

  @TestMethod
  public async asksTheModulesFilterAboutAPopUpsRequestsAsItsViewsAndTellsItWhichPageShows(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const popUp = new FakePopUpWindow(806);
    const ad = "https://example.com/ad.js";
    harness.filterCaller.blocked.add(ad);
    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    popUp.contents.loading = true;
    popUp.contents.url = "https://example.com/report.pdf";
    const ask = (id: number, url: string = ad): Promise<boolean> => session.requestAsync({ id, url, webContentsId: 806, resourceType: "script" });
    const answerAsync = async (id: number): Promise<boolean> => await session.requestAsync({ id, url: "https://example.com/report.pdf", webContentsId: 806, resourceType: "mainFrame" })
      && await session.receiveAsync({ id, url: "https://example.com/report.pdf", webContentsId: 806, resourceType: "mainFrame", statusCode: 200 });

    const blocked = await ask(1);
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetFiltered, "1", true));
    const loads = [await answerAsync(2)];
    const held = WebViewHostTests.settled(ask(3, "https://example.com/app.js"));
    await setImmediate();
    const isHeld = !held.isSettled;
    session.endRequest(806, 2);
    session.endRequest(undefined, 2);
    session.endRequest(807, 2);
    const isRefused = session.download(new FakeWebViewDownloadItem(), 806);
    const released = await held.answer;
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetFiltered, "1", false));
    const trusted = await ask(4);
    const fromWorker = await session.requestAsync({ id: 5, url: ad, resourceType: "script", initiatorOrigin: "https://example.com" });
    const fromElsewhere = await session.requestAsync({ id: 6, url: ad, resourceType: "script", initiatorOrigin: "https://example.net" });

    Assert.isFalse(blocked);
    Assert.areEqual("true", loads.join(","));
    Assert.areEqual("true,true,true,true,true,false", [isHeld, isRefused, released, trusted, fromWorker, fromElsewhere].join(","));
    Assert.areEqual(`1 ${ad} true,1 https://example.com/app.js true`, harness.filterCaller.requests.map(t => `${t.viewId} ${t.url} ${String(t.isPopUp)}`).join(","));
  }

  @TestMethod
  public async presentsTheBrowserAModuleNamesAndTheEnginesOwnUserAgentForAModuleThatNamesNone(): Promise<void> {
    const named = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewDeclaration.fromJson({ browser: { name: "SampleBrowser", version: "1.2.3" } }));
    const plain = new SessionHostHarness(null, WebViewHostTests.createDownloads());
    const presented: string[] = [];

    for (const harness of [named, plain]) {
      await harness.openAsync(null);
      presented.push(harness.engine.readSession(WebViewHostTests.PARTITION).userAgents.join("|"), harness.engine.fallbackUserAgents.join("|"));
    }

    const userAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 SampleBrowser/1.2.3";
    Assert.areEqual([userAgent, userAgent, plain.engine.userAgent, String.empty].join("\n"), presented.join("\n"));
  }

  @TestMethod
  public async tellsThePersonsUseOfAPopUpsPageMarkedAsThePopUpsToTheRuntimeAloneAndOnlyForAModuleThatDeclaresIt(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({
      browser: WebViewDeclaration.fromJson({ popUps: true, privacy: { siteUse: true } }), notes: WebViewDeclaration.fromJson({ popUps: true, privacy: { settings: true } })
    });
    const window = MainProcessStartFixture.firstWindow(electron);
    const opened: boolean[] = [];
    for (const module of ["notes", "browser"]) {
      const info = await WebViewHostTests.openAsync(electron, { name: `${module}.pane` }, "workspace-1", module);
      await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, String(info?.["id"]), ["https://example.com"], module);
    }
    const uses = (): readonly JsonObject[] => WebViewHostTests.runtimeEvents(connection).filter(t => t["kind"] === "PageUsed");
    const pressIn = (contents: FakeWebView["contents"], id: number): void => {
      const popUp = new FakePopUpWindow(id);
      contents.inputInPage("mouseDown");
      const open = contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open;
      open?.(popUp);
      opened.push(Object.isFunction(open));
      popUp.contents.show("https://example.com/sign-in?secret=1");
      popUp.contents.inputInPage("rawKeyDown", "a");
      popUp.contents.inputInPage("rawKeyDown", "b");
    };

    for (const [index, id] of [808, 809].entries()) {
      const contents = WebViewHostTests.view(electron, index).contents;
      contents.show("https://example.com/");
      pressIn(contents, id);
    }
    await Condition.waitAsync(() => uses().length === 2);

    Assert.areEqual("true,true", opened.join(","));
    Assert.areEqual(JSON.stringify([{ origin: "https://example.com" }, { origin: "https://example.com", isPopUp: true }]), JSON.stringify(uses().map(t => t["details"])));
    Assert.areEqual("browser", [...new Set(uses().map(t => String(t["module"])))].join(","));
    Assert.isFalse(WebViewHostTests.windowEvents(window).some(t => t["kind"] === "PageUsed"));
  }

  @TestMethod
  public async closesAPopUpRefusedASiteItsViewDoesNotAllowAndTellsTheWindowAloneWhichAndOpensTheNextOne(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    harness.isConnected = true;
    const guest = await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const first = new FakePopUpWindow(811);
    const second = new FakePopUpWindow(812);
    const press = (popUp: FakePopUpWindow): void => {
      guest.contents.inputInPage("mouseDown");
      guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    };
    press(first);

    const refused = await session.requestAsync({ id: 1, url: "https://example.net/sign-in?code=secret", webContentsId: 811, resourceType: "mainFrame" });
    press(second);
    const next = await session.requestAsync({ id: 2, url: "https://example.com/sign-in", webContentsId: 812, resourceType: "mainFrame" });

    Assert.areEqual("false,1,true,0", [refused, first.closes, next, second.closes].join(","));
    Assert.areEqual("1 PopUpRefused {\"origin\":\"https://example.net\"}", harness.shown.filter(t => t.includes("PopUpRefused")).join("|"));
    Assert.isTrue(harness.told.length > 0);
    Assert.isFalse(harness.told.some(t => t.includes("PopUpRefused") || t.includes("example.net")));
  }

  @TestMethod
  public async keepsTheOriginHintAcrossAnInPageMoveAndClearsItWhenListeningEnds(): Promise<void> {
    for (const end of ["blur", "mouseDown", "navigation", "Escape", "d", "x", "late"]) {
      const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
      const guest = await harness.openAsync(null);
      const popUp = new FakePopUpWindow(805);
      guest.contents.inputInPage("mouseDown");
      guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
      Assert.isTrue(harness.host.setShortcuts(1, ["Mod+E D"]));
      const press = (input: JsonObject): boolean => popUp.contents.prevent("before-input-event", input);
      Assert.isTrue(press(WebViewHostTests.input("e", "KeyE", true, "linux")));
      if (end === "late")
        popUp.contents.emit("blur");
      Assert.isTrue(harness.host.answerShortcut(1, 1, "waiting"));
      if (end !== "late") {
        Assert.areEqual("Ctrl+E, …", popUp.hint);
        popUp.contents.emit("did-navigate-in-page", {}, "https://example.com/sign-in#help");
        Assert.areEqual("Ctrl+E, …", popUp.hint);
        if (end === "navigation")
          popUp.contents.emit("did-navigate", {}, "https://example.com/next");
        else if (end === "mouseDown")
          popUp.contents.inputInPage("mouseDown");
        else if (end === "blur")
          popUp.contents.emit("blur");
        else {
          Assert.isTrue(press(WebViewHostTests.input(end, end, false, "linux")));
          Assert.isTrue(harness.host.answerShortcut(1, 2, true));
        }
      }
      Assert.isTrue(Object.isUndefined(popUp.hint));
      Assert.areEqual(["d", "x", "Escape"].includes(end) ? 0 : 1, harness.cancelledShortcuts.length);
    }
  }

  @TestMethod
  public async sendsTheWindowACancellationWhenTheViewLosesFocusDuringEitherPress(): Promise<void> {
    for (const pending of [true, false]) {
      const [electron] = await WebViewHostTests.startAsync();
      const window = MainProcessStartFixture.firstWindow(electron);
      electron.ipcMain.send("desktop:webViewShortcuts", MainProcessStartFixture.trustedEvent("linux", window.id), ["Mod+E D"]);
      await WebViewHostTests.openAsync(electron);
      const contents = WebViewHostTests.view(electron, 0).contents;
      const press = (key: string, code: string): boolean => contents.prevent("before-input-event", WebViewHostTests.input(key, code, key === "e", "linux"));
      Assert.isTrue(press("e", "KeyE"));
      Assert.isTrue(WebViewHostTests.shortcuts(window)[0]?.["isPairPress"] === true);
      if (!pending)
        WebViewHostTests.answer(electron, "linux", window, 1, "waiting");
      Assert.isTrue(press("Shift", "ShiftLeft"));
      contents.emit("blur");
      if (pending)
        WebViewHostTests.answer(electron, "linux", window, 1, "waiting");
      Assert.areEqual(1, window.webContents.sent.filter(t => t[0] === "desktop:webViewShortcut" && t[1] === null).length);
      Assert.areEqual(0, contents.inputs.length);
      Assert.isFalse(press("d", "KeyD"));
    }
  }

  @TestMethod
  public async takesEvenAComposingKeyBeforeTheViewCanUseItWhenTheWindowAwaitsASecondPress(): Promise<void> {
    for (const [key, isComposing] of [["Dead", false], ["Process", true], ["Escape", false], ["d", false], ["d", true]] as const) {
      const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads());
      const guest = await harness.openAsync(null);
      Assert.isTrue(harness.host.setShortcuts(1, ["Mod+E D"]));
      const press = (input: JsonObject): boolean => guest.contents.prevent("before-input-event", input);
      Assert.isTrue(press(WebViewHostTests.input("e", "KeyE", true, "linux")));
      const second = { ...WebViewHostTests.input(key, "KeyD", false, "linux"), isComposing };
      Assert.isTrue(press(second));
      Assert.isTrue(harness.host.answerShortcut(1, 1, "waiting"));
      Assert.isTrue(press({ ...second, isAutoRepeat: true }));
      Assert.isTrue(press({ ...second, type: "keyUp" }));
      Assert.areEqual("1 e 1,1 " + (isComposing ? "Process" : key) + " 2", harness.presses.join(","));
      Assert.isTrue(harness.host.answerShortcut(1, 2, true));
      Assert.areEqual(0, guest.contents.inputs.length);
    }
  }

  @TestMethod
  public async givesAPopUpBothPressesBackWhenTheWindowDeclinesTheFirst(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const popUp = new FakePopUpWindow(805);
    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    Assert.isTrue(harness.host.setShortcuts(1, ["Mod+E D"]));
    Assert.isTrue(popUp.contents.prevent("before-input-event", WebViewHostTests.input("e", "KeyE", true, "linux")));
    Assert.isTrue(popUp.contents.prevent("before-input-event", WebViewHostTests.input("d", "KeyD", false, "linux")));
    Assert.isTrue(harness.host.answerShortcut(1, 1, false));
    Assert.areEqual("keyDown e,keyDown d,char d", popUp.contents.inputs.map(t => t.type + " " + t.keyCode).join(","));
    Assert.isTrue(Object.isUndefined(popUp.hint));
  }

  @TestMethod
  public async holdsTheSecondPressInAPopUpEvenBeforeTheWindowAnswersTheFirst(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const popUp = new FakePopUpWindow(805);
    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    Assert.isTrue(harness.host.setShortcuts(1, ["Mod+E D"]));
    const press = (input: JsonObject): boolean => popUp.contents.prevent("before-input-event", input);
    const first = WebViewHostTests.input("e", "KeyE", true, "linux");
    const second = WebViewHostTests.input("d", "KeyD", false, "linux");

    Assert.isTrue(press(first));
    Assert.isTrue(press({ ...first, type: "keyUp" }));
    Assert.isTrue(press(second));
    Assert.isTrue(press({ ...second, isAutoRepeat: true }));
    Assert.isTrue(press({ ...second, type: "keyUp" }));
    Assert.areEqual("1 e 1 in a pop-up", harness.presses.join(","));
    Assert.isFalse(harness.host.answerShortcut(1, 1, "closePopUp"));
    Assert.isTrue(harness.host.answerShortcut(1, 1, "waiting"));
    Assert.areEqual("1 e 1 in a pop-up,1 d 2 in a pop-up", harness.presses.join(","));
    Assert.isTrue(harness.host.answerShortcut(1, 2, true));
    Assert.areEqual(0, popUp.contents.inputs.length);
    Assert.isFalse(press(second));

    Assert.isTrue(press(first));
    Assert.isTrue(harness.host.answerShortcut(1, 3, "waiting"));
    Assert.isTrue(press(second));
    Assert.isTrue(harness.host.answerShortcut(1, 4, "closePopUp"));
    Assert.isFalse(harness.host.answerShortcut(1, 4, "closePopUp"));
    await setImmediate();
    Assert.areEqual(1, popUp.closes);
  }

  @TestMethod
  public async givesAPopUpsKeysToItsWindowsShortcutsAndBackToItsPageWhenTheAppDoesNotRunThem(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const popUp = new FakePopUpWindow(805);
    const key = (key: string): boolean =>
      popUp.contents.prevent("before-input-event", { type: "keyDown", key, code: key, isAutoRepeat: false, control: false, alt: false, shift: false, meta: false });
    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);

    const before = key("F6");
    const isSet = harness.host.setShortcuts(1, ["F6"]);
    const taken = [key("F6"), key("F7")];
    const isAnswered = harness.host.answerShortcut(1, 1, false);

    Assert.areEqual("false,true,true,false,true", [before, isSet, ...taken, isAnswered].join(","));
    Assert.areEqual("1 F6 1 in a pop-up", harness.presses.join(","));
    Assert.areEqual("keyDown F6", popUp.contents.inputs.map(t => `${t.type} ${t.keyCode}`).join(","));
  }

  @TestMethod
  public async closesOnlyThePopUpItIsPressedInOnTheKeyThatClosesATab(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS, null, (window, t) => window === 1 && t.key === "w" ? "desktop.closeTab" : "desktop.find");
    const popUps = [new FakePopUpWindow(805), new FakePopUpWindow(806)];
    for (const popUp of popUps) {
      const guest = await harness.openAsync(null);
      guest.contents.inputInPage("mouseDown");
      guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    }
    const press = (key: string): boolean | undefined => popUps[1]?.contents.prevent("before-input-event",
      { type: "keyDown", key, code: `Key${key.toUpperCase()}`, isAutoRepeat: false, control: true, alt: false, shift: false, meta: false });
    harness.host.setShortcuts(1, ["Mod+W", "Mod+F"]);

    const isFound = press("f");
    const before = popUps.map(t => t.closes);
    const isTaken = press("w");
    Assert.areEqual("0,0", popUps.map(t => t.closes).join(","));
    await setImmediate();

    Assert.areEqual("true 0,0 true 0,1", [isFound, before.join(","), isTaken, popUps.map(t => t.closes).join(",")].join(" "));
    Assert.areEqual("1 f 1 in a pop-up", harness.presses.join(","));
  }

  @TestMethod
  public async closesThePopUpThePersonTypesInByCmdWAndByTheMacMenusRowAndElseLeavesTheRowToTheWindow(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.POP_UPS }, "darwin");
    const window = MainProcessStartFixture.firstWindow(electron);
    const trusted = MainProcessStartFixture.trustedEvent("darwin", window.id);
    const info = await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", "darwin");
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, String(info?.["id"]), ["https://example.com"]);
    electron.ipcMain.send("desktop:webViewShortcuts", trusted, ["Mod+W", "Mod+F"]);
    electron.ipcMain.send("desktop:appShortcuts", trusted, { shortcuts: [{ key: "Mod+W", command: "desktop.closeTab", isGlobal: false }] });
    window.gainFocus();
    const rowOf = (id: string, command: string): JsonObject => ({ type: "Command", id, command, label: id, key: null, enabled: true, check: "None", checked: false });
    electron.ipcMain.send("desktop:menuBar", trusted, { menus: [{ place: "desktop.file", title: "File", rows: [rowOf("close", "desktop.closeTab"), rowOf("new", "notes.newNote")] }], undo: null });
    const file = electron.menu.templates.at(-1)?.[1]?.submenu;
    Assert.isTrue(Array.isArray(file));
    const { contents } = WebViewHostTests.view(electron, 0);
    contents.show("https://example.com/");
    const open = (id: number): FakePopUpWindow => {
      const popUp = new FakePopUpWindow(id);
      contents.inputInPage("mouseDown");
      contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
      return popUp;
    };

    const byKey = open(808);
    byKey.contents.prevent("before-input-event", WebViewHostTests.input("f", "KeyF", true, "darwin"));
    byKey.contents.prevent("before-input-event", WebViewHostTests.input("w", "KeyW", true, "darwin"));
    await setImmediate();
    const byMenu = open(809);
    MainProcessStartFixture.click(file[0]);
    const whileElsewhere = byMenu.closes;
    byMenu.focused = true;
    MainProcessStartFixture.click(file[1]);
    const byOtherRow = byMenu.closes;
    electron.menu.templates.push([]);
    byMenu.gainFocus();
    const own = electron.menu.templates.at(-1)?.[1]?.submenu;
    Assert.isTrue(Array.isArray(own));
    MainProcessStartFixture.click(own[0]);

    Assert.areEqual("1,0,0,1", [byKey.closes, whileElsewhere, byOtherRow, byMenu.closes].join(","));
    Assert.areEqual(JSON.stringify([{ key: "f", code: "KeyF", ctrlKey: false, altKey: false, shiftKey: false, metaKey: true, press: 1, isInPopUp: true }]), JSON.stringify(WebViewHostTests.shortcuts(window)));
    Assert.areEqual("close,new", window.webContents.sent.filter(t => t[0] === "desktop:menuCommand").map(t => t[1]).join(","));
  }

  @TestMethod
  public async holdsAPopUpsFirstDocumentInTheSessionHookUntilItsPrivacyGuardIsInPlace(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPrivacy, null, { profileKey: "workspace-1", privacy: new WebViewPrivacy(WebViewThirdPartyCookies.Block).toJson() }));
    const popUp = new FakePopUpWindow(804);
    const guard = Promise.withResolvers<unknown>();
    popUp.contents.debugger.replies.set("Network.setCookieControls", () => guard.promise);

    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    const first = WebViewHostTests.settled(session.requestAsync({ id: 1, url: "https://example.com/sign-in", webContentsId: 804, resourceType: "mainFrame" }));
    await Condition.waitAsync(() => popUp.contents.debugger.methods().includes("Network.setCookieControls"));
    await setImmediate();
    const isHeld = !first.isSettled;
    guard.resolve({});

    Assert.isTrue(isHeld);
    Assert.areEqual(true, await first.answer);
  }

  @TestMethod
  public async givesAPopUpItsTabsProfilePrivacyBeforeItsFirstPageAndOnItsRequestsHeaders(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, true).toJson();
    const set = await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPrivacy, null, { profileKey: "workspace-1", privacy }));
    const popUp = new FakePopUpWindow(803);

    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    const loaded = await session.requestAsync({ id: 1, url: "https://example.com/sign-in", webContentsId: 803, resourceType: "mainFrame" });
    const answer = await session.answerHeadersAsync({ id: 2, url: "https://example.com/a.png", resourceType: "image", requestHeaders: { Accept: "*/*" }, webContentsId: 803 });

    Assert.isNull(set.failure);
    Assert.isTrue(loaded);
    Assert.areEqual(JSON.stringify({ cancel: false, requestHeaders: { "Accept": "*/*", "Sec-GPC": "1" } }), JSON.stringify(answer));
    Assert.isTrue(popUp.contents.debugger.methods().includes("Network.setCookieControls"));
  }

  @TestMethod
  public async givesAServiceWorkerItsProfilesScriptAsItIsWhenTheWorkerStartsAndLogsOneThatFails(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewDeclaration.fromJson({ privacy: { settings: true, script: true } }));
    await harness.openAsync(null);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const before = session.readWorkerScript?.("https://example.com/");
    const privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, undefined, "void 0;").toJson();
    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetPrivacy, null, { profileKey: "workspace-1", privacy }));

    const after = session.readWorkerScript?.("https://example.com/");
    session.failWorkerScript?.();

    Assert.isNull(before);
    Assert.areEqual(Resources.formatPrivacyScript("void 0;", "https://example.com"), after);
    Assert.areEqual(Resources.formatWorkerScriptFailed(WebViewHostTests.PARTITION), harness.logs.join("|"));
  }

  @TestMethod
  public async asksForNoPageWhenAPopUpsVideoTakesTheSmallWindow(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const popUp = new FakePopUpWindow(807);
    const call = { name: "noldovaNoteVideo", executionContextId: 1 };
    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);

    guest.contents.debugger.receive("Runtime.bindingCalled", { ...call, payload: "Entered" });
    guest.contents.debugger.receive("Runtime.bindingCalled", { ...call, payload: "PlaysOn" });
    for (const payload of ["Entered", "PlaysOn"])
      popUp.contents.debugger.receive("Runtime.bindingCalled", { ...call, payload });

    Assert.areEqual([{ isOpen: true, isAskedBack: false }, { isOpen: false, isAskedBack: false }].map(t => `PictureInPicture ${JSON.stringify(t)}`).join("|"),
      harness.shown.filter(t => t.includes(" PictureInPicture ")).map(t => t.slice(t.indexOf(" ") + 1)).join("|"));
  }

  @TestMethod
  public async showsTheSecurityKeyRequestOfAViewAndOfItsPopUpAndTakesTheWindowsAnswer(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewDeclaration.fromJson({ popUps: true, securityKeys: true }));
    const guest = await harness.openAsync(null);
    const popUp = new FakePopUpWindow(808);
    const session = harness.engine.readSession(WebViewHostTests.PARTITION);
    const accounts = [new WebViewKeyAccount("one", "Ada"), new WebViewKeyAccount("two", "Grace")];
    const chosen: (string | null)[] = [];
    const call = { name: "noldovaNoteVideo", executionContextId: 1, payload: "KeyAsked,https://example.com" };
    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);

    guest.contents.debugger.receive("Runtime.bindingCalled", call);
    session.chooseAccount(null, accounts, t => chosen.push(t));
    session.chooseAccount(999, accounts, t => chosen.push(t));
    session.chooseAccount(guest.contents.id, accounts, t => chosen.push(t));
    session.chooseAccount(guest.contents.id, accounts, t => chosen.push(t), "https://example.com");
    const [, view = String.empty] = /^(\S+) SecurityKeyRequested/.exec(harness.shown.find(t => t.includes("SecurityKeyRequested")) ?? String.empty) ?? [];
    const answers = [harness.host.answerSecurityKey(1, "browser", "none", "1", null), harness.host.answerSecurityKey(1, "browser", view, "1", 4), harness.host.answerSecurityKey(1, "browser", view, "1", null)];
    popUp.contents.inputInPage("mouseDown");
    popUp.contents.debugger.receive("Runtime.bindingCalled", call);
    popUp.answerAsync = () => Promise.resolve({ response: 1, checkboxChecked: false });
    session.chooseAccount(808, accounts, t => chosen.push(t), "https://example.com");
    await setImmediate();
    popUp.close();

    Assert.areEqual("false,false,true", answers.join(","));
    Assert.areEqual("Account 1,Account 2,Cancel", popUp.questions.map(t => t.buttons?.join(",")).join("|"));
    Assert.areEqual("null,null,null,null,two", chosen.map(String).join(","));
    Assert.areEqual("SecurityKeyRequested,SecurityKeyRequested,SecurityKeyRequested,SecurityKeySettled",
      harness.shown.filter(t => t.includes(" SecurityKey")).map(t => t.split(" ")[1]).join(","));
  }

  @TestMethod
  public async marksAnOpenPopUpWithItsViewOnceAnAgentControlsItAndForgetsAClosedOne(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const closed = new FakePopUpWindow(808);
    const open = new FakePopUpWindow(809);
    for (const popUp of [closed, open]) {
      guest.contents.inputInPage("mouseDown");
      guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
      if (popUp === closed)
        popUp.close();
    }

    await harness.host.commandAsync(new WebViewCommand(1, "browser", WebViewAction.SetControlled, "1", true));

    Assert.areEqual("0,1", [closed, open].map(t => t.contents.debugger.methods().filter(name => name === "WebAuthn.enable").length).join(","));
  }

  @TestMethod
  public async givesAViewAndItsPopUpTheSameRules(): Promise<void> {
    const harness = new SessionHostHarness(null, WebViewHostTests.createDownloads(), WebViewHostTests.POP_UPS);
    const guest = await harness.openAsync(null);
    const popUp = new FakePopUpWindow(807);
    const own = ["did-frame-finish-load", "input-event", "before-mouse-event", "dom-ready", "will-frame-navigate", "did-start-navigation", "blur", "console-message", "page-favicon-updated",
      "found-in-page", "context-menu", "enter-html-full-screen", "leave-html-full-screen", "zoom-changed", "did-start-loading", "page-title-updated",
      "will-prevent-unload", "update-target-url", "did-redirect-navigation", "audio-state-changed"];

    guest.contents.inputInPage("mouseDown");
    guest.contents.openWindow("https://example.com/sign-in", "https://example.com/", "new-window", "popup")?.open?.(popUp);
    await Condition.waitAsync(() => popUp.contents.debugger.methods().includes("Page.setInterceptFileChooserDialog"));
    const start = (methods: readonly string[]): string => methods.slice(0, methods.indexOf("Page.setInterceptFileChooserDialog") + 1).join(",");

    Assert.areEqual(String.empty, guest.contents.heard().filter(t => !popUp.contents.heard().includes(t) && !own.includes(t)).join(","));
    Assert.areEqual(String.empty, popUp.contents.heard().filter(t => !guest.contents.heard().includes(t)).join(","));
    Assert.areEqual("disable_non_proxied_udp", popUp.contents.rtcPolicy);
    Assert.areEqual(guest.contents.rtcPolicy, popUp.contents.rtcPolicy);
    Assert.areEqual(start(guest.contents.debugger.methods()), start(popUp.contents.debugger.methods()));
    Assert.isTrue(start(popUp.contents.debugger.methods()).length > 0);
  }

  private static createToolsPlace(): DeveloperToolsPlaceStore {
    return new DeveloperToolsPlaceStore(new FakeDeviceFileStore(), () => undefined);
  }

  private static createProfiles(): WebViewProfiles {
    return new WebViewProfiles(() => "profiles", new ProtectedStorage(new FakeSecretStorageHost(), "linux"), "linux", () => undefined);
  }

  private static createSessions(): WebViewSessionStore {
    return new WebViewSessionStore(() => "profiles", new ProtectedStorage(new FakeSecretStorageHost(), "linux"), () => undefined);
  }

  @TestMethod
  public async sendsAMenuToTheWindowAloneAndRunsItsActionsOnlyForTheWindowAndModuleThatHoldTheView(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    await WebViewHostTests.openAsync(electron);
    await WebViewHostTests.openAsync(electron);
    const contents = WebViewHostTests.view(electron, 0).contents;
    const other = WebViewHostTests.view(electron, 1).contents;
    const event = MainProcessStartFixture.trustedEvent("linux");
    const act = (view: unknown, action: unknown, module: string = "browser", sender: IIpcEvent = event, number: number = 1): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewMenuAct", sender, module, view, number, action));

    contents.emit("context-menu", {}, WebViewMenuParamsFixture.create({ linkURL: "https://example.com/next", linkText: "Next" }, { canCopy: true }));
    const answers = [
      await act("2", "Copy"), await act("1", "Inspect"), await act("1", "Copy", "notes"), await act("9", "Copy"), await act(1, "Copy"),
      await act("1", "Copy", "browser", { ...event, senderFrame: null }), await act("1", "Copy", "browser", event, 2), await act("1", "Copy"), await act("1", "Copy")
    ];
    const left = [await electron.ipcMain.invoke("desktop:webViewMenuLeave", event, "browser", "1", 1), await electron.ipcMain.invoke("desktop:webViewMenuLeave", event, "notes", "1", 1)];
    await setImmediate();

    Assert.areEqual("false,false,false,false,false,false,false,true,false", answers.join(","));
    Assert.areEqual("false,false", left.join(","));
    Assert.areEqual("copy|", `${contents.calls.join(",")}|${other.calls.join(",")}`);
    Assert.areEqual(JSON.stringify([{ module: "browser", view: "1", kind: "ContextMenu", details: { menu: { number: 1, x: 40, y: 60, isKeyboard: false,
      page: "https://example.com/", link: "https://example.com/next", linkText: "Next", selection: "", isEditable: false,
      suggestions: [], actions: ["Copy"] } } }]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "ContextMenu")));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "ContextMenu"));
  }

  @TestMethod
  public async pastesOnlyForTheWindowAndModuleThatHoldTheViewAndNeverWhileAnAgentControlsItOrFor5SecondsAfterItsInput(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    await WebViewHostTests.openAsync(electron);
    const { contents } = WebViewHostTests.view(electron, 0);
    const paste = (module: string = "browser", view: unknown = "1", sender: IIpcEvent = event): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewPaste", sender, module, view));
    const pastes = (): number => contents.calls.filter(t => t === "paste").length;

    const strangers = [await paste("notes"), await paste("browser", "9"), await paste("browser", "1", { ...event, senderFrame: null }), pastes()];
    const own = [await paste(), pastes()];
    await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "1", true);
    const controlled = [await paste(), pastes()];
    await this.commandAsync(launcher, connection, WebViewAction.Send, "1",
      { method: "Input.dispatchKeyEvent", params: { type: "keyDown", key: "k", code: "KeyK", modifiers: 0 }, timeoutMilliseconds: 1000 });
    await this.commandAsync(launcher, connection, WebViewAction.SetControlled, "1", false);
    electron.webViews.time += 5000;
    const after = [await paste(), pastes()];
    electron.webViews.time += 1;
    const later = [await paste(), pastes()];

    Assert.areEqual("false,false,false,0|true,1|false,1|false,1|true,2", [strangers, own, controlled, after, later].map(t => t.join(",")).join("|"));
  }

  @TestMethod
  public async offersInspectingOnlyInAViewOpenedToAllowItAndRefusesAChoiceThatIsNoFlag(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    const open = (allowInspect: unknown): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke("desktop:webViewOpen", event, "browser", WebViewHostTests.PANE, "workspace-1", null, WebViewHostTests.REFUSING, new WebViewHistoryRules().toJson(), allowInspect));

    const refused = await open("yes");
    const opened = JsonReader.fromValue(await open(true)).readObject("view").readString("id");
    const guest = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, opened, guest.contents.id);
    guest.contents.emit("context-menu", {}, WebViewMenuParamsFixture.create());
    const inspected = await electron.ipcMain.invoke("desktop:webViewMenuAct", event, "browser", opened, 1, "Inspect");

    Assert.isNull(refused);
    Assert.areEqual(true, inspected);
    Assert.areEqual("inspect 40 60,show", electron.webViews.toolsWindows[0]?.calls.join(","));
  }

  @TestMethod
  public async opensTheDeveloperToolsOfTheModulesOwnViewThatAllowsThemAndTellsOnlyTheWindow(): Promise<void> {
    const [electron, , connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.NEW_WINDOWS });
    const event = MainProcessStartFixture.trustedEvent("linux");
    const window = MainProcessStartFixture.firstWindow(electron);
    const ask = (channel: string, module: unknown, view: unknown, sender: typeof event = event): Promise<unknown> =>
      Promise.resolve(electron.ipcMain.invoke(channel, sender, module, view));
    await WebViewHostTests.openAsync(electron);
    const opened = await WebViewHostTests.openInspectableAsync(electron);

    const unattached = await ask("desktop:developerToolsOpen", "browser", opened);
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, opened, guest.contents.id);
    const refused = [await ask("desktop:developerToolsOpen", "browser", "1"), await ask("desktop:developerToolsOpen", "notes", opened),
      await ask("desktop:developerToolsOpen", "browser", "9"), await ask("desktop:developerToolsOpen", "browser", opened, { ...event, senderFrame: null }), await ask("desktop:developerToolsClose", "browser", "9")];
    const isShown = await ask("desktop:developerToolsOpen", "browser", opened) === true && await ask("desktop:developerToolsOpen", "browser", opened) === true;
    const tools = electron.webViews.toolsWindows[0];
    guest.contents.title = "Plans";
    guest.contents.emit("page-title-updated", {}, "Plans");
    electron.webViews.toolsOptions[0]?.openLink("https://example.com/next");
    const isClosed = await ask("desktop:developerToolsClose", "browser", opened);
    const isClosedAgain = await ask("desktop:developerToolsClose", "browser", "1");
    await setImmediate();

    Assert.areEqual("false false,false,false,false,false true true true", `${unattached} ${refused.join(",")} ${isShown} ${isClosed} ${isClosedAgain}`);
    Assert.areEqual("1 show,show,close Developer tools - Plans", `${electron.webViews.toolsWindows.length} ${tools?.calls.join(",")} ${tools?.title}`);
    Assert.areEqual(JSON.stringify([[opened, { isOpen: true, dock: "Bottom", share: 0.4 }], [opened, { isOpen: false }]]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "DeveloperTools").map(t => [t["view"], t["details"]])));
    Assert.areEqual("https://example.com/next", WebViewHostTests.requested(WebViewHostTests.windowEvents(window)).map(t => t["address"]).join(","));
    Assert.isFalse(WebViewHostTests.runtimeEvents(connection).some(t => t["kind"] === "DeveloperTools"));
  }

  @TestMethod
  public async placesAndPicturesOnlyTheToolsOfTheModulesOwnViewAndOpensThemWhereAndAsLargeAsThePersonLeftThem(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    const window = MainProcessStartFixture.firstWindow(electron);
    const ask = (channel: string, ...values: readonly unknown[]): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke(channel, event, ...values));
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    await WebViewHostTests.attachAsync(electron, opened, electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION).contents.id);
    const place = { x: 10, y: 20, width: 300, height: 200, hasKeyboard: true };

    const early = [await ask("desktop:developerToolsPlace", "browser", opened, place, false), await ask("desktop:developerToolsPicture", "browser", opened)];
    await ask("desktop:developerToolsOpen", "browser", opened, "Right");
    const refused = [await ask("desktop:developerToolsPlace", "notes", opened, place, false), await ask("desktop:developerToolsPlace", "browser", "9", place, false),
      await ask("desktop:developerToolsPlace", "browser", opened, "place", false), await ask("desktop:developerToolsPicture", "notes", opened), await ask("desktop:developerToolsPicture", "browser", "9")];
    const placed = [await ask("desktop:developerToolsPlace", "browser", opened, place, true), await ask("desktop:developerToolsPlace", "browser", opened, null, false)];
    const picture = await ask("desktop:developerToolsPicture", "browser", opened);
    for (const [dock, share] of [["Right", 0.6], ["Top", 0.2], ["Right", "0.3"], ["Right", Number.NaN]])
      electron.ipcMain.send("desktop:developerToolsShare", event, dock, share);
    await ask("desktop:developerToolsClose", "browser", opened);
    await ask("desktop:developerToolsOpen", "browser", opened, "Top");
    await setImmediate();

    Assert.areEqual("[false,null]", JSON.stringify(early));
    Assert.areEqual("[false,false,false,null,null]", JSON.stringify(refused));
    Assert.areEqual("[true,true]", JSON.stringify(placed));
    Assert.areEqual("data:image/png;base64,", picture);
    Assert.areEqual("show,place 10 20 300 200 true true,place  false false,close", electron.webViews.toolsWindows[0]?.calls.join(","));
    Assert.areEqual(JSON.stringify([{ isOpen: true, dock: "Right", share: 0.4 }, { isOpen: false }, { isOpen: true, dock: "Right", share: 0.6 }]),
      JSON.stringify(WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "DeveloperTools").map(t => t["details"])));
  }

  @TestMethod
  public async showsAPartOnlyOfTheToolsOfTheModulesOwnView(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    const ask = (...values: readonly unknown[]): Promise<unknown> => Promise.resolve(electron.ipcMain.invoke("desktop:developerToolsPart", event, ...values));
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    await WebViewHostTests.attachAsync(electron, opened, electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, WebViewHostTests.PARTITION).contents.id);
    const part = { x: 110, y: 20, width: 200, height: 200, hasKeyboard: true };

    const early = await ask("browser", opened, part);
    await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened, "Right");
    const refused = [await ask("notes", opened, part), await ask("browser", "9", part), await ask("browser", opened, "part")];
    const shown = [await ask("browser", opened, part), await ask("browser", opened, null)];

    Assert.areEqual("false [false,false,false] [true,true]", `${early} ${JSON.stringify(refused)} ${JSON.stringify(shown)}`);
    Assert.areEqual("show,part 110 20 200 200,part ", electron.webViews.toolsWindows[0]?.calls.join(","));
  }

  @TestMethod
  public async logsAKeptPlaceOfTheDeveloperToolsItCantReadAndOpensThemAtTheBottom(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", WebViewHostTests.DECLARATION]]);
    const files = new FakeDeviceFiles();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", undefined, undefined, undefined, process, files);
    const window = MainProcessStartFixture.firstWindow(electron);
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    await WebViewHostTests.attachAsync(electron, opened, electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION).contents.id);
    files.create(String.empty, "window-state-developer-tools.json").readFailure = new Error("The disk is gone.");

    const isShown = await electron.ipcMain.invoke("desktop:developerToolsOpen", MainProcessStartFixture.trustedEvent("linux"), "browser", opened);

    Assert.areEqual("true Bottom", `${isShown} ${electron.webViews.toolsOptions[0]?.dock}`);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The kept place of the developer tools couldn't be read, so they open at the bottom: Error: The disk is gone.").length);
  }

  @TestMethod
  public async countsAPressInAViewsDeveloperToolsAsOneBesideWhatItsWindowWaitsToClose(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const event = MainProcessStartFixture.trustedEvent("linux", window.id);
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    await WebViewHostTests.attachAsync(electron, opened, electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION).contents.id);
    await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened);
    electron.ipcMain.send("desktop:webViewDismissal", event, "browser", opened, 4);

    electron.webViews.toolsWindows[0]?.pressInside();

    Assert.areEqual(JSON.stringify([{ watch: 4, reason: "Click" }]), JSON.stringify(window.webContents.sent.filter(t => t[0] === "desktop:webViewInput")
      .map(t => WebViewHostTests.json(t[1])).filter(t => t["kind"] === "Dismissed").map(t => t["dismissal"])));
  }

  @TestMethod
  public async sendsHeldInputWithTheKeysThePersonHoldsInAViewsDeveloperTools(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const window = MainProcessStartFixture.firstWindow(electron);
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    const { contents } = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, opened, contents.id);
    await electron.ipcMain.invoke("desktop:developerToolsOpen", MainProcessStartFixture.trustedEvent("linux", window.id), "browser", opened);
    contents.onMouseEvent = event => void contents.prevent("before-mouse-event", event);
    window.webContents.script = () => Promise.resolve([{ id: contents.id, x: 28, y: 20 }]);

    electron.webViews.toolsWindows[0]?.press("Shift", "ShiftLeft", ["shift"]);
    window.webContents.pressMouse("mouseDown", "left", 5, 5);
    for (const type of ["mouseDown", "mouseUp"])
      contents.prevent("before-mouse-event", { type, button: "left", clickCount: 1, x: 12, y: 30, globalX: 40, globalY: 50 });
    await Condition.waitAsync(() => contents.mouseEvents.length === 2);

    Assert.areEqual("mouseDown shift|mouseUp shift", contents.mouseEvents.map(t => `${t.type} ${t.modifiers.join("+")}`).join("|"));
  }

  @TestMethod
  public async listensForAPausedPageOnlyWhileAnAgentsInputRunsAndItsDeveloperToolsAreOpen(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync({ browser: WebViewHostTests.KEYS });
    const event = MainProcessStartFixture.trustedEvent("linux");
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    const guest = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, opened, guest.contents.id);
    const readSent = (): string => guest.contents.debugger.methods().filter(t => t.startsWith("Debugger.")).join(",");

    const sendAsync = (): Promise<JsonObject> => this.commandAsync(launcher, connection, WebViewAction.Send, opened,
      { method: "Input.dispatchKeyEvent", params: { type: "rawKeyDown", key: "a", code: "KeyA" }, timeoutMilliseconds: 1000 });

    await sendAsync();
    await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened);
    const before = readSent();
    await sendAsync();
    await Condition.waitAsync(() => readSent().includes("disable"));
    const during = readSent();
    await electron.ipcMain.invoke("desktop:developerToolsClose", event, "browser", opened);
    await sendAsync();

    Assert.areEqual(String.empty, before);
    Assert.areEqual("Debugger.enable,Debugger.setBreakpointsActive,Debugger.setBlackboxPatterns,Debugger.disable", during);
    Assert.areEqual(during, readSent());
  }

  @TestMethod
  public async givesTheDeveloperToolsTheirWindowsLookAtOnceAndLogsOneThatIsNotValid(): Promise<void> {
    const [electron, , , process] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    const guest = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, WebViewHostTests.PARTITION);
    await WebViewHostTests.attachAsync(electron, opened, guest.contents.id);

    electron.ipcMain.send("desktop:developerToolsLook", event, DeveloperToolsLookFixture.createJson());
    await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened);
    const tools = electron.webViews.toolsWindows[0];
    const first = tools?.styles;
    electron.ipcMain.send("desktop:developerToolsLook", event, DeveloperToolsLookFixture.createJson({}, "rgb(1, 2, 3)"));
    const second = tools?.styles;
    electron.ipcMain.send("desktop:developerToolsLook", event, { font: "serif" });

    Assert.areEqual("rgb(16, 32, 48)", electron.webViews.toolsOptions[0]?.background);
    Assert.areEqual("true,true,true", [first?.includes("rgb(16, 32, 48)"), second?.includes("rgb(1, 2, 3)"), tools?.styles === second].join(","));
    Assert.isTrue(process.errors.includes("look for the developer tools couldn't be read"));
  }

  @TestMethod
  public async closesTheDeveloperToolsWithTheirViewAndOpensNewOnesForTheViewsNextPage(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    const hostId = MainProcessStartFixture.firstWindow(electron).webContents.id;
    await WebViewHostTests.attachAsync(electron, opened, electron.webViews.createGuest(hostId, WebViewHostTests.PARTITION).contents.id);
    await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened);
    await WebViewHostTests.attachAsync(electron, opened, WebViewHostTests.view(electron, 0).contents.id);
    const isKept = electron.webViews.toolsWindows[0]?.closed === false;
    await WebViewHostTests.attachAsync(electron, opened, electron.webViews.createGuest(hostId, WebViewHostTests.PARTITION).contents.id);
    const isEnded = electron.webViews.toolsWindows[0]?.closed;
    const told = WebViewHostTests.toolsStates(electron);
    const isShown = await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened);
    const before = electron.webViews.toolsWindows.map(t => t.closed);

    electron.ipcMain.send("desktop:webViewClose", event, "browser", opened);

    Assert.areEqual("true true true,false", `${isKept} ${isEnded} ${told}`);
    Assert.areEqual("true true,false", `${isShown} ${before.join(",")}`);
    Assert.areEqual("true,true", electron.webViews.toolsWindows.map(t => t.closed).join(","));
  }

  @TestMethod
  public async closesTheDeveloperToolsOfAViewThatMovesToANewPageWhileItsOldOneStillLives(): Promise<void> {
    const [electron, launcher, connection] = await WebViewHostTests.startAsync();
    const event = MainProcessStartFixture.trustedEvent("linux");
    const opened = await WebViewHostTests.openInspectableAsync(electron);
    const hostId = MainProcessStartFixture.firstWindow(electron).webContents.id;
    await WebViewHostTests.attachAsync(electron, opened, electron.webViews.createGuest(hostId, WebViewHostTests.PARTITION).contents.id);
    await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened);
    electron.webViews.session(WebViewHostTests.PARTITION).addresses.set("example.com", ["93.184.215.14"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, opened, ["https://example.com"]);
    WebViewHostTests.view(electron, 0).contents.show("https://example.com/a");
    await WebViewHostTests.keepAsync(electron, [["browser", opened]]);
    const isExpected = WebViewHostTests.expect(electron, opened);

    const guest = WebViewHostTests.attachGuest(electron, opened);
    const isEnded = electron.webViews.toolsWindows[0]?.closed;
    const told = WebViewHostTests.toolsStates(electron);
    const isShown = await electron.ipcMain.invoke("desktop:developerToolsOpen", event, "browser", opened);
    await WebViewHostTests.attachAsync(electron, opened, guest.contents.id);

    Assert.areEqual("true true true,false true", `${isExpected} ${isEnded} ${told} ${isShown}`);
    Assert.areEqual("true,false", electron.webViews.toolsWindows.map(t => t.closed).join(","));
  }

  @TestMethod
  public async checksSpellingInAProfileWithTheWindowsSettings(): Promise<void> {
    const [electron] = await WebViewHostTests.startAsync(undefined, "darwin");
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", "darwin");
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", "darwin");

    electron.ipcMain.send("desktop:spelling", MainProcessStartFixture.trustedEvent("darwin"), false, []);

    Assert.areEqual("enabled false", electron.webViews.session(WebViewHostTests.PARTITION).spellCalls.filter(t => t.startsWith("enabled")).join("|"));
  }

  @TestMethod
  public async letsTheRuntimePartAndTheWindowDecideOnAnOpenViewsDownloads(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-web-view-host-");
    try {
      await using harness = new SessionHostHarness(folder, WebViewHostTests.createDownloads(folder));
      const { host } = harness;
      const guest = await harness.openAsync(null, new WebViewDownloadRules(WebViewDownloads.ToDownloads, false, true));
      const session = harness.engine.readSession(WebViewHostTests.PARTITION);
      const download = (): string => session.download(new FakeWebViewDownloadItem(), guest.contents.id) ? "refused" : "taken";
      const permitAsync = (permit: WebViewDownloadPermit): Promise<WebViewAnswered> => host.commandAsync(new WebViewCommand(2, "browser", WebViewAction.SetDownloads, "1", permit));
      const states = (): string => JSON.stringify(harness.downloads.list(1, "browser").map(t => t["state"]));

      const undecided = download();
      const answered = await permitAsync(WebViewDownloadPermit.Wait);
      const held = [download(), states()];
      await permitAsync(WebViewDownloadPermit.Refuse);
      const refused = [download(), states()];
      await permitAsync(WebViewDownloadPermit.Allow);
      const allowed = download();
      harness.isConnected = true;
      await host.commandAsync(new WebViewCommand(3, "browser", WebViewAction.List));
      await setImmediate();
      const told = harness.told.filter(t => t.includes("DownloadsRunning"));
      const chosen = [host.setDownloads(1, "browser", "1", "Refuse"), download(), host.setDownloads(1, "browser", "1", "Anywhere"), host.setDownloads(1, "browser", "7", "Ask")];
      host.setDownloads(1, "browser", "1", "ToDownloads");
      const again = download();
      host.revokePublicNavigation();
      const disconnected = download();
      harness.downloads.release();

      Assert.isNull(answered.failure);
      Assert.areEqual("refused|taken [\"Waiting\"]|refused [\"Cancelled\"]|taken", [undecided, held.join(" "), refused.join(" "), allowed].join("|"));
      Assert.areEqual("1 DownloadsRunning {\"running\":1}", told.join(","));
      Assert.areEqual("true,refused,false,false|taken|refused", [chosen.join(","), again, disconnected].join("|"));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  private static createDownloads(downloadsFolder: string = "Downloads"): WebViewDownloadRegistry {
    const environment = new FakeMainProcessEnvironment("linux");
    const opener = new ShellOpener(new FakeShellHost(), "linux", environment.files, "logs", "backups", "licenses", () => undefined);
    const mark = new WebViewDownloadMark(environment, environment.programs, () => undefined);
    return new WebViewDownloadRegistry(opener, mark, { link, open, renameSync, rm, rmSync, rmdir, rmdirSync, stat, statfs, waitSync: () => undefined }, () => null, new FakeWebViewEngineFolder(() => downloadsFolder), () => 0,
      () => Promise.resolve(), () => Promise.resolve(null), () => undefined, () => undefined, () => undefined);
  }

  private static async runWithProfilesAsync(run: (fake: FakeElectron) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      const fake = new FakeElectron();
      fake.app.sessionData = folder;
      await run(fake);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  private static async swipeInFrameAsync(electron: FakeElectron, platform: string): Promise<void> {
    Reflect.set(electron.webViews, "swipesHistory", () => true);
    await WebViewHostTests.openAsync(electron, WebViewHostTests.PANE, "workspace-1", "browser", platform);
    const { contents } = WebViewHostTests.view(electron, 0);
    contents.history = ["https://example.com/1", "https://example.com/2"];
    contents.index = 1;
    contents.emit("input-event", {}, { type: "gestureScrollBegin" });
    contents.emit("input-event", {}, { type: "gestureScrollEnd" });
    MainProcessStartFixture.firstWindow(electron).webContents.scroll("Begin");
    contents.debugger.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 1, payload: JSON.stringify({ sideways: -300, down: 0, isFree: true, isInner: false }) });
    await WebViewHostTests.passAsync(electron, 100);
  }

  private static async passAsync(electron: FakeElectron, milliseconds: number): Promise<void> {
    electron.webViews.clock.advance(milliseconds);
    for (let turn = 0; turn < 10; turn++)
      await Promise.resolve();
  }

  private static historyOf(window: FakeMainProcessWindow): string {
    return WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "History").map(t => WebViewHostTests.details(t)["action"]).join(",");
  }

  private static async startAsync(declarations: Readonly<Record<string, WebViewDeclaration>> = { browser: WebViewHostTests.DECLARATION }, platform: string = "linux",
    fake: FakeElectron = new FakeElectron()):
    Promise<[FakeElectron, FakeRuntimeLauncher, FakeRuntimeConnection, FakeMainProcessEnvironment]> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const process = new FakeMainProcessEnvironment(platform);
    process.webViews = new Map(Object.entries(declarations));
    const electron = await MainProcessStartFixture.startReadyAsync(platform, launcher, fake, new FakeDeviceIdentity(), process);
    return [electron, launcher, connection, process];
  }

  private static async meetCertificateAsync(contents: FakeWebViewContents): Promise<boolean> {
    const answer = Promise.withResolvers<boolean>();
    contents.prevent("certificate-error", "https://printer.example/", "net::ERR_CERT_AUTHORITY_INVALID", { fingerprint: "A" }, answer.resolve, true);
    const isTrusted = await answer.promise;
    if (!isTrusted) {
      contents.showError("https://printer.example/");
      contents.emit("did-fail-load", {}, -202, "ERR_CERT_AUTHORITY_INVALID", "https://printer.example/", true, 1, 1);
    }
    return isTrusted;
  }

  private async startWithoutAgentsAsync(hasAgents: boolean | null, connection: FakeRuntimeConnection = new FakeRuntimeConnection(),
    declaration: WebViewDeclaration = WebViewHostTests.DECLARATION): Promise<[FakeElectron, FakeRuntimeLauncher, FakeRuntimeConnection]> {
    const launcher = new FakeRuntimeLauncher(connection);
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", declaration]]);
    if (Object.isNull(hasAgents))
      Reflect.set(process, "hasAgents", undefined);
    else
      process.agents = hasAgents;
    const electron = await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process);
    await WebViewHostTests.openAsync(electron);
    await this.commandAsync(launcher, connection, WebViewAction.SetPublicNavigation, "1", []);
    return [electron, launcher, connection];
  }

  private static async startWithAsync(launcher: FakeRuntimeLauncher): Promise<[FakeElectron, FakeMainProcessEnvironment]> {
    const process = new FakeMainProcessEnvironment("linux");
    process.webViews = new Map([["browser", WebViewHostTests.DECLARATION]]);
    return [await MainProcessStartFixture.startReadyAsync("linux", launcher, new FakeElectron(), new FakeDeviceIdentity(), process), process];
  }

  private static async loopbackPassesAsync(electron: FakeElectron, ports: readonly number[]): Promise<string> {
    const contentsId = WebViewHostTests.view(electron, 0).contents.id;
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    return (await Promise.all(ports.map(t => session.requestAsync({ id: t, url: `http://127.0.0.1:${t}/a.png`, webContentsId: contentsId, resourceType: "image" })))).join(",");
  }

  private static portAcknowledgements(connection: FakeRuntimeConnection): string[] {
    return connection.payloads.filter((_, index) => connection.calls[index] === "desktop.webViewPortsBlocked").map(t => JSON.stringify(t));
  }

  private static async openAsync(electron: FakeElectron, pane: JsonObject = WebViewHostTests.PANE, profileKey: unknown = "workspace-1", module: string = "browser",
    platform: string = "linux"): Promise<JsonObject | null> {
    const opened = await WebViewHostTests.openUnattachedAsync(electron, pane, profileKey, module, platform);
    if (Object.isNull(opened))
      return null;
    const answer = JsonReader.fromValue(opened);
    const info = answer.readObject("view");
    const guest = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, answer.readString("partition"));
    await WebViewHostTests.attachAsync(electron, info.readString("id"), guest.contents.id, module, platform);
    return info.toJson();
  }

  private static async openUnattachedAsync(electron: FakeElectron, pane: JsonObject = WebViewHostTests.PANE, profileKey: unknown = "workspace-1", module: string = "browser",
    platform: string = "linux"): Promise<JsonObject | null> {
    const opened = await electron.ipcMain.invoke("desktop:webViewOpen", MainProcessStartFixture.trustedEvent(platform), module, pane, profileKey);
    return Object.isNull(opened) ? null : WebViewHostTests.json(opened);
  }

  private static toolsStates(electron: FakeElectron): string {
    return WebViewHostTests.windowEvents(MainProcessStartFixture.firstWindow(electron)).filter(t => t["kind"] === "DeveloperTools")
      .map(t => JsonReader.fromValue(t["details"]).readBoolean("isOpen")).join(",");
  }

  private static attachGuest(electron: FakeElectron, view: string): FakeWebView {
    const windowId = MainProcessStartFixture.firstWindow(electron).webContents.id;
    const guest = electron.webViews.createGuest(windowId, WebViewHostTests.PARTITION);
    electron.webViews.claim(windowId, WebViewHostTests.PARTITION, view);
    electron.webViews.attached(windowId, guest.contents);
    return guest;
  }

  private static destroy(guest: FakeWebView): void {
    guest.contents.destroyed = true;
    guest.contents.emit("destroyed");
  }

  private static async attachAsync(electron: FakeElectron, view: string, contentsId: unknown, module: string = "browser", platform: string = "linux"): Promise<unknown> {
    return await electron.ipcMain.invoke("desktop:webViewAttach", MainProcessStartFixture.trustedEvent(platform), module, view, contentsId);
  }

  private static input(key: string, code: string, isMod: boolean, platform: string, type: string = "keyDown", isAutoRepeat: boolean = false): JsonObject {
    const isMac = platform === "darwin";
    return { type, key, code, isAutoRepeat, control: isMod && !isMac, alt: false, shift: false, meta: isMod && isMac };
  }

  private static answer(electron: FakeElectron, platform: string, window: FakeMainProcessWindow, press: unknown, hasRun: unknown): void {
    electron.ipcMain.send("desktop:webViewShortcutAnswer", MainProcessStartFixture.trustedEvent(platform, window.id), press, hasRun);
  }

  private static shortcuts(window: FakeMainProcessWindow): JsonObject[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:webViewShortcut").map(t => WebViewHostTests.json(t[1]));
  }

  private static settled(answer: unknown): { readonly answer: Promise<unknown>; readonly isSettled: boolean } {
    const state = { answer: Promise.resolve(answer), isSettled: false };
    void state.answer.finally(() => {
      state.isSettled = true;
    });
    return state;
  }

  private static async keepAsync(electron: FakeElectron, views: unknown): Promise<unknown> {
    const event = MainProcessStartFixture.trustedEvent("linux");
    electron.ipcMain.send("desktop:webViewKeep", event, views);
    await Condition.waitAsync(() => !Object.isUndefined(event.returnValue));
    return event.returnValue;
  }

  private static async moveAsync(electron: FakeElectron): Promise<FakeWebView> {
    const window = MainProcessStartFixture.firstWindow(electron);
    const old = WebViewHostTests.view(electron, 0);
    await WebViewHostTests.keepAsync(electron, [["browser", "1"]]);
    WebViewHostTests.expect(electron, "1");
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    electron.webViews.claim(window.webContents.id, WebViewHostTests.PARTITION, "1");
    electron.webViews.attached(window.webContents.id, guest.contents);
    old.contents.destroyed = true;
    old.contents.emit("destroyed");
    await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    return guest;
  }

  private static async takeNewPageAsync(electron: FakeElectron, prepare: (guest: FakeWebView) => void = () => undefined): Promise<FakeWebView> {
    const window = MainProcessStartFixture.firstWindow(electron);
    const old = WebViewHostTests.view(electron, 0);
    old.contents.destroyed = true;
    old.contents.emit("destroyed");
    const guest = electron.webViews.createGuest(window.webContents.id, WebViewHostTests.PARTITION);
    prepare(guest);
    await WebViewHostTests.attachAsync(electron, "1", guest.contents.id);
    return guest;
  }

  private static domainCalls(guest: FakeWebView): readonly SentDebuggerCommand[] {
    return guest.contents.debugger.sent.filter(t => WebViewHostTests.DOMAIN_METHODS.includes(t.method));
  }

  private static expect(electron: FakeElectron, view: string): unknown {
    const event = MainProcessStartFixture.trustedEvent("linux");
    electron.ipcMain.send("desktop:webViewExpect", event, "browser", view);
    return event.returnValue;
  }

  private static async openInspectableAsync(electron: FakeElectron): Promise<string> {
    const answer = await electron.ipcMain.invoke("desktop:webViewOpen", MainProcessStartFixture.trustedEvent("linux"), "browser", WebViewHostTests.PANE, "workspace-1", null,
      WebViewHostTests.REFUSING, new WebViewHistoryRules().toJson(), true);
    return JsonReader.fromValue(answer).readObject("view").readString("id");
  }

  private static view(electron: FakeElectron, index: number): FakeWebView {
    const view = electron.webViews.views[index];
    Assert.isDefined(view);
    return view;
  }

  private static watched(window: FakeMainProcessWindow): string[] {
    return WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "WatchedKey").map(t => JSON.stringify(WebViewHostTests.details(t)));
  }

  private static windowEvents(window: FakeMainProcessWindow): JsonObject[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:webViewEvent").map(t => WebViewHostTests.json(t[1]));
  }

  private static enterFullScreen(electron: FakeElectron, contents: FakeWebViewContents): void {
    contents.inputInPage("mouseDown");
    Assert.isTrue(electron.webViews.session(WebViewHostTests.PARTITION).askPermission(contents.id, "fullscreen"));
    contents.emit("enter-html-full-screen");
  }

  private static leaveFullScreenAsync(electron: FakeElectron, view: string): Promise<unknown> {
    return Promise.resolve(electron.ipcMain.invoke("desktop:webViewAct", MainProcessStartFixture.trustedEvent("linux"), "browser", view, "LeaveFullScreen"));
  }

  private static refusals(window: FakeMainProcessWindow): number {
    return WebViewHostTests.windowEvents(window).filter(t => t["kind"] === "RequestRefused").length;
  }

  private static escapedAsync(contents: FakeWebViewContents, count: number): Promise<void> {
    return Condition.waitAsync(() => WebViewHostTests.escapes(contents) === count);
  }

  private static escapes(contents: FakeWebViewContents): number {
    return contents.inputs.filter(t => t.type === "keyDown" && t.keyCode === "Escape").length;
  }

  private static screenFills(window: FakeMainProcessWindow): string {
    return window.calls.filter(t => t.startsWith("setFullScreen")).join("|");
  }

  private static fullScreens(events: readonly JsonObject[]): JsonObject[] {
    return events.filter(t => t["kind"] === "FullScreen").map(t => WebViewHostTests.details(t));
  }

  private static requested(events: readonly JsonObject[]): JsonObject[] {
    return events.filter(t => t["kind"] === "NewWindowRequested").map(t => WebViewHostTests.details(t));
  }

  private static answers(connection: FakeRuntimeConnection): JsonObject[] {
    return connection.calls.map((t, i) => [t, connection.payloads[i]] as const).filter(t => t[0] === "desktop.webViewAnswered").map(t => WebViewHostTests.json(t[1]));
  }

  private static runtimeEvents(connection: FakeRuntimeConnection): JsonObject[] {
    return connection.calls.map((t, i) => [t, connection.payloads[i]] as const).filter(t => t[0] === "desktop.webViewEvents")
      .flatMap(t => JsonReader.fromValue(t[1]).readObjectArray("events").map(u => u.toJson()));
  }

  private static screenshotsSent(electron: FakeElectron): number {
    return electron.webViews.views.filter(t => t.contents.debugger.methods().includes("Page.captureScreenshot")).length;
  }

  private static json(value: unknown): JsonObject {
    return JsonReader.fromValue(value).toJson();
  }

  private static details(event: JsonObject | undefined): JsonObject {
    return JsonReader.fromValue(event).readObject("details").toJson();
  }

  private async holdLookupAsync(electron: FakeElectron, launcher: FakeRuntimeLauncher, connection: FakeRuntimeConnection): Promise<PromiseWithResolvers<readonly string[]>> {
    const view = WebViewHostTests.view(electron, 0);
    const session = electron.webViews.session(WebViewHostTests.PARTITION);
    const lookup = Promise.withResolvers<readonly string[]>();
    session.lookups.set("example.com", lookup.promise);
    session.addresses.set("example.org", ["93.184.215.15"]);
    await this.commandAsync(launcher, connection, WebViewAction.SetAllowedOrigins, "1", ["https://example.com", "https://example.org"]);
    view.contents.show("https://example.com/a");
    view.contents.show("https://example.org/b");
    return lookup;
  }

  private async commandAsync(launcher: FakeRuntimeLauncher, connection: FakeRuntimeConnection, action: WebViewAction, view: string | null = null, value: JsonValue = null,
    module: string = "browser"): Promise<JsonObject> {
    const call = ++this.calls;
    launcher.listener?.onEvent(new Event(ShellEvents.webViewCommand, new WebViewCommand(call, module, action, view, value).toJson()));
    await Condition.waitAsync(() => WebViewHostTests.answers(connection).some(t => t["call"] === call));
    const answer = WebViewHostTests.answers(connection).find(t => t["call"] === call);
    Assert.isDefined(answer);
    return answer;
  }
}
