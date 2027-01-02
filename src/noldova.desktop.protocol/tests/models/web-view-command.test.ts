/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewAction, WebViewCommand } from "@noldova/desktop.protocol";

@TestClass
export class WebViewCommandTests {
  @TestMethod
  public pinsItsWireFormForEachAction(): void {
    const send = { method: "Page.captureScreenshot", params: { format: "png" }, timeoutMilliseconds: 10000 };
    const commands: readonly [WebViewAction, string | null, JsonValue][] = [
      [WebViewAction.List, null, null],
      [WebViewAction.Navigate, "7", "https://example.com/"],
      [WebViewAction.Back, "7", null],
      [WebViewAction.Forward, "7", null],
      [WebViewAction.Reload, "7", null],
      [WebViewAction.Stop, "7", null],
      [WebViewAction.SetAllowedOrigins, "7", ["https://example.com", "https://*.example.org"]],
      [WebViewAction.SetPublicNavigation, "7", []],
      [WebViewAction.SetAllowedOrigins, "7", { origins: [], networkSites: ["https://internal.example.com"] }],
      [WebViewAction.ClearProfile, null, "workspace-1"],
      [WebViewAction.ClearProfile, null, { profileKey: "workspace-1", kinds: ["SiteData"] }],
      [WebViewAction.ClearProfile, null, { profileKey: "workspace-1", kinds: ["Permissions", "SiteData"] }],
      [WebViewAction.ClearProfile, null, { profileKey: "workspace-1", kinds: ["SavedFiles"] }],
      [WebViewAction.Send, "7", send],
      [WebViewAction.SetControlled, "7", true],
      [WebViewAction.SetControlled, "7", false],
      [WebViewAction.LeaveFullScreen, "7", null],
      [WebViewAction.SetFiltered, "7", false],
      [WebViewAction.SetDownloads, "7", "Refuse"],
      [WebViewAction.SetDownloads, "7", "Wait"],
      [WebViewAction.SetDownloads, "7", "Allow"],
      [WebViewAction.SetPrivacy, null, { profileKey: "workspace-1", privacy: { thirdPartyCookies: "Block" } }],
      [WebViewAction.ClearSiteData, null, { profileKey: "workspace-1", origin: "https://example.com" }],
      [WebViewAction.ClearSiteData, null, { profileKey: "workspace-1", origin: "http://sub.example.com:8080" }],
      [WebViewAction.ClearSiteData, null, { profileKey: "workspace-1", origin: "https://[::1]:65535" }],
      [WebViewAction.FindStoredSites, null, { profileKey: "workspace-1", origins: ["https://example.com", "http://sub.example.com:8080"] }],
      [WebViewAction.FindStoredSites, null, { profileKey: "workspace-1", origins: ["https://example.com.", "http://sub.example.com.:8080", "https://example.com"] }],
      [WebViewAction.FindStoredSites, null, { profileKey: "workspace-1", origins: Array.from({ length: 100 }, (_, t) => `https://s${t}.example`) }],
      [WebViewAction.RemoveKeptEntries, null, "workspace-1"],
      [WebViewAction.RemoveKeptEntries, null, { profileKey: "workspace-1", entries: { hosts: ["example.com", "localhost:8080", "example.com:443"] } }],
      [WebViewAction.RemoveKeptEntries, null, { profileKey: "workspace-1", entries: { hosts: ["my_shop.example.com", "-a-.example.com", "xn--bcher-kva.example", "example.com.", "[::1]:8080", "a!b.example"] } }],
      [WebViewAction.RemoveKeptEntries, null, { profileKey: "workspace-1", entries: { addresses: ["https://example.com/a?b=c", "http://[::1]:8080/", "file:///Trip%20report.html"] } }],
      [WebViewAction.RemoveKeptEntries, null, { profileKey: "workspace-1", entries: { hosts: Array.from({ length: 99 }, (_, t) => `s${t}.example`), addresses: ["https://example.com/"] } }]
    ];

    for (const [action, view, value] of commands) {
      const text = JSON.stringify({ call: 3, module: "browser", action, ...Object.isNull(view) ? {} : { view }, ...Object.isNull(value) ? {} : { value } });

      Assert.areEqual(text, JSON.stringify(new WebViewCommand(3, "browser", action, view, value).toJson()));
      Assert.areEqual(text, JSON.stringify(WebViewCommand.fromJson(JsonReader.parse(text).toJson()).toJson()));
    }
  }

