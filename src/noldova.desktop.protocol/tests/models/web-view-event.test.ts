/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewEvent, WebViewEventKind } from "@noldova/desktop.protocol";

@TestClass
export class WebViewEventTests {
  private static readonly VALID: ReadonlyMap<WebViewEventKind, JsonObject> = new Map<WebViewEventKind, JsonObject>([
    [WebViewEventKind.Opened, { pane: { name: "browser.pane" }, profileKey: "workspace-1" }],
    [WebViewEventKind.Closed, {}],
    [WebViewEventKind.State, { address: "https://example.com/", title: "Example", isLoading: false, canGoBack: true, canGoForward: false }],
    [WebViewEventKind.LoadFailed, { address: "https://example.com/", code: -105, description: "ERR_NAME_NOT_RESOLVED" }],
    [WebViewEventKind.LoadFailed, { address: "https://printer.example/", code: -202, description: "ERR_CERT_AUTHORITY_INVALID", certificate: "Untrusted", id: "1" }],
    [WebViewEventKind.LoadFailed, { address: "https://printer.example/", code: -202, description: "ERR_CERT_AUTHORITY_INVALID", certificate: "Untrusted", isStrict: true }],
    [WebViewEventKind.State, { address: "https://printer.example/", title: "Printer", isLoading: false, canGoBack: false, canGoForward: false, isUntrusted: true }],
    [WebViewEventKind.LinkPressed, { address: "https://example.net/" }],
    [WebViewEventKind.PageUsed, { origin: "https://example.net" }],
    [WebViewEventKind.NavigationRefused, { address: "https://example.net/", origin: "https://example.net", isRedirect: true, fromPress: false, isUnreachable: true, isProxied: true }],
    [WebViewEventKind.NavigationRefused, { address: "http://nas:4600/", origin: "http://nas:4600", isRedirect: false, fromPress: false, isAppPort: true }],
    [WebViewEventKind.FrameNavigationRefused, { address: "https://example.net/", origin: "https://example.net", isRedirect: false, frameId: 7 }],
    [WebViewEventKind.PopUpRefused, { origin: "https://example.net" }],
    [WebViewEventKind.Crashed, {}],
    [WebViewEventKind.ProfileCleared, { profileKey: "workspace-1" }],
    [WebViewEventKind.RequestRefused, { request: "download", origin: "https://example.com" }],
    [WebViewEventKind.PermissionRequested, { id: "3", origin: "https://example.com", permissions: ["Camera", "Microphone"], fromPress: true, canRemember: false }],
    [WebViewEventKind.PermissionSettled, { id: "3" }],
    [WebViewEventKind.AppLinkRequested, { id: "4", origin: "https://example.com", scheme: "example-meetings", app: "Example Meetings" }],
    [WebViewEventKind.AppLinkSettled, { id: "4" }],
    [WebViewEventKind.SignInRequested, { id: "4", host: "example.com", isProxy: false, isSecure: true, isRetry: false }],
    [WebViewEventKind.SignInRequested, { id: "4", host: "proxy.test:8080", isProxy: true, isSecure: false, isRetry: true }],
    [WebViewEventKind.SignInSettled, { id: "4" }],
    [WebViewEventKind.SoundChanged, { isPlaying: true, isMuted: false }],
    [WebViewEventKind.PermissionUsed, { origin: "https://example.com", permissions: ["Camera"] }],
    [WebViewEventKind.DevicesEnded, { origin: "https://example.com", permissions: ["Camera"] }],
    [WebViewEventKind.FilesGiven, { origin: "https://example.com" }],
    [WebViewEventKind.NewWindowRequested, { address: "https://example.com/next", hadRecentInput: true, origin: "https://example.com", disposition: "background-tab", fromPress: true, fromLink: true, linkPress: "click" }],
    [WebViewEventKind.Protocol, { method: "Page.loadEventFired", params: { timestamp: 1 }, isCut: false }],
    [WebViewEventKind.Dropped, { count: 3 }],
    [WebViewEventKind.Key, { name: "reload" }],
    [WebViewEventKind.WatchedKey, { name: "pan", isDown: true }],
    [WebViewEventKind.History, { action: "Back" }],
    [WebViewEventKind.Zoom, { factor: 1.25 }],
    [WebViewEventKind.Zoom, { factor: 1.25, bySite: true }],
    [WebViewEventKind.Found, { matches: 4, active: 2 }],
    [WebViewEventKind.Favicon, { image: "data:image/png;base64,iVBORw0KGgo=" }],
    [WebViewEventKind.Controlled, { isControlled: true }],
    [WebViewEventKind.DeveloperTools, { isOpen: true }],
    [WebViewEventKind.DeveloperTools, { isOpen: true, dock: "Bottom", share: 0.4 }],
    [WebViewEventKind.PictureInPicture, { isOpen: false, isAskedBack: true }],
    [WebViewEventKind.SecurityKeyRequested, { id: "3", origin: "https://example.com", frameOrigin: null, accounts: [] }],
    [WebViewEventKind.SecurityKeyRequested, { id: "3", origin: "https://example.com", frameOrigin: "https://example.net", accounts: [{ id: "AQID", name: "ada" }] }],
    [WebViewEventKind.SecurityKeySettled, { id: "3" }],
    [WebViewEventKind.FullScreen, { isFullScreen: true, origin: "https://example.com" }],
    [WebViewEventKind.Download, { download: { id: "1", view: "7", address: "https://example.com/a.zip", name: "a.zip", type: "application/zip", received: 5, total: 9,
      canResume: true, state: "Progressing" } }],
    [WebViewEventKind.DownloadsRunning, { running: 2 }],
    [WebViewEventKind.ContextMenu, { menu: { number: 1, x: 4, y: 5, isKeyboard: false, page: "https://example.com/", linkText: "", selection: "cat", isEditable: false,
      suggestions: [], actions: ["Copy"] } }]
  ]);

