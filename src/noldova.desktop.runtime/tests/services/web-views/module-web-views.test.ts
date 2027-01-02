/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  ShellEvents, WebViewAction, WebViewAnswered, WebViewDataKind, WebViewDeclaration, WebViewDownloadPermit, WebViewEvent, WebViewEventKind, WebViewEvents, WebViewFailure, WebViewFailureKind, WebViewPrivacy, WebViewRequest, WebViewResourceType, WebViewThirdPartyCookies, WebViewVerdict
} from "@noldova/desktop.protocol";
import {
  EventRegistry, MethodRegistry, type ModuleContext, ModuleDeclaration, PackageRuntimePartLoader, ServiceRegistry, WebViewCenter, WebViewFailureException, type WebViewProtocolEvent
} from "@noldova/desktop.runtime";

import { EventSinkFixture } from "../../fixtures/event-sink.fixture.js";
import { ModuleContextFixture } from "../../fixtures/module-context.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class ModuleWebViewsTests {
  @TestMethod
  public async drivesTheModulesOwnViewsThroughTheMainProcessAndListsThemFromItsAnswers(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const sink = new EventSinkFixture();
    const center = new WebViewCenter(new TextOutputFixture(), new EventRegistry(sink).declare(ShellEvents.webViewCommand));
    center.check(7);
    const context = ModuleContextFixture.create(
      settings, new MethodRegistry(), new EventRegistry(new EventSinkFixture()), new ServiceRegistry(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, center);

    const navigating = context.webViews.navigateAsync("1", "https://example.net/");
    const moving = context.webViews.actAsync("1", WebViewAction.Back);
    const allowing = context.webViews.setAllowedOriginsAsync("1", ["https://example.com"]);
    const controlling = context.webViews.setControlledAsync("1", true);
    const leaving = context.webViews.leaveFullScreenAsync("1");
    const permitting = context.webViews.setDownloadsAsync("1", WebViewDownloadPermit.Wait);
    const filtering = context.webViews.setFilteredAsync("1", false);
    const clearing = context.webViews.clearProfileAsync("workspace-1");
    const sending = context.webViews.relay.sendAsync("1", "Page.captureScreenshot", { format: "png" }, 5000);
    const browsing = context.webViews.setAllowedOriginsAsync("1", [], true, ["https://internal.example.com"]);
    const choosing = context.webViews.clearProfileAsync("workspace-1", [WebViewDataKind.SiteData]);
    const removing = [
      context.webViews.removeKeptEntriesAsync("workspace-1"),
      context.webViews.removeKeptEntriesAsync("workspace-1", { hosts: ["example.com"] }),
      context.webViews.removeKeptEntriesAsync("workspace-1", { addresses: ["https://example.com/"] })
    ];
    const answers = [{ kind: "Refused", origin: "https://example.net" }, { kind: "NoHistory" }, null, null, null, null, null, null, { data: "AAAA" }, null, null, null, null, null];
    center.answer(7, new WebViewAnswered(1, [{ id: "1", module: "notes", pane: { name: "notes.note", instance: "plan" }, profileKey: "workspace-1" }]));
    answers.forEach((t, index) => center.answer(7, new WebViewAnswered(index + 2, t)));
    const moves = [await navigating, await moving];
    await allowing;
    await controlling;
    await leaving;
    await permitting;
    await filtering;
    await clearing;
    const reply = await sending;
    await browsing;
    await choosing;
    await Promise.all(removing);
    const noEntry = await Assert.throwsAsync(() => context.webViews.removeKeptEntriesAsync("workspace-1", {}), ArgumentException);
    const noKind = await Assert.throwsAsync(() => context.webViews.clearProfileAsync("workspace-1", []), ArgumentException);
    const notMove = await Assert.throwsAsync(() => context.webViews.actAsync("1", WebViewAction.List), ArgumentException);
    await yieldTurn();

    Assert.areEqual("Refused https://example.net,NoHistory null", moves.map(t => `${t.kind} ${t.origin}`).join(","));
    Assert.areEqual("{\"data\":\"AAAA\"}", JSON.stringify(reply));
    Assert.areEqual("action", notMove.parameterName);
    Assert.areEqual("value,value", [noKind, noEntry].map(t => t.parameterName).join(","));
    Assert.areEqual("1 plan", context.webViews.list().map(t => `${t.id} ${t.pane.instance}`).join(","));
    Assert.areEqual([
      "{\"call\":1,\"module\":\"notes\",\"action\":\"List\"}",
      "{\"call\":2,\"module\":\"notes\",\"action\":\"Navigate\",\"view\":\"1\",\"value\":\"https://example.net/\"}",
      "{\"call\":3,\"module\":\"notes\",\"action\":\"Back\",\"view\":\"1\"}",
      "{\"call\":4,\"module\":\"notes\",\"action\":\"SetAllowedOrigins\",\"view\":\"1\",\"value\":[\"https://example.com\"]}",
      "{\"call\":5,\"module\":\"notes\",\"action\":\"SetControlled\",\"view\":\"1\",\"value\":true}",
      "{\"call\":6,\"module\":\"notes\",\"action\":\"LeaveFullScreen\",\"view\":\"1\"}",
      "{\"call\":7,\"module\":\"notes\",\"action\":\"SetDownloads\",\"view\":\"1\",\"value\":\"Wait\"}",
      "{\"call\":8,\"module\":\"notes\",\"action\":\"SetFiltered\",\"view\":\"1\",\"value\":false}",
      "{\"call\":9,\"module\":\"notes\",\"action\":\"ClearProfile\",\"value\":\"workspace-1\"}",
      "{\"call\":10,\"module\":\"notes\",\"action\":\"Send\",\"view\":\"1\",\"value\":{\"method\":\"Page.captureScreenshot\",\"params\":{\"format\":\"png\"},\"timeoutMilliseconds\":5000}}",
      JSON.stringify({ call: 11, module: "notes", action: "SetPublicNavigation", view: "1", value: { origins: [], networkSites: ["https://internal.example.com"] } }),
      JSON.stringify({ call: 12, module: "notes", action: "ClearProfile", value: { profileKey: "workspace-1", kinds: ["SiteData"] } }),
      JSON.stringify({ call: 13, module: "notes", action: "RemoveKeptEntries", value: "workspace-1" }),
      JSON.stringify({ call: 14, module: "notes", action: "RemoveKeptEntries", value: { profileKey: "workspace-1", entries: { hosts: ["example.com"], addresses: [] } } }),
      JSON.stringify({ call: 15, module: "notes", action: "RemoveKeptEntries", value: { profileKey: "workspace-1", entries: { hosts: [], addresses: ["https://example.com/"] } } })
    ].join("\n"), sink.sent.map(([event]) => JSON.stringify(event.payload)).join("\n"));
  }

  @TestMethod
  @TestData("blank")
  @TestData("origins")
  @TestData("network sites")
  public async clearsPermissionsBeforeRejectingABlankEntryOrANullListFromJavaScript(invalid: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const sink = new EventSinkFixture();
    const center = new WebViewCenter(new TextOutputFixture(), new EventRegistry(sink).declare(ShellEvents.webViewCommand));
    center.check(7);
    const context = ModuleContextFixture.create(
      settings, new MethodRegistry(), new EventRegistry(new EventSinkFixture()), new ServiceRegistry(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, center);

    const lists = invalid === "origins" ? "null, true" : "[], true, null";
    const source = `export class RuntimePart { async activateAsync(context) { await context.webViews.setAllowedOriginsAsync('1', ${lists}); } async deactivateAsync() {} }`;
    const changing = invalid !== "blank"
      ? (await new PackageRuntimePartLoader().loadAsync("data:text/javascript," + encodeURIComponent(source))).activateAsync(context)
      : context.webViews.setAllowedOriginsAsync("1", [" "]);
    center.answer(7, new WebViewAnswered(1, []));
    center.answer(7, new WebViewAnswered(2, null));
    const error = await Assert.throwsAsync(() => changing, WebViewFailureException);

    Assert.areEqual(WebViewFailureKind.NotAllowed, error.failure.kind);
    Assert.areEqual(JSON.stringify({ call: 2, module: "notes", action: "SetAllowedOrigins", view: "1", value: [] }), JSON.stringify(sink.sent.at(-1)?.[0].payload));
  }

  @TestMethod
  public async setsPrivacyAndClearsASiteOnlyForAModuleThatDeclaresItAndGivesTheSettingsToEachMainProcess(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const sink = new EventSinkFixture();
    const diagnostics = new TextOutputFixture();
    const center = new WebViewCenter(diagnostics, new EventRegistry(sink).declare(ShellEvents.webViewCommand));
    const create = (webViews: WebViewDeclaration): ModuleContext => ModuleContextFixture.create(
      settings, new MethodRegistry(), new EventRegistry(new EventSinkFixture()), new ServiceRegistry(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, center,
      new ModuleDeclaration("notes", "0.0.1", "Notes", "Keeps notes.", new Map(), "@noldova/desktop.notes.runtime", new Map(), [], null, [], webViews));
    const privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);

    const undeclared = create(new WebViewDeclaration());
    const refused = [
      await Assert.throwsAsync(() => undeclared.webViews.setPrivacyAsync("workspace-1", privacy), WebViewFailureException),
      await Assert.throwsAsync(() => undeclared.webViews.clearSiteDataAsync("workspace-1", "https://example.com"), WebViewFailureException)
    ];
    undeclared[Symbol.dispose]();
    const declared = create(WebViewDeclaration.fromJson({ privacy: { settings: true } }));
    await declared.webViews.setPrivacyAsync("workspace-1", privacy);
    const invalid = await Assert.throwsAsync(() => declared.webViews.setPrivacyAsync("Not a key", privacy), ArgumentException);
    const scripted = await Assert.throwsAsync(() => declared.webViews.setPrivacyAsync("workspace-1", new WebViewPrivacy(undefined, undefined, undefined, undefined, undefined, "void 0;")), WebViewFailureException);
    const before = sink.sent.length;
    center.check(7);
    center.answer(7, new WebViewAnswered(2, null, new WebViewFailure(WebViewFailureKind.NotAllowed)));
    const setting = declared.webViews.setPrivacyAsync("workspace-2", new WebViewPrivacy());
    const clearing = declared.webViews.clearSiteDataAsync("workspace-1", "https://example.com");
    center.answer(7, new WebViewAnswered(4));
    center.answer(7, new WebViewAnswered(5));
    await setting;
    await clearing;
    await yieldTurn();
    declared[Symbol.dispose]();

    Assert.areEqual("NotAllowed,NotAllowed,NotAllowed", [...refused, scripted].map(t => t.failure.kind).join(","));
    Assert.areEqual("value", invalid.parameterName);
    Assert.areEqual(0, before);
    Assert.areEqual("2 SetPrivacy workspace-1,3 List undefined,4 SetPrivacy workspace-2,5 ClearSiteData workspace-1", sink.sent.map(([event]) => {
      const command = JsonReader.fromValue(event.payload).toJson();
      return `${command["call"]} ${command["action"]} ${Object.isPlainObject(command["value"]) ? Reflect.get(command["value"], "profileKey") : undefined}`;
    }).join(","));
    Assert.isTrue(diagnostics.text.includes("The main process did not take the privacy settings of the module notes's web view profile workspace-1: "), diagnostics.text);
  }

  @TestMethod
  public async asksWhichSitesStoreSomethingOnlyForAModuleThatDeclaresItAndAnswersInItsOrder(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const sink = new EventSinkFixture();
    const center = new WebViewCenter(new TextOutputFixture(), new EventRegistry(sink).declare(ShellEvents.webViewCommand));
    const create = (webViews: WebViewDeclaration): ModuleContext => ModuleContextFixture.create(
      settings, new MethodRegistry(), new EventRegistry(new EventSinkFixture()), new ServiceRegistry(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, center,
      new ModuleDeclaration("notes", "0.0.1", "Notes", "Keeps notes.", new Map(), "@noldova/desktop.notes.runtime", new Map(), [], null, [], webViews));
    const origins = ["https://example.com", "https://example.org", "https://example.net"];
    const undeclared = create(WebViewDeclaration.fromJson({ privacy: { settings: true } }));
    const refused = await Assert.throwsAsync(() => undeclared.webViews.findStoredSitesAsync("workspace-1", origins), WebViewFailureException);
    undeclared[Symbol.dispose]();
    const declared = create(WebViewDeclaration.fromJson({ privacy: { siteUse: true } }));
    center.check(7);
    const before = sink.sent.length;
    const none = await Assert.throwsAsync(() => declared.webViews.findStoredSitesAsync("workspace-1", []), ArgumentException);

    const asked = declared.webViews.findStoredSitesAsync("workspace-1", origins);
    const command = JsonReader.fromValue(sink.sent[before]?.[0].payload).toJson();
    center.answer(7, new WebViewAnswered(Number(command["call"]), ["https://example.net", "https://other.example", "https://example.com"]));
    const stored = await asked;
    const empty = declared.webViews.findStoredSitesAsync("workspace-1", origins);
    center.answer(7, new WebViewAnswered(Number(JsonReader.fromValue(sink.sent[before + 1]?.[0].payload).toJson()["call"])));
    const unanswered = await empty;
    declared[Symbol.dispose]();

    Assert.areEqual("NotAllowed", refused.failure.kind);
    Assert.areEqual("value", none.parameterName);
    Assert.areEqual(JSON.stringify(["FindStoredSites", { profileKey: "workspace-1", origins }]), JSON.stringify([command["action"], command["value"]]));
    Assert.areEqual("https://example.com,https://example.net", stored.join(","));
    Assert.areEqual(0, unanswered.length);
  }

  @TestMethod
  public async registersAFilterOnlyForAModuleThatDeclaresOneAndUntilItDeactivates(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const center = new WebViewCenter(new TextOutputFixture(), new EventRegistry(new EventSinkFixture()).declare(ShellEvents.webViewCommand));
    center.check(7);
    const create = (webViews: WebViewDeclaration): ModuleContext => ModuleContextFixture.create(
      settings, new MethodRegistry(), new EventRegistry(new EventSinkFixture()), new ServiceRegistry(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, center,
      new ModuleDeclaration("notes", "0.0.1", "Notes", "Keeps notes.", new Map(), "@noldova/desktop.notes.runtime", new Map(), [], null, [], webViews));
    const filter = { judge: () => WebViewVerdict.Block };
    const opened = new WebViewEvents([new WebViewEvent("notes", "1", WebViewEventKind.Opened, { pane: { name: "notes.note" }, profileKey: "workspace-1" })]);
    const request = new WebViewRequest("1", "https://ads.example/ad.js", WebViewResourceType.Script, "https://example.com");

    const undeclared = create(new WebViewDeclaration());
    const refused = Assert.throws(() => undeclared.webViews.filter(filter), WebViewFailureException);
    undeclared[Symbol.dispose]();
    const declared = create(WebViewDeclaration.fromJson({ filter: { requests: true } }));
    declared.webViews.filter(filter);
    center.receive(7, opened);
    const active = await center.judgeAsync(7, request);
    declared[Symbol.dispose]();
    const next = create(WebViewDeclaration.fromJson({ filter: { requests: true } }));
    center.receive(7, opened);
    declared.webViews.filter(filter)();
    const after = await center.judgeAsync(7, request);
    next[Symbol.dispose]();

    Assert.areEqual(WebViewFailureKind.NotAllowed, refused.failure.kind);
    Assert.areEqual("Block,Allow", [active, after].join(","));
  }

  @TestMethod
  public async passesTheRelaysEventsOnlyToItsViewsListenersAndTheOthersToTheModulesUntilItDeactivates(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const center = new WebViewCenter(new TextOutputFixture(), new EventRegistry(new EventSinkFixture()).declare(ShellEvents.webViewCommand));
    center.check(7);
    const context = ModuleContextFixture.create(
      settings, new MethodRegistry(), new EventRegistry(new EventSinkFixture()), new ServiceRegistry(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, center);
    const viewEvents: string[] = [];
    const protocolEvents: WebViewProtocolEvent[] = [];
    context.webViews.onViewEvent(t => viewEvents.push(`${t.view} ${t.kind}`));
    const stop = context.webViews.relay.onProtocolEvent("1", t => protocolEvents.push(t));
    const state = { address: "https://example.com/", title: "Example", isLoading: false, canGoBack: false, canGoForward: false };
    const loaded = { method: "Page.loadEventFired", params: { timestamp: 1 }, isCut: true };

    center.receive(7, new WebViewEvents([
      new WebViewEvent("notes", "1", WebViewEventKind.Protocol, loaded),
      new WebViewEvent("notes", "2", WebViewEventKind.Protocol, { ...loaded, isCut: false }),
      new WebViewEvent("notes", "1", WebViewEventKind.State, state)
    ]));
    stop();
    center.receive(7, new WebViewEvents([new WebViewEvent("notes", "1", WebViewEventKind.Protocol, loaded)]));
    context[Symbol.dispose]();
    center.receive(7, new WebViewEvents([new WebViewEvent("notes", "1", WebViewEventKind.Crashed)]));

    Assert.areEqual("1 State", viewEvents.join(","));
    Assert.areEqual("1 Page.loadEventFired {\"timestamp\":1} true", protocolEvents.map(t => `${t.view} ${t.method} ${JSON.stringify(t.params)} ${t.isCut}`).join(","));
  }
}