  @TestMethod
  public refusesAValueOrAViewThatDoesntFitTheAction(): void {
    const send = { method: "Page.enable", params: {}, timeoutMilliseconds: 100 };
    const values: readonly [WebViewAction, JsonValue][] = [
      [WebViewAction.Navigate, String.empty],
      [WebViewAction.Navigate, `https://example.com/${"a".repeat(32768)}`],
      [WebViewAction.Back, "x"],
      [WebViewAction.SetAllowedOrigins, "https://example.com"],
      [WebViewAction.SetAllowedOrigins, [" "]],
      [WebViewAction.SetPublicNavigation, true],
      [WebViewAction.SetAllowedOrigins, { origins: [] }],
      [WebViewAction.SetAllowedOrigins, { origins: null, networkSites: [] }],
      [WebViewAction.SetPublicNavigation, { origins: [], networkSites: [false] }],
      [WebViewAction.Send, { ...send, timeoutMilliseconds: 10001 }],
      [WebViewAction.Send, { ...send, timeoutMilliseconds: 0 }],
      [WebViewAction.Send, { ...send, params: [] }],
      [WebViewAction.Send, { ...send, sessionId: "child" }],
      [WebViewAction.Send, { params: {}, timeoutMilliseconds: 100 }],
      [WebViewAction.Send, "Page.enable"],
      [WebViewAction.SetControlled, null],
      [WebViewAction.SetControlled, "true"],
      [WebViewAction.LeaveFullScreen, true],
      [WebViewAction.SetFiltered, null],
      [WebViewAction.SetDownloads, null],
      [WebViewAction.SetDownloads, "Ask"]
    ];

    for (const [action, value] of values)
      Assert.areEqual("value", Assert.throws(() => new WebViewCommand(1, "browser", action, "7", value), ArgumentException).parameterName);
    Assert.areEqual("value", Assert.throws(() => new WebViewCommand(1, "browser", WebViewAction.ClearProfile, null, "A"), ArgumentException).parameterName);
    for (const [action, value] of [
      [WebViewAction.ClearProfile, null],
      [WebViewAction.ClearProfile, { profileKey: "workspace-1" }],
      [WebViewAction.ClearProfile, { profileKey: "workspace-1", kinds: [] }],
      [WebViewAction.ClearProfile, { profileKey: "workspace-1", kinds: "SiteData" }],
      [WebViewAction.ClearProfile, { profileKey: "workspace-1", kinds: ["Files"] }],
      [WebViewAction.ClearProfile, { profileKey: "workspace-1", kinds: ["SiteData", "SiteData"] }],
      [WebViewAction.ClearProfile, { profileKey: "A", kinds: ["SiteData"] }],
      [WebViewAction.ClearProfile, { profileKey: "workspace-1", kinds: ["SiteData"], view: "7" }],
      [WebViewAction.SetPrivacy, "workspace-1"],
      [WebViewAction.SetPrivacy, { privacy: {} }],
      [WebViewAction.SetPrivacy, { profileKey: "A", privacy: {} }],
      [WebViewAction.SetPrivacy, { profileKey: "workspace-1", privacy: { thirdPartyCookies: "Some" } }],
      [WebViewAction.SetPrivacy, { profileKey: "workspace-1", privacy: {}, view: "7" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "https://example.com/path" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "file:///etc" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "https://example.com:bad" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "https://example.com\\path" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "https://Example.com" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "https://example.com:443" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "http://example.com:80" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "https://example.com:65536" }],
      [WebViewAction.ClearSiteData, { profileKey: "workspace-1", origin: "https://-example.com" }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1" }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: "https://example.com" }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: [] }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: [7] }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: ["https://example.com", "https://example.com/path"] }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: ["https://example.com.."] }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: ["https://.example.com"] }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: ["https://[::1]."] }],
      [WebViewAction.FindStoredSites, { profileKey: "workspace-1", origins: Array.from({ length: 101 }, (_, t) => `https://s${t}.example`) }],
      [WebViewAction.FindStoredSites, { profileKey: "Not a key", origins: ["https://example.com"] }],
      [WebViewAction.RemoveKeptEntries, "Not a key"],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1" }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: {} }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: [], addresses: [] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: "example.com" } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: null, addresses: ["https://example.com/"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { addresses: null } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: ["https://example.com"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: ["Example.com"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: [""] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: ["example.com/"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: ["me@example.com"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: ["my shop.example"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: [7] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { addresses: ["file:///folder/Trip.html"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { addresses: ["file:///folder%2FTrip.html"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { addresses: ["example.com/"] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { addresses: [7] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { addresses: [`https://example.com/${"a".repeat(32768)}`] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: ["example.com"], origins: [] } }],
      [WebViewAction.RemoveKeptEntries, { profileKey: "workspace-1", entries: { hosts: Array.from({ length: 101 }, (_, t) => `s${t}.example`) } }]
    ] as const)
      Assert.areEqual("value", Assert.throws(() => new WebViewCommand(1, "browser", action, null, value), ArgumentException).parameterName);
    Assert.areEqual("view", Assert.throws(() => new WebViewCommand(1, "browser", WebViewAction.Navigate, null, "https://example.com/"), ArgumentException).parameterName);
    Assert.areEqual("view", Assert.throws(() => new WebViewCommand(1, "browser", WebViewAction.List, "7"), ArgumentException).parameterName);
    Assert.areEqual("call", Assert.throws(() => new WebViewCommand(0, "browser", WebViewAction.List), ArgumentException).parameterName);
    Assert.areEqual("module", Assert.throws(() => new WebViewCommand(1, "desktop", WebViewAction.List), ArgumentException).parameterName);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    Assert.areEqual("$.action", Assert.throws(() => WebViewCommand.fromJson({ call: 1, module: "browser", action: "open" }), JsonException).path);
    Assert.areEqual("$.value", Assert.throws(() => WebViewCommand.fromJson({ call: 1, module: "browser", action: "Navigate", view: "7", value: 1 }), JsonException).path);
  }
}
