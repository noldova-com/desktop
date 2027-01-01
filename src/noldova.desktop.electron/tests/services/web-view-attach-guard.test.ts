/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewAttachParams } from "../../src/interfaces/i-web-view-attach-params.js";
import type { IWebViewAttachPreferences } from "../../src/interfaces/i-web-view-attach-preferences.js";
import { WebViewAttachGuard } from "../../src/services/web-view-attach-guard.js";
import { FakePreventableEvent } from "../fixtures/fake-preventable-event.fixture.js";

class JudgedAttach {
  public readonly asked: string[] = [];
  public readonly logs: string[] = [];
  public readonly claims: string[] = [];
  public readonly guard: WebViewAttachGuard;

  public constructor(claimed: readonly string[] = []) {
    this.guard = new WebViewAttachGuard((windowId, partition) => {
      this.asked.push(`${windowId} ${partition}`);
      return windowId === WebViewAttachGuardTests.WINDOW && partition === WebViewAttachGuardTests.PARTITION;
    }, (windowId, partition, view) => {
      this.claims.push(`${windowId} ${partition} ${view}`);
      return claimed.includes(`${windowId} ${partition} ${view}`);
    }, t => this.logs.push(t));
  }
}

@TestClass
export class WebViewAttachGuardTests {
  public static readonly WINDOW: number = 3;
  public static readonly PARTITION: string = "persist:browser.workspace-1";

  @TestMethod
  public allowsTheWindowsWebviewOnABlankPageInItsViewsPartitionAndLocksItDown(): void {
    const { guard, asked, logs } = new JudgedAttach();
    const event = new FakePreventableEvent();
    const preferences: IWebViewAttachPreferences = {
      preload: "file:///forbidden.js",
      preloadURL: "file:///forbidden.js",
      nodeIntegration: true,
      nodeIntegrationInSubFrames: true,
      nodeIntegrationInWorker: true,
      contextIsolation: false,
      sandbox: false,
      webSecurity: false,
      allowRunningInsecureContent: true,
      webviewTag: true,
      navigateOnDragDrop: true,
      safeDialogs: false,
      zoomMode: "default",
      transparent: true
    };

    guard.judge(WebViewAttachGuardTests.WINDOW, false, event, preferences, { src: "about:blank", partition: WebViewAttachGuardTests.PARTITION });

    Assert.isFalse(event.isPrevented);
    Assert.areEqual(JSON.stringify({
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      safeDialogs: true,
      zoomMode: "isolated",
      transparent: false,
      disableHtmlFullscreenWindowResize: true,
      autoplayPolicy: "document-user-activation-required"
    }), JSON.stringify(preferences));
    Assert.areEqual(`3 ${WebViewAttachGuardTests.PARTITION}`, asked.join(","));
    Assert.areEqual(0, logs.length);
  }

  @TestMethod
  @TestData("noldovaView=view:7", "no-user-gesture-required", "3 persist:browser.workspace-1 7")
  @TestData("noldovaView=view:8", "document-user-activation-required", "3 persist:browser.workspace-1 8")
  @TestData("", "document-user-activation-required", "")
  public letsOnlyTheViewThatMayStartItsSoundStartIt(webpreferences: string, policy: string, asked: string): void {
    const asks: string[] = [];
    const guard = new WebViewAttachGuard(() => true, () => false, () => undefined, (windowId, partition, view) => {
      asks.push(`${windowId} ${partition} ${view}`);
      return view === "7";
    });
    const preferences: IWebViewAttachPreferences = { autoplayPolicy: "no-user-gesture-required" };

    guard.judge(WebViewAttachGuardTests.WINDOW, false, new FakePreventableEvent(), preferences, { src: "about:blank", partition: WebViewAttachGuardTests.PARTITION, webpreferences });

    Assert.areEqual(policy, preferences.autoplayPolicy);
    Assert.areEqual(asked, asks.join(","));
  }

  @TestMethod
  public dropsTheWebviewsOwnBlinkFeaturesSoItKeepsTheWindowsOnes(): void {
    const { guard } = new JudgedAttach();
    const preferences: IWebViewAttachPreferences = { disableBlinkFeatures: "Auxclick", enableBlinkFeatures: "WebBluetooth", experimentalFeatures: true };

    guard.judge(WebViewAttachGuardTests.WINDOW, false, new FakePreventableEvent(), preferences, { src: "about:blank", partition: WebViewAttachGuardTests.PARTITION });

    Assert.areEqual(JSON.stringify([false, false, false]), JSON.stringify(["disableBlinkFeatures", "enableBlinkFeatures", "experimentalFeatures"].map(t => t in preferences)));
  }