  @TestMethod
  public pinsTheWireFormOfEveryKind(): void {
    for (const [kind, details] of WebViewEventTests.VALID) {
      const event = new WebViewEvent("browser", "7", kind, details);
      const text = JSON.stringify({ module: "browser", view: "7", kind, ...Object.keys(details).length === 0 ? {} : { details } });

      Assert.areEqual(text, JSON.stringify(event.toJson()));
      Assert.areEqual(text, JSON.stringify(WebViewEvent.fromJson(JsonReader.parse(text).toJson()).toJson()));
    }
  }

  @TestMethod
  public carriesANewWindowRequestWithoutADisposition(): void {
    const text = "{\"module\":\"browser\",\"view\":\"7\",\"kind\":\"NewWindowRequested\",\"details\":{\"address\":\"https://example.com/next\",\"hadRecentInput\":true,\"origin\":null}}";

    const event = WebViewEvent.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(text, JSON.stringify(event.toJson()));
    Assert.isFalse(Object.hasOwn(event.details, "disposition"));
  }

  @TestMethod
  public carriesARefusedNavigationWithoutFromPress(): void {
    const text = "{\"module\":\"browser\",\"view\":\"7\",\"kind\":\"NavigationRefused\",\"details\":{\"address\":\"https://example.net/\",\"origin\":\"https://example.net\",\"isRedirect\":false}}";

    const event = WebViewEvent.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(text, JSON.stringify(event.toJson()));
    Assert.isFalse(Object.hasOwn(event.details, "fromPress"));
  }

  @TestMethod
  public carriesANewWindowRequestWithFromPressButWithoutFromLink(): void {
    const text = "{\"module\":\"browser\",\"view\":\"7\",\"kind\":\"NewWindowRequested\",\"details\":{\"address\":\"https://example.com/next\",\"hadRecentInput\":true,\"origin\":null,\"disposition\":\"background-tab\",\"fromPress\":true}}";

    const event = WebViewEvent.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(text, JSON.stringify(event.toJson()));
    Assert.isFalse(Object.hasOwn(event.details, "fromLink"));
  }