  @TestMethod
  @TestData("persist:other.workspace-1", "about:blank")
  @TestData(null, "about:blank")
  @TestData(null, "https://example.com/")
  public refusesAndLogsAnIntruderWebviewWithAnotherPartition(partition: string | null, src: string): void {
    const { guard, logs } = new JudgedAttach();
    const event = new FakePreventableEvent();
    const preferences: IWebViewAttachPreferences = { preload: "file:///forbidden.js" };

    guard.judge(WebViewAttachGuardTests.WINDOW, false, event, preferences, Object.isNull(partition) ? { src } : { src, partition });

    Assert.isTrue(event.isPrevented);
    Assert.areEqual("file:///forbidden.js", preferences.preload);
    Assert.areEqual(`A <webview> in window 3 was refused, because its partition "${partition ?? String.empty}" belongs to no web view the window opened.`,
      logs.join("|"));
  }

  @TestMethod
  @TestData("https://example.com/form")
  @TestData(String.empty)
  @TestData(null)
  public startsTheWindowsWebviewInItsViewsPartitionOnABlankPageWhateverAddressItCarries(src: string | null): void {
    const { guard, logs } = new JudgedAttach();
    const event = new FakePreventableEvent();
    const params: IWebViewAttachParams = Object.isNull(src) ? { partition: WebViewAttachGuardTests.PARTITION } : { src, partition: WebViewAttachGuardTests.PARTITION };

    guard.judge(WebViewAttachGuardTests.WINDOW, false, event, {}, params);

    Assert.isFalse(event.isPrevented);
    Assert.areEqual("about:blank", params.src);
    Assert.areEqual(0, logs.length);
  }

  @TestMethod
  @TestData("https://example.com/form")
  @TestData(null)
  public startsAWebviewAViewClaimsWithNoPageSoTheViewCanRestoreItsOwn(src: string | null): void {
    const { guard, logs } = new JudgedAttach([`${WebViewAttachGuardTests.WINDOW} ${WebViewAttachGuardTests.PARTITION} 1`]);
    const event = new FakePreventableEvent();
    const preferences: IWebViewAttachPreferences = { preload: "file:///forbidden.js", sandbox: false, noldovaView: "view:1" };
    const webpreferences = "noldovaView=view:1";
    const params: IWebViewAttachParams = Object.isNull(src) ? { partition: WebViewAttachGuardTests.PARTITION, webpreferences }
      : { src, partition: WebViewAttachGuardTests.PARTITION, webpreferences };

    guard.judge(WebViewAttachGuardTests.WINDOW, false, event, preferences, params);

    Assert.isFalse(event.isPrevented);
    Assert.areEqual(String.empty, params.src);
    Assert.areEqual(JSON.stringify([undefined, true, false]), JSON.stringify([preferences.preload, preferences.sandbox, "noldovaView" in preferences]));
    Assert.areEqual(0, logs.length);
  }

  @TestMethod
  @TestData("noldovaView=view:2")
  @TestData("noldovaView=view:")
  @TestData("noldovaView=1")
  @TestData("sandbox=yes,noldovaView=view:1")
  @TestData(null)
  public claimsAWebviewOnlyForTheViewItNamesSoAnotherViewsExpectationNeverTakesIt(webpreferences: string | null): void {
    const { guard, logs, claims } = new JudgedAttach([`${WebViewAttachGuardTests.WINDOW} ${WebViewAttachGuardTests.PARTITION} 1`]);
    const event = new FakePreventableEvent();
    const params: IWebViewAttachParams = Object.isNull(webpreferences) ? { partition: WebViewAttachGuardTests.PARTITION }
      : { partition: WebViewAttachGuardTests.PARTITION, webpreferences };

    guard.judge(WebViewAttachGuardTests.WINDOW, false, event, {}, params);

    Assert.isFalse(event.isPrevented);
    Assert.areEqual("about:blank", params.src);
    Assert.areEqual(webpreferences === "noldovaView=view:2" ? `3 ${WebViewAttachGuardTests.PARTITION} 2` : String.empty, claims.join(","));
    Assert.areEqual(0, logs.length);
  }

  @TestMethod
  public refusesAWebviewInsideAWebViewsPageWithoutAsking(): void {
    const { guard, asked, logs } = new JudgedAttach();
    const event = new FakePreventableEvent();

    guard.judge(WebViewAttachGuardTests.WINDOW, true, event, {}, { src: "about:blank", partition: WebViewAttachGuardTests.PARTITION });

    Assert.isTrue(event.isPrevented);
    Assert.areEqual("0,0", [asked.length, logs.length].join(","));
  }
}