  @TestMethod
  public carriesANewWindowRequestWithoutFromPress(): void {
    const text = "{\"module\":\"browser\",\"view\":\"7\",\"kind\":\"NewWindowRequested\",\"details\":{\"address\":\"https://example.com/next\",\"hadRecentInput\":true,\"origin\":null,\"disposition\":\"background-tab\"}}";

    const event = WebViewEvent.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(text, JSON.stringify(event.toJson()));
    Assert.isFalse(Object.hasOwn(event.details, "fromPress"));
  }

  @TestMethod
  public carriesANewWindowRequestWhoseOriginIsUnknown(): void {
    const text = "{\"module\":\"browser\",\"view\":\"7\",\"kind\":\"NewWindowRequested\",\"details\":{\"address\":\"https://example.com/next\",\"hadRecentInput\":false,\"origin\":null,\"disposition\":\"foreground-tab\",\"fromPress\":false}}";

    Assert.areEqual(text, JSON.stringify(WebViewEvent.fromJson(JsonReader.parse(text).toJson()).toJson()));
  }

  @TestMethod
  public carriesTheStateOfAViewWhosePdfIsHidden(): void {
    const text = "{\"module\":\"browser\",\"view\":\"7\",\"kind\":\"State\",\"details\":{\"address\":\"https://example.com/a.pdf\",\"title\":\"a.pdf\",\"isLoading\":false,\"canGoBack\":true,\"canGoForward\":false,\"isPdfHidden\":true}}";

    Assert.areEqual(text, JSON.stringify(WebViewEvent.fromJson(JsonReader.parse(text).toJson()).toJson()));
  }

  @TestMethod
  public carriesThePersonsUseOfAPopUpsPageMarkedAsThePopUps(): void {
    const text = "{\"module\":\"browser\",\"view\":\"7\",\"kind\":\"PageUsed\",\"details\":{\"origin\":\"https://example.net\",\"isPopUp\":true}}";

    Assert.areEqual(text, JSON.stringify(WebViewEvent.fromJson(JsonReader.parse(text).toJson()).toJson()));
  }

  @TestMethod
  public carriesAPageWithoutAnIconAndTheLargestIcon(): void {
    const largest = `data:image/png;base64,${"A".repeat(21_848)}`;

    Assert.isNull(new WebViewEvent("browser", "7", WebViewEventKind.Favicon, { image: null }).details["image"]);
    Assert.areEqual(largest, new WebViewEvent("browser", "7", WebViewEventKind.Favicon, { image: largest }).details["image"]);
  }

  @TestMethod
  public refusesDetailsThatDontFitTheKind(): void {
    const refused = new Map<WebViewEventKind, readonly JsonObject[]>([
      [WebViewEventKind.Closed, [
        { address: "x" }
      ]],
      [WebViewEventKind.State, [
        { address: "x", title: "t", isLoading: false, canGoBack: true },
        { address: "x", title: "t", isLoading: "no", canGoBack: true, canGoForward: false },
        { address: "x", title: "t", isLoading: false, canGoBack: true, canGoForward: false, load: 0 },
        { address: "x", title: "t", isLoading: false, canGoBack: true, canGoForward: false, load: "1" }
      ]],
      [WebViewEventKind.LoadFailed, [
        { address: "x", code: 1.5, description: "d" },
        { address: "x", code: 1, description: "d", certificate: "Bad" },
        { address: "x", code: 1, description: "d", certificate: "Untrusted", isStrict: "true" },
        { address: "x", code: 1, description: "d", certificate: "Untrusted", id: 1 }
      ]],
      [WebViewEventKind.FrameNavigationRefused, [
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false },
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false, frameId: null },
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false, frameId: 0 },
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false, frameId: 2.5 },
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false, frameId: "7" }
      ]],
      [WebViewEventKind.Opened, [
        { pane: { name: "pane" }, profileKey: "a" },
        { pane: { name: "browser.pane" }, profileKey: "A" }
      ]],
      [WebViewEventKind.RequestRefused, [
        { request: "Camera", origin: "https://example.com" }
      ]],
      [WebViewEventKind.NewWindowRequested, [
        { address: "https://example.com/next", hadRecentInput: "yes", origin: null, disposition: "new-window" },
        { address: "https://example.com/next", hadRecentInput: false, origin: 1, disposition: "new-window" },
        { address: "https://example.com/next", hadRecentInput: false, disposition: "new-window" },
        { address: "https://example.com/next", hadRecentInput: false, origin: null, disposition: null },
        { address: "https://example.com/next", hadRecentInput: false, origin: null, disposition: "default", fromPress: null },
        { address: "https://example.com/next", hadRecentInput: false, origin: null, disposition: "default", fromPress: 1 },
        { address: "https://example.com/next", hadRecentInput: false, origin: null, disposition: "default", fromPress: false, fromLink: "yes" },
        { address: "https://example.com/next", hadRecentInput: true, origin: null, fromLink: true, linkPress: 1 }
      ]],
      [WebViewEventKind.PermissionRequested, [
        { id: "3", origin: "https://example.com", permissions: [], fromPress: true, canRemember: true },
        { id: "3", origin: "https://example.com", permissions: "Camera", fromPress: true, canRemember: true },
        { id: "3", origin: "https://example.com", permissions: ["Camera", "Camera"], fromPress: true, canRemember: true },
        { id: "3", origin: "https://example.com", permissions: ["location"], fromPress: true, canRemember: true },
        { id: "3", origin: "https://example.com", permissions: ["Camera"], fromPress: true },
        { id: 3, origin: "https://example.com", permissions: ["Camera"], fromPress: true, canRemember: true }
      ]],
      [WebViewEventKind.PermissionUsed, [{ origin: "https://example.com" }, { origin: "https://example.com", permissions: [] }, { permissions: ["Camera"] }]],
      [WebViewEventKind.DevicesEnded, [{ origin: "https://example.com" }, { origin: "https://example.com", permissions: [] }, { permissions: ["Camera"] }]],
      [WebViewEventKind.FilesGiven, [{}, { origin: null }, { origin: "https://example.com", files: ["one.txt"] }, { origin: "https://example.com", count: 1 }]],
      [WebViewEventKind.PermissionSettled, [{}, { id: 3 }, { id: "3", origin: "x" }]],
      [WebViewEventKind.AppLinkRequested, [{}, { id: "4", origin: "https://example.com", scheme: "example-meetings" }]],
      [WebViewEventKind.AppLinkSettled, [{}, { id: 4 }]],
      [WebViewEventKind.SignInRequested, [{}, { id: "4", host: "example.com", isProxy: false, isSecure: true }, { id: "4", host: "example.com", isProxy: false, isSecure: true, isRetry: false, realm: "Router" }]],
      [WebViewEventKind.SignInSettled, [{}, { id: 4 }]],
      [WebViewEventKind.SoundChanged, [{}, { isPlaying: true }, { isPlaying: 1, isMuted: false }]],
      [WebViewEventKind.PageUsed, [{}, { origin: null }, { origin: "x", key: "a" }, { origin: "x", isPopUp: "yes" }]],
      [WebViewEventKind.PopUpRefused, [{}, { origin: null }, { origin: "x", address: "x" }]],
      [WebViewEventKind.LinkPressed, [{}, { address: false }, { address: "x", origin: "x" }]],
      [WebViewEventKind.NavigationRefused, [
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false, fromPress: null },
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false, fromPress: "yes" },
        { address: "https://example.net/", origin: "https://example.net", isRedirect: false, fromPress: false, isUnreachable: "yes" },
        { address: "http://nas/", origin: "http://nas", isRedirect: false, fromPress: false, isUnreachable: true, isProxied: "yes" },
        { address: "http://nas:4600/", origin: "http://nas:4600", isRedirect: false, fromPress: false, isAppPort: "yes" }
      ]],
      [WebViewEventKind.Protocol, [
        { method: "Page.loadEventFired", params: [], isCut: false }
      ]],
      [WebViewEventKind.DownloadsRunning, [{}, { running: -1 }, { running: "1" }]],
      [WebViewEventKind.Dropped, [
        { count: 0 }
      ]],
      [WebViewEventKind.History, [{}, { action: null }, { action: "Reload" }, { action: "back" }]],
      [WebViewEventKind.Zoom, [
        { factor: 0.2 },
        { factor: 5.5 },
        { factor: "1" }
      ]],
      [WebViewEventKind.Found, [
        { matches: 2, active: 3 },
        { matches: -1, active: 0 },
        { matches: 1.5, active: 0 }
      ]],
      [WebViewEventKind.Favicon, [
        {},
        { image: "data:image/jpeg;base64,/9j/" },
        { image: "https://example.com/favicon.ico" },
        { image: "data:image/png;base64,iVBORw0KGgo" },
        { image: `data:image/png;base64,${"A".repeat(21_852)}` },
        { image: 1 }
      ]],
      [WebViewEventKind.Controlled, [
        {},
        { isControlled: "true" }
      ]],
      [WebViewEventKind.DeveloperTools, [
        {},
        { isOpen: "true" },
        { isOpen: true, dock: "Top" },
        { isOpen: true, dock: "Left", share: 0 },
        { isOpen: true, dock: "Left", share: 1 },
        { isOpen: true, dock: "Left", share: "0.4" }
      ]],
      [WebViewEventKind.PictureInPicture, [
        {},
        { isOpen: true },
        { isOpen: false, isAskedBack: "true" }
      ]],
      [WebViewEventKind.SecurityKeyRequested, [
        {},
        { id: "3", origin: "https://example.com", accounts: [] },
        { id: "3", origin: "https://example.com", frameOrigin: null, accounts: "ada" },
        { id: "3", origin: "https://example.com", frameOrigin: null, accounts: [{ id: "", name: "ada" }] },
        { id: "3", origin: "https://example.com", frameOrigin: null, accounts: Array.from({ length: 101 }, () => ({ id: "AQID", name: "ada" })) }
      ]],
      [WebViewEventKind.SecurityKeySettled, [{}, { id: 3 }]],
      [WebViewEventKind.Download, [
        {},
        { download: [] },
        { download: { id: "1", view: "7", address: "https://example.com/a.zip", name: "a.zip", type: "application/zip", received: 5, total: 9, canResume: true, state: "Done" } }
      ]],
      [WebViewEventKind.ContextMenu, [
        {},
        { menu: [] },
        { menu: { number: 1, x: 4, y: 5, isKeyboard: false, page: "https://example.com/", linkText: "", selection: "cat", isEditable: false, suggestions: [],
          actions: ["Print"] } }
      ]]
    ]);

    for (const [kind, cases] of refused)
      for (const details of cases)
        Assert.areEqual("details", Assert.throws(() => new WebViewEvent("browser", "7", kind, details), ArgumentException).parameterName);
    Assert.areEqual("module", Assert.throws(() => new WebViewEvent("desktop", "7", WebViewEventKind.Closed), ArgumentException).parameterName);
    Assert.areEqual("view", Assert.throws(() => new WebViewEvent("browser", String.empty, WebViewEventKind.Closed), ArgumentException).parameterName);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    Assert.areEqual("$.kind", Assert.throws(() => WebViewEvent.fromJson({ module: "browser", view: "7", kind: "shown" }), JsonException).path);
    Assert.areEqual("$.details", Assert.throws(() => WebViewEvent.fromJson({ module: "browser", view: "7", kind: "Crashed", details: { at: 1 } }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewEvent.fromJson({ module: "browser", view: "7", kind: "Crashed", extra: 1 }), JsonException).path);
  }
}
