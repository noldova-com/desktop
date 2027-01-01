/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Type } from "@angular/core";

import "@noldova/context.core";
import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import type { JsonValue } from "@noldova/context.json";
import {
  CommandRun, KeptText, NotificationAction, NotificationPost, NotificationSeverity, QualifiedName, SettingChange, SettingKey, SettingOption, SettingScope,
  WebViewDownloads, WebViewPane
} from "@noldova/desktop.protocol";
import { LinkGesture } from "@noldova/ui.components.angular";

import { AccentEdgeReach } from "../../../src/app/enums/accent-edge-reach";
import { AccentEdgeSide } from "../../../src/app/enums/accent-edge-side";
import { DockSide } from "../../../src/app/enums/dock-side";
import { LinkPlace } from "../../../src/app/enums/link-place";
import { FileSaveOutcome } from "../../../src/app/enums/file-save-outcome";
import { WebViewClosedException } from "../../../src/app/exceptions/web-view-closed.exception";
import { WindowPartAccessException } from "../../../src/app/exceptions/window-part-access.exception";
import { CommandContribution } from "../../../src/app/models/command-contribution";
import { Confirmation } from "../../../src/app/models/confirmation";
import { StatusBarSide } from "../../../src/app/enums/status-bar-side";
import type { IFilePathChoiceOptions } from "../../../src/app/interfaces/i-file-path-choice-options";
import type { IKeptTabGroup } from "../../../src/app/interfaces/i-kept-tab-group";
import type { IWindowPart } from "../../../src/app/interfaces/i-window-part";
import { DocumentContribution } from "../../../src/app/models/document-contribution";
import { IssuedFileGrant } from "../../../src/app/models/issued-file-grant";
import { IssuedFileGrants } from "../../../src/app/models/issued-file-grants";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { MenuNoteContribution } from "../../../src/app/models/menu-note-contribution";
import { MenuRowContribution } from "../../../src/app/models/menu-row-contribution";
import { PlaceholderContribution } from "../../../src/app/models/placeholder-contribution";
import { ProductName } from "../../../src/app/models/product-name";
import { SearchAnswer } from "../../../src/app/models/search-answer";
import { SearchSourceContribution } from "../../../src/app/models/search-source-contribution";
import { SettingNoteAction } from "../../../src/app/models/setting-note-action";
import { SettingsPageContribution } from "../../../src/app/models/settings-page-contribution";
import { SettingsRow } from "../../../src/app/models/settings/settings-row";
import { StatusBarItemContribution } from "../../../src/app/models/status-bar-item-contribution";
import { StatusBarItemState } from "../../../src/app/models/status-bar-item-state";
import { TopBarActionContribution } from "../../../src/app/models/top-bar-action-contribution";
import { TopBarActionState } from "../../../src/app/models/top-bar-action-state";
import { ViewBadge } from "../../../src/app/models/view-badge";
import { ViewContribution } from "../../../src/app/models/view-contribution";
import { WindowPartContext } from "../../../src/app/models/window-part-context";
import { WindowPartSource } from "../../../src/app/models/window-part-source";
import { DomFixture } from "../../fixtures/dom.fixture";
import { FakeWindowDialog } from "../../fixtures/fake-window-dialog.fixture";
import { HeldStopsFixture } from "../../fixtures/held-stops.fixture";
import { RefusedCallFixture } from "../../fixtures/refused-call.fixture";
import { WindowPartContextHostFixture } from "../../fixtures/window-part-context-host.fixture";

@Component({ template: "" })
class ListComponent {
}

describe("WindowPartContext", () => {
  const notification = (kind: string, title: string, action: string | null): NotificationPost => new NotificationPost(
    QualifiedName.parse(kind), null, title, null, NotificationSeverity.Info, null,
    Object.isNull(action) ? [] : [new NotificationAction("Show", new CommandRun(QualifiedName.parse(action), null))], null);
  const load = (): Promise<Type<unknown>> => Promise.resolve(ListComponent);
  const searchSource = (name: string): SearchSourceContribution =>
    new SearchSourceContribution(name, "Notes", "notes", "Notes", null, "description", () => Promise.resolve([]), () => Promise.resolve(new SearchAnswer([])));
  const view = (name: string): ViewContribution => new ViewContribution(name, "Notes", "sticky_note_2", DockSide.Left, true, load);
  const instanceView = (tabRowPlace?: string): ViewContribution => new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, false, load, undefined,
    Object.isUndefined(tabRowPlace) ? { hasInstances: true } : { hasInstances: true, tabRowPlace });
  let host: WindowPartContextHostFixture;
  let context: WindowPartContext;

  beforeEach(() => {
    host = new WindowPartContextHostFixture();
    const source = new WindowPartSource("notes", ["tasks"], ["notes.list"], ["notes.note"], ["notes.newNote", "notes.taken"], ["notes.count", "notes.sync"], ["notes.compose", "notes.share"], ["notes.saved"],
      () => Promise.reject<IWindowPart>(new Error("unused")));
    context = new WindowPartContext(source, host);
  });

  it("posts and dismisses its declared notifications, and dismisses the rest when withdrawn", async () => {
    const first = await context.postNotificationAsync(notification("notes.saved", "Saved", "tasks.show"));
    const second = await context.postNotificationAsync(notification("notes.saved", "Saved again", "notes.newNote"));
    first.dismiss();
    first.dismiss();
    context.withdraw();
    second.dismiss();

    expect([first.id, second.id]).toEqual(["1", "2"]);
    expect(host.calls).toEqual(["post Saved", "post Saved again", "dismiss 1 1", "dismiss 2 2", "refresh"]);
  });

  it("dismisses the post each handle came from, also once a later one of the same kind and key has its id", async () => {
    const draft = (title: string): NotificationPost => new NotificationPost(QualifiedName.parse("notes.saved"), "draft", title, null, NotificationSeverity.Info, null, [], null);
    const first = await context.postNotificationAsync(draft("Saved"));
    const second = await context.postNotificationAsync(draft("Saved again"));
    first.dismiss();
    context.withdraw();

    expect([first.id, second.id]).toEqual(["draft", "draft"]);
    expect(host.calls).toEqual(["post Saved", "post Saved again", "dismiss draft 1", "dismiss draft 2", "refresh"]);
  });

  it("keeps its save steps in order until it removes one or is withdrawn, and removing a step twice changes nothing", () => {
    const first = (): Promise<void> => Promise.resolve();
    const second = (): Promise<void> => Promise.resolve();
    const third = (): Promise<void> => Promise.resolve();

    const removeFirst = context.registerSave(first);
    context.registerSave(second);
    context.registerSave(third);
    const registered = [...context.saves];
    removeFirst();
    removeFirst();
    const remaining = [...context.saves];
    context.withdraw();

    expect(registered).toEqual([first, second, third]);
    expect(remaining).toEqual([second, third]);
    expect(context.saves).toEqual([]);
  });

  it("registers a selection source with the window until it removes it or is withdrawn", () => {
    const terminal = document.createElement("div");
    const log = document.createElement("div");
    const source = { hasSelection: () => true, readSelection: () => "total 8" };

    const removeTerminal = context.registerSelectionSource(terminal, source);
    context.registerSelectionSource(log, source);
    const registered = [...host.selectionSources.keys()];
    removeTerminal();
    const remaining = [...host.selectionSources.keys()];
    context.withdraw();

    expect(registered).toEqual([terminal, log]);
    expect(remaining).toEqual([log]);
    expect(host.selectionSources.size).toBe(0);
  });

  it("provides the part's undo to the window until it withdraws it or is withdrawn", () => {
    const provider = { canUndo: () => true, undoAsync: () => Promise.resolve() };

    const withdrawUndo = context.provideUndo(provider);
    const provided = [...host.undoProviders];
    withdrawUndo();
    const withdrawnByPart = host.calls.filter(t => t === "withdrawUndo").length;
    context.provideUndo(provider);
    context.withdraw();

    expect([provided, withdrawnByPart]).toEqual([[provider], 1]);
    expect(host.calls.filter(t => t === "withdrawUndo")).toHaveLength(2);
  });

  it("registers the part's path opener with its module until it withdraws it or is withdrawn", () => {
    const open = (): void => undefined;

    const withdrawOpener = context.registerPathOpener(open);
    const registered = [...host.pathOpeners];
    withdrawOpener();
    const withdrawnByPart = host.calls.filter(t => t === "withdrawPathOpener notes").length;
    context.registerPathOpener(open);
    context.withdraw();

    expect([registered, withdrawnByPart]).toEqual([[open], 1]);
    expect(host.calls.filter(t => t === "withdrawPathOpener notes")).toHaveLength(2);
  });

  it("refuses a notification of another module, an undeclared kind or another module's command", async () => {
    await context.postNotificationAsync(notification("notes.saved", "Saved", null));

    await expect(context.postNotificationAsync(notification("tasks.due", "Due", null))).rejects.toThrowError(WindowPartAccessException);
    await expect(context.postNotificationAsync(notification("notes.deleted", "Deleted", null)))
      .rejects.toThrowError("The module notes does not declare the notification kind notes.deleted.");
    await expect(context.postNotificationAsync(notification("notes.saved", "Saved", "calendar.show"))).rejects.toThrowError(WindowPartAccessException);
    await expect(context.postNotificationAsync(new NotificationPost(QualifiedName.parse("notes.saved"), null, "Opened", null, NotificationSeverity.Info,
      new CommandRun(QualifiedName.parse("calendar.show"), null), [], null))).rejects.toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["post Saved"]);
  });

  it("posts a notification that opens one of its own commands", async () => {
    await context.postNotificationAsync(new NotificationPost(QualifiedName.parse("notes.saved"), null, "Opened", null, NotificationSeverity.Info,
      new CommandRun(QualifiedName.parse("notes.newNote"), null), [], null));

    expect(host.calls).toEqual(["post Opened"]);
  });

  it("reads its own, its dependencies' and the shell's settings, changes only its own, and hears their changes until withdrawn", async () => {
    const folder = new SettingScope(QualifiedName.parse("notes.folder"), "f1");
    const heard: string[] = [];
    context.onSettingChanged("tasks.size", (value, scope, isSet) => heard.push(`${String(value)} ${scope?.id ?? "app"} ${String(isSet)}`));

    const read = ["notes.sortBy", "tasks.size", "desktop.mode", "notes.missing"].map(t => context.readSetting(t));
    const entries = await Promise.all([context.readSettingAsync("notes.sortBy", folder), context.readSettingAsync("tasks.size", folder), context.readSettingAsync("desktop.mode")]);
    await context.writeSettingAsync("notes.sortBy", "date");
    await context.writeSettingAsync("notes.sortBy", "title", folder);
    await context.resetSettingAsync("notes.sortBy");
    await context.resetSettingAsync("notes.sortBy", folder);
    host.changeSetting(new SettingChange(new SettingKey(QualifiedName.parse("desktop.mode")), "Dark", true));
    host.changeSetting(new SettingChange(new SettingKey(QualifiedName.parse("tasks.size"), folder), 2, true));
    host.changeSetting(new SettingChange(new SettingKey(QualifiedName.parse("tasks.size"), folder), 1, false));
    context.withdraw();
    host.changeSetting(new SettingChange(new SettingKey(QualifiedName.parse("tasks.size")), 3, true));

    expect(read).toEqual(["notes.sortBy value", "tasks.size value", "desktop.mode value", undefined]);
    expect(entries.map(t => `${t.name.text}=${String(t.value)} ${String(t.isSet)}`)).toEqual(["notes.sortBy=notes.sortBy at f1 true", "tasks.size=tasks.size at f1 true", "desktop.mode=desktop.mode at app false"]);
    expect(host.calls).toEqual(["read notes.sortBy f1", "read tasks.size f1", "read desktop.mode app", "write notes.sortBy \"date\" app", "write notes.sortBy \"title\" f1", "reset notes.sortBy app", "reset notes.sortBy f1", "refresh"]);
    expect(heard).toEqual(["2 f1 true", "1 f1 false"]);
    expect(() => context.readSetting("clock.speed")).toThrowError(WindowPartAccessException);
    await expect(context.readSettingAsync("clock.speed", folder)).rejects.toThrowError(WindowPartAccessException);
    expect(() => context.onSettingChanged("clock.speed", () => undefined)).toThrowError(WindowPartAccessException);
    await expect(context.writeSettingAsync("tasks.size", 1)).rejects.toThrowError(WindowPartAccessException);
    await expect(context.resetSettingAsync("desktop.mode")).rejects.toThrowError(WindowPartAccessException);
  });

  it("reads which dock the window has maximized, null while none is, and follows each change", () => {
    const before = context.maximizedDock();
    host.maximizedDock.set(DockSide.Bottom);
    const bottom = context.maximizedDock();
    host.maximizedDock.set(null);

    expect([before, bottom, context.maximizedDock()]).toEqual([null, DockSide.Bottom, null]);
  });

  it("names its window by the key the window keeps across restarts", () => {
    host.windowKey = "window-5d1f0c2e";

    expect(new WindowPartContext(new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused"))), host).windowKey)
      .toBe("window-5d1f0c2e");
  });

  it("says whether its window's app runs as administrator, as its host does", () => {
    const source = new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")));
    const person = new WindowPartContext(source, host).isElevated;
    host.isElevated = true;

    expect([person, new WindowPartContext(source, host).isElevated]).toEqual([false, true]);
  });

  it("says whether the app is a web browser itself, as its host does", () => {
    const source = new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")));
    const other = new WindowPartContext(source, host).isBrowserApp;
    host.isBrowserApp = true;

    expect([other, new WindowPartContext(source, host).isBrowserApp]).toEqual([false, true]);
  });

  it("names the app by the name it started the window with", () => {
    const started = ProductName.current;
    ProductName.use("Example Product");
    try {
      expect(new WindowPartContext(new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused"))), host).productName).toBe("Example Product");
    }
    finally {
      ProductName.use(started);
    }
  });

  it("reaches its optional dependencies' names and hears them turn on or off, each listener apart, until stopped or withdrawn", () => {
    const part = new WindowPartContext(new WindowPartSource("notes", ["tasks"], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")), [], ["clock"]), host);
    const heard: string[] = [];
    const failures: unknown[] = [];
    const stop = part.onDependencyChanged((moduleId, isActive) => heard.push(`first ${moduleId} ${String(isActive)}`));
    part.onDependencyChanged(() => {
      throw new Error("The face is gone.");
    });
    part.onDependencyChanged((moduleId, isActive) => heard.push(`last ${moduleId} ${String(isActive)}`));

    part.announceDependency("clock", false, t => failures.push(t));
    stop();
    part.announceDependency("clock", true, t => failures.push(t));
    part.withdraw();
    part.announceDependency("clock", false, t => failures.push(t));

    expect(["notes.list", "tasks.changed", "clock.tick", "calendar.show"].map(t => part.isAllowed(t))).toEqual([true, true, true, false]);
    expect(heard).toEqual(["first clock false", "last clock false", "last clock true"]);
    expect(failures.map(String)).toEqual(["Error: The face is gone.", "Error: The face is gone."]);
  });

  it("answers whether an optional dependency is active as its listeners were last told, in their own call too, and false before any change and once withdrawn", () => {
    const part = new WindowPartContext(new WindowPartSource("notes", ["tasks"], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")), [], ["clock"]), host);
    const heard: string[] = [];
    const before = part.isDependencyActive("clock");
    part.onDependencyChanged((moduleId, isActive) => heard.push(`${moduleId} ${String(isActive)} ${String(part.isDependencyActive(moduleId))}`));

    part.announceDependency("clock", true, () => undefined);
    const on = ["clock", "tasks"].map(t => part.isDependencyActive(t));
    part.announceDependency("clock", false, () => undefined);

    const off = part.isDependencyActive("clock");
    part.announceDependency("clock", true, () => undefined);
    part.withdraw();
    const withdrawn = part.isDependencyActive("clock");
    part.announceDependency("clock", true, () => undefined);

    expect([before, on, off, withdrawn, part.isDependencyActive("clock")]).toEqual([false, [true, false], false, false, false]);
    expect(heard).toEqual(["clock true true", "clock false false", "clock true true"]);
  });

  it("tells no listener that an earlier one stopped during the same change", () => {
    const heard: string[] = [];
    const stops: (() => void)[] = [];
    context.onDependencyChanged(moduleId => {
      heard.push(`first ${moduleId}`);
      stops.forEach(t => t());
    });
    stops.push(context.onDependencyChanged(moduleId => heard.push(`last ${moduleId}`)));

    context.announceDependency("clock", true, () => undefined);
    context.announceDependency("clock", false, () => undefined);

    expect(heard).toEqual(["first clock", "first clock"]);
  });

  it("registers its module's own views and documents and has the host refresh after each", () => {
    context.registerView(view("notes.list"));
    context.registerDocument(new DocumentContribution("notes.note", load));

    expect(context.moduleId).toBe("notes");
    expect(context.views.map(t => t.name)).toEqual(["notes.list"]);
    expect(context.documents.map(t => t.name)).toEqual(["notes.note"]);
    expect(host.calls).toEqual(["refresh", "refresh"]);
    expect(() => context.registerView(view("notes.list"))).toThrowError("The view notes.list is already registered.");
    expect(() => context.registerDocument(new DocumentContribution("notes.note", load))).toThrowError("The document notes.note is already registered.");
  });

  it("registers its declared placeholder, and refuses another module's, an undeclared one, one while another is registered and its own twice", () => {
    const placeholder = (name: string): PlaceholderContribution => new PlaceholderContribution(name, load);
    const starting = new WindowPartContext(new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")), ["notes.start"]), host);

    expect(() => starting.registerPlaceholder(placeholder("clock.start"))).toThrowError(WindowPartAccessException);
    expect(() => starting.registerPlaceholder(placeholder("notes.welcome"))).toThrowError("The module notes does not declare the placeholder notes.welcome.");
    expect(() => context.registerPlaceholder(placeholder("notes.start"))).toThrowError("The module notes does not declare the placeholder notes.start.");
    host.placeholderName = "clock.start";
    expect(() => starting.registerPlaceholder(placeholder("notes.start")))
      .toThrowError("The placeholder notes.start is refused, since the window shows one and clock.start is already registered.");
    expect([starting.placeholders, host.calls]).toEqual([[], []]);
    host.placeholderName = null;
    starting.registerPlaceholder(placeholder("notes.start"));

    expect(starting.placeholders.map(t => t.name)).toEqual(["notes.start"]);
    expect(host.calls).toEqual(["refresh"]);
    expect(() => starting.registerPlaceholder(placeholder("notes.start"))).toThrowError("The placeholder notes.start is already registered.");
  });

  it("registers its declared settings pages, and refuses another module's, an undeclared one and its own twice, and drops them when withdrawn", () => {
    const page = (name: string): SettingsPageContribution => new SettingsPageContribution(name, load);
    const part = new WindowPartContext(new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")), [], [],
      [{ name: "notes.sync", title: "Sync" }, { name: "notes.sharing", title: "Sharing" }]), host);

    expect(() => part.registerSettingsPage(page("clock.alarms"))).toThrowError(WindowPartAccessException);
    expect(() => part.registerSettingsPage(page("notes.account"))).toThrowError("The module notes does not declare the settings page notes.account.");
    part.registerSettingsPage(page("notes.sync"));
    part.registerSettingsPage(page("notes.sharing"));
    expect(() => part.registerSettingsPage(page("notes.sync"))).toThrowError("The settings page notes.sync is already registered.");
    const registered = [part.settingsPages.map(t => t.name), [...host.calls]];
    part.withdraw();

    expect([registered, part.settingsPages, host.calls.at(-1)]).toEqual([[["notes.sync", "notes.sharing"], ["refresh", "refresh"]], [], "refresh"]);
  });

  it("keeps the rows it gives a declared page of its own, replacing them on each call, refuses another module's page or row, an undeclared page and an id given twice, and keeps none once withdrawn", () => {
    const part = new WindowPartContext(new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")), [], [],
      [{ name: "notes.sync", title: "Sync" }, { name: "notes.sharing", title: "Sharing" }]), host);
    const server = new SettingsRow("notes.sync.server", "Sync server", "Where your notes sync to.");
    const interval = new SettingsRow("notes.sync.interval", "Sync every");
    part.setSettingsRows("notes.sync", [server, interval]);
    const first = part.settingsRowsOf("notes.sync");
    part.setSettingsRows("notes.sync", [interval]);
    const replaced = [part.settingsRowsOf("notes.sync"), part.settingsRowsOf("notes.sharing")];
    part.setSettingsRows("notes.sync", []);
    const cleared = part.settingsRowsOf("notes.sync");

    expect([first, replaced, cleared]).toEqual([[server, interval], [[interval], []], []]);
    expect(() => part.setSettingsRows("clock.alarms", [])).toThrowError(WindowPartAccessException);
    expect(() => part.setSettingsRows("notes.account", [])).toThrowError("The module notes does not declare the settings page notes.account.");
    expect(() => part.setSettingsRows("notes.sync", [new SettingsRow("clock.alarms.sound", "Sound")])).toThrowError(WindowPartAccessException);
    expect(() => part.setSettingsRows("notes.sync", [server, server])).toThrowError("A page's settings rows each have their own id.");
    part.withdraw();
    part.setSettingsRows("notes.sync", [server]);
    expect(part.settingsRowsOf("notes.sync")).toEqual([]);
  });

  it("drops its placeholder and refreshes the host when withdrawn", () => {
    const starting = new WindowPartContext(new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused")), ["notes.start"]), host);
    starting.registerPlaceholder(new PlaceholderContribution("notes.start", load));

    starting.withdraw();

    expect([starting.placeholders, host.calls.at(-1)]).toEqual([[], "refresh"]);
  });

  it("registers its own search sources in order, refuses another module's and a second of one name, and drops them when withdrawn", () => {
    const notes = searchSource("notes.notes");
    const tags = searchSource("notes.tags");

    context.registerSearchSource(notes);
    context.registerSearchSource(tags);

    expect(context.searchSources).toEqual([notes, tags]);
    expect(() => context.registerSearchSource(searchSource("notes.notes"))).toThrowError("The search source notes.notes is already registered.");
    expect(() => context.registerSearchSource(searchSource("clock.alarms"))).toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["refresh", "refresh"]);
    context.withdraw();
    expect([context.searchSources, host.calls.at(-1)]).toEqual([[], "refresh"]);
  });

  it("registers its declared commands, refuses others and runs its own and its dependencies' commands, desktop.search, desktop.openSettings and desktop.maximizeDock", async () => {
    const newNote = new CommandContribution("notes.newNote", "New note", null, "Mod+Alt+N", () => Promise.resolve(null));

    context.registerCommand(newNote);

    expect(context.commands).toEqual([newNote]);
    expect(() => context.registerCommand(new CommandContribution("notes.delete", "Delete", null, null, () => Promise.resolve(null))))
      .toThrowError("The module notes does not declare the command notes.delete.");
    expect(() => context.registerCommand(new CommandContribution("notes.taken", "Taken", null, null, () => Promise.resolve(null))))
      .toThrowError("The command notes.taken is already registered.");
    expect(() => context.registerCommand(new CommandContribution("clock.tick", "Tick", null, null, () => Promise.resolve(null))))
      .toThrowError(WindowPartAccessException);
    expect(await context.runCommandAsync("tasks.add", { title: "Write" })).toEqual({ name: "tasks.add", commandArguments: { title: "Write" } });
    expect(await context.runCommandAsync("notes.newNote")).toEqual({ name: "notes.newNote", commandArguments: null });
    expect(await context.runCommandAsync("desktop.search", { source: "notes.notes" })).toEqual({ name: "desktop.search", commandArguments: { source: "notes.notes" } });
    expect(await context.runCommandAsync("desktop.openSettings", { page: "notes.hosts" })).toEqual({ name: "desktop.openSettings", commandArguments: { page: "notes.hosts" } });
    expect(await context.runCommandAsync("desktop.maximizeDock", { dock: "Bottom" })).toEqual({ name: "desktop.maximizeDock", commandArguments: { dock: "Bottom" } });
    expect(() => context.runCommandAsync("clock.tick")).toThrowError(WindowPartAccessException);
    expect(() => context.runCommandAsync("desktop.showCommands")).toThrowError(WindowPartAccessException);
    expect(() => context.runCommandAsync("desktop.showShortcuts")).toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["refresh", "run tasks.add", "run notes.newNote", "run desktop.search", "run desktop.openSettings", "run desktop.maximizeDock"]);
  });

  it("runs desktop.maximizeDock with no arguments, a dock, or a tab of its own module or a dependency's, and refuses another module's tab or a key that names no tab", async () => {
    const allowed = [null, { dock: "Left" }, { tab: "view/notes.list" }, { tab: "document/tasks.task/1" }];
    for (const commandArguments of allowed)
      await context.runCommandAsync("desktop.maximizeDock", commandArguments);

    expect(() => context.runCommandAsync("desktop.maximizeDock", { tab: "view/clock.face" })).toThrowError(WindowPartAccessException);
    expect(() => context.runCommandAsync("desktop.maximizeDock", { tab: "document/clock.alarm/2" })).toThrowError(WindowPartAccessException);
    expect(() => context.runCommandAsync("desktop.maximizeDock", { tab: "notes.list" })).toThrowError(WindowPartAccessException);
    expect(host.calls.filter(t => t.startsWith("run "))).toEqual(allowed.map(() => "run desktop.maximizeDock"));
  });

  for (const command of ["desktop.splitTabRight", "desktop.splitTabDown"])
    it(`runs ${command} for a named tab of its own module or a dependency's, and refuses another module's tab, a key that names no tab and a call that names none`, async () => {
      const allowed = [{ tab: "view/notes.list" }, { tab: "document/notes.note/1" }, { tab: "document/tasks.task/1" }];
      for (const commandArguments of allowed)
        expect(await context.runCommandAsync(command, commandArguments)).toEqual({ name: command, commandArguments });

      for (const commandArguments of [{ tab: "view/clock.face" }, { tab: "document/clock.alarm/2" }, { tab: "notes.list" }, {}, null])
        expect(() => context.runCommandAsync(command, commandArguments)).toThrowError(WindowPartAccessException);
      expect(host.calls.filter(t => t.startsWith("run "))).toEqual(allowed.map(() => `run ${command}`));
    });

  it("asks the window to paste for its own module, whatever arguments it gives", async () => {
    expect(await context.runCommandAsync("desktop.paste", { module: "clock" })).toBeNull();

    expect(host.calls.filter(t => t.startsWith("run ") || t.startsWith("paste "))).toEqual(["paste notes"]);
  });

  it("refuses the shell's other splits", () => {
    for (const command of ["desktop.splitTabLeft", "desktop.splitTabUp"])
      expect(() => context.runCommandAsync(command, { tab: "view/notes.list" })).toThrowError(WindowPartAccessException);
  });

  it("runs desktop.restoreDatabase for its own module's database only", async () => {
    const own = { module: "notes", backupMadeAt: "2026-10-01T08:00:00.000Z" };

    expect(await context.runCommandAsync("desktop.restoreDatabase", own)).toEqual({ name: "desktop.restoreDatabase", commandArguments: own });
    expect(() => context.runCommandAsync("desktop.restoreDatabase", { ...own, module: "tasks" })).toThrowError(WindowPartAccessException);
    expect(() => context.runCommandAsync("desktop.restoreDatabase", { backupMadeAt: own.backupMadeAt })).toThrowError(WindowPartAccessException);
    expect(() => context.runCommandAsync("desktop.restoreDatabase")).toThrowError(WindowPartAccessException);
    expect(host.calls.filter(t => t.startsWith("run "))).toEqual(["run desktop.restoreDatabase"]);
  });

  it("registers its declared status bar items in declared order and lets them change within its own and its dependencies' commands", () => {
    const sync = context.registerStatusBarItem(new StatusBarItemContribution("notes.sync", StatusBarSide.Right, new StatusBarItemState("Synced", { command: "tasks.sync" })));
    const count = context.registerStatusBarItem(new StatusBarItemContribution("notes.count", StatusBarSide.Left, new StatusBarItemState("2 notes")));

    count.update(new StatusBarItemState("3 notes", { command: "notes.newNote" }));

    expect(context.statusBarItems).toEqual([count, sync]);
    expect([count.name, count.side, count.state().text, sync.side]).toEqual(["notes.count", StatusBarSide.Left, "3 notes", StatusBarSide.Right]);
    expect(() => count.update(new StatusBarItemState("4 notes", { command: "clock.tick" }))).toThrowError(WindowPartAccessException);
    expect(count.state().text).toBe("3 notes");
    expect(host.calls).toEqual(["refresh", "refresh"]);
  });

  it("refuses a status bar item it does not declare, owns twice or another module owns, or one whose command it may not run", () => {
    const item = (name: string, command?: string): StatusBarItemContribution =>
      new StatusBarItemContribution(name, StatusBarSide.Left, new StatusBarItemState("Notes", Object.isUndefined(command) ? {} : { command }));
    context.registerStatusBarItem(item("notes.count"));

    expect(() => context.registerStatusBarItem(item("notes.words"))).toThrowError("The module notes does not declare the status bar item notes.words.");
    expect(() => context.registerStatusBarItem(item("notes.count"))).toThrowError("The status bar item notes.count is already registered.");
    expect(() => context.registerStatusBarItem(item("clock.ticks"))).toThrowError(WindowPartAccessException);
    expect(() => context.registerStatusBarItem(item("notes.sync", "clock.tick"))).toThrowError(WindowPartAccessException);
    expect(context.statusBarItems.map(t => t.name)).toEqual(["notes.count"]);
  });

  it("registers its declared top bar actions in declared order and refuses others and other modules' commands", () => {
    const share = context.registerTopBarAction(new TopBarActionContribution("notes.share", new TopBarActionState("share", "Share", "tasks.share")));
    const compose = context.registerTopBarAction(new TopBarActionContribution("notes.compose", new TopBarActionState("note_add", "New note", "notes.newNote")));

    compose.update(new TopBarActionState("note_add", "New note", "notes.newNote", { isHidden: true }));

    expect(context.topBarActions).toEqual([compose, share]);
    expect([compose.name, compose.state().isHidden]).toEqual(["notes.compose", true]);
    expect(() => compose.update(new TopBarActionState("timer", "Tick", "clock.tick"))).toThrowError(WindowPartAccessException);
    expect(() => context.registerTopBarAction(new TopBarActionContribution("notes.print", new TopBarActionState("print", "Print", "notes.newNote"))))
      .toThrowError("The module notes does not declare the top bar action notes.print.");
    expect(() => context.registerTopBarAction(new TopBarActionContribution("notes.compose", new TopBarActionState("note_add", "New note", "notes.newNote"))))
      .toThrowError("The top bar action notes.compose is already registered.");
    expect(host.calls).toEqual(["refresh", "refresh"]);
  });

  it("refuses another module's views, documents and documents to open, and its own that it does not declare or registers twice", () => {
    expect(() => context.registerView(view("clock.face"))).toThrowError(WindowPartAccessException);
    expect(() => context.registerDocument(new DocumentContribution("notesx.note", load))).toThrowError(WindowPartAccessException);
    expect(() => context.registerView(view("notes.outline"))).toThrowError("The module notes does not declare the view notes.outline.");
    expect(() => context.registerDocument(new DocumentContribution("notes.page", load))).toThrowError("The module notes does not declare the document notes.page.");
    expect(() => context.openDocument("clock.page", "1", "Page")).toThrowError(WindowPartAccessException);
    expect(() => context.keepDocument("clock.page", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.closeDocument("clock.page", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.forgetDocument("clock.page", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.prepareDocument("clock.page", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.updateDocument("clock.page", "1", { title: "Page" })).toThrowError(WindowPartAccessException);
    expect(context.views).toEqual([]);
    expect(host.calls).toEqual([]);
  });

  it("gives the host the look a document opens or updates with, and refuses a look its tab can't show", () => {
    context.openDocument("notes.note", "1", "Note 1", { image: "data:image/png;base64,AA==", imageGlyph: "public", tooltip: "Note 1, in Garden" });
    context.updateDocument("notes.note", "1", { title: "Note one" });
    context.updateDocument("notes.note", "1", { status: { glyph: "error", description: "Gone" } });

    expect(() => context.openDocument("notes.note", "2", "Note 2", { image: "https://example.com/a.png" })).toThrowError(ArgumentException);
    expect(() => context.updateDocument("notes.note", "1", { imageGlyph: " " })).toThrowError(ArgumentException);
    expect(() => context.updateDocument("notes.note", "1", { tooltip: " " })).toThrowError(ArgumentException);
    expect(host.looks.map(t => t.call)).toEqual(["open notes notes.note 1", "update notes.note 1"]);
    expect(host.looks[0]?.change).toEqual({ image: "data:image/png;base64,AA==", imageGlyph: "public", tooltip: "Note 1, in Garden" });
    expect(host.looks[1]?.change).toEqual({ status: { glyph: "error", description: "Gone" } });
    expect(host.calls.filter(t => t.startsWith("open"))).toEqual(["open notes notes.note 1 Note 1"]);
  });

  it("takes an older module's underline, even a blank one or null, and gives the host no look change for it", () => {
    expect(() => {
      context.openDocument("notes.note", "1", "Note 1", { underline: " " });
      context.updateDocument("notes.note", "1", { underline: null });
      context.updateDocument("notes.note", "1", { underline: " " });
    }).not.toThrow();

    expect(host.looks.map(t => t.call)).toEqual(["open notes notes.note 1"]);
    expect(host.calls.filter(t => t.startsWith("open"))).toEqual(["open notes notes.note 1 Note 1"]);
  });

  it("gives the host the instance a document opens after, and none when left out", () => {
    context.openDocument("notes.note", "2", "Note 2", { after: "1" });
    context.openDocument("notes.note", "3", "Note 3", { preview: true, after: "2" });
    context.openDocument("notes.note", "4", "Note 4", {});

    expect(host.calls).toEqual(["open notes notes.note 2 Note 2 after 1", "open notes notes.note 3 Note 3 as a preview after 2", "open notes notes.note 4 Note 4"]);
  });

  it("asks the host to activate a document unless its options say not to", () => {
    context.openDocument("notes.note", "1", "Note 1", { activate: false });
    context.openDocument("notes.note", "2", "Note 2", { activate: true, preview: true });
    context.openDocument("notes.note", "3", "Note 3", { activate: false, after: "1" });

    expect(host.calls).toEqual(["open notes notes.note 1 Note 1 inactive", "open notes notes.note 2 Note 2 as a preview", "open notes notes.note 3 Note 3 after 1 inactive"]);
  });

  it("gives the host no look once withdrawn", () => {
    context.withdraw();
    context.openDocument("notes.note", "1", "Note 1", { imageGlyph: "public" });
    context.updateDocument("notes.note", "1", { imageGlyph: null });

    expect(host.looks).toEqual([]);
  });

  it("opens its own documents through the host, as previews when asked, keeps them, has their pages made, closes them and forgets them until withdrawn", () => {
    context.openDocument("notes.note", "1", "Note 1");
    context.openDocument("notes.note", "2", "Note 2", { preview: true });
    context.openDocument("notes.note", "3", "Note 3", { preview: false, breadcrumb: ["Notes", "Drafts"] });
    context.openDocument("notes.note", "4", "Note 4", { breadcrumb: ["Notes"], breadcrumbIcon: "folder" });
    context.keepDocument("notes.note", "2");
    context.prepareDocument("notes.note", "2");
    context.closeDocument("notes.note", "1");
    context.forgetDocument("notes.note", "3");
    context.withdraw();
    context.forgetDocument("notes.note", "4");

    expect(host.calls).toEqual(["open notes notes.note 1 Note 1", "open notes notes.note 2 Note 2 as a preview", "open notes notes.note 3 Notes / Drafts / Note 3",
      "open notes notes.note 4 Notes / Note 4 folder", "keep notes notes.note 2", "prepare notes notes.note 2", "close notes notes.note 1", "forget notes notes.note 3", "refresh"]);
  });

  it("changes its own documents' titles and breadcrumbs through the host, passing on only what changes", () => {
    context.updateDocument("notes.note", "1", { title: "Plan" });
    context.updateDocument("notes.note", "1", { breadcrumb: ["Notes"] });
    context.updateDocument("notes.note", "2", { title: "Todo", breadcrumb: [] });
    context.updateDocument("notes.note", "3", {});
    context.updateDocument("notes.note", "3", { breadcrumb: ["Notes"], breadcrumbIcon: "folder" });

    expect(host.calls).toEqual(["update notes notes.note 1 Plan -", "update notes notes.note 1 - [Notes]", "update notes notes.note 2 Todo []", "update notes notes.note 3 - -",
      "update notes notes.note 3 - [Notes] folder"]);
  });

  it("refuses a blank title, breadcrumb segment or breadcrumb glyph before it reaches the host", () => {
    expect(() => context.openDocument("notes.note", "1", " ")).toThrowError(ArgumentException);
    expect(() => context.openDocument("notes.note", "1", "Note 1", { breadcrumbIcon: " " })).toThrowError(ArgumentException);
    expect(() => context.updateDocument("notes.note", "1", { breadcrumb: ["Notes"], breadcrumbIcon: String.empty })).toThrowError(ArgumentException);
    expect(() => context.updateDocument("notes.note", "1", { title: "Plan", breadcrumbIcon: "folder" })).toThrowError("A breadcrumb's glyph comes with the breadcrumb it goes before.");
    expect(() => context.openDocument("notes.note", "1", "Note 1", { breadcrumb: ["Notes", String.empty] })).toThrowError("A breadcrumb is a list of segments that are not blank.");
    expect(() => context.updateDocument("notes.note", "1", { title: String.empty })).toThrowError(ArgumentException);
    expect(() => context.updateDocument("notes.note", "1", { breadcrumb: [" "] })).toThrowError(ArgumentException);
    expect(host.calls).toEqual([]);
  });

  it("opens, changes, gives back the front of and closes instances of its own view with instances through the host, passing on only what changes", () => {
    context.registerView(instanceView());
    context.openView("notes.list", "1", "Inbox");
    context.openView("notes.list", "2", "Archive", { icon: "archive", tabGroup: "3", breadcrumb: ["Mail", "2026"], breadcrumbIcon: "inbox" });
    context.openView("notes.list", "3", "Drafts", { revealDock: false });
    context.openView("notes.list", "4", "Sent", { revealDock: true });
    context.updateView("notes.list", "1", { title: "Mail" });
    context.updateView("notes.list", "1", { icon: "mail" });
    context.updateView("notes.list", "1", { breadcrumb: ["Accounts", "Work"] });
    context.updateView("notes.list", "1", { breadcrumb: [] });
    context.updateView("notes.list", "1", {});
    context.updateView("notes.list", "1", { breadcrumb: ["Accounts"], breadcrumbIcon: "person" });
    context.returnView("notes.list", "2");
    context.closeView("notes.list", "2");
    context.closeView("notes.list", "3", { keepPlace: true });
    context.closeView("notes.list", "4", { keepPlace: false });

    expect(host.calls).toEqual(["refresh", "openView notes notes.list 1 Inbox - -", "openView notes notes.list 2 Mail / 2026 / Archive inbox archive 3",
      "openView notes notes.list 3 Drafts - - quiet", "openView notes notes.list 4 Sent - -", "updateView notes notes.list 1 Mail - -",
      "updateView notes notes.list 1 - mail -", "updateView notes notes.list 1 - - [Accounts, Work]", "updateView notes notes.list 1 - - []", "updateView notes notes.list 1 - - -",
      "updateView notes notes.list 1 - - [Accounts] person",
      "returnView notes notes.list 2", "closeView notes notes.list 2", "closeView notes notes.list 3", "closeView notes notes.list 4 forget"]);
  });

  it("refuses instances of another module's view, of a view it has not registered and of one without instances", () => {
    expect(() => context.openView("notes.list", "1", "Inbox")).toThrowError("The module notes does not declare the view with instances notes.list.");
    context.registerView(view("notes.list"));

    expect(() => context.openView("clock.face", "1", "Clock")).toThrowError(WindowPartAccessException);
    expect(() => context.openView("notes.list", "1", "Inbox")).toThrowError(WindowPartAccessException);
    expect(() => context.updateView("notes.list", "1", { title: "Mail" })).toThrowError(WindowPartAccessException);
    expect(() => context.closeView("notes.list", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.returnView("notes.list", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.returnView("clock.face", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.onViewClosed("notes.list", () => undefined)).toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["refresh"]);
    expect(host.viewListeners.size).toBe(0);
  });

  it("closes the dialog showing its own view or document through the host, with or without an instance, refusing another module's name, an undeclared one and a blank instance, and not once withdrawn", () => {
    context.closeDialog("notes.list");
    context.closeDialog("notes.note", "2");

    expect(() => context.closeDialog("clock.face")).toThrowError(WindowPartAccessException);
    expect(() => context.closeDialog("notes.other")).toThrowError("The module notes does not declare the view or document notes.other.");
    expect(() => context.closeDialog("notes.list", " ")).toThrowError(ArgumentException);
    const asked = [...host.calls];
    context.withdraw();
    const withdrawn = host.calls.length;
    context.closeDialog("notes.list");
    expect([asked, host.calls.length]).toEqual([["closeDialog notes.list -", "closeDialog notes.note 2"], withdrawn]);
  });

  it("shows its own view without instances and hides its dock through the host, refusing an instance for it and another module's view", () => {
    context.registerView(view("notes.list"));

    context.showView("notes.list");
    context.hideViewDock("notes.list");

    expect(() => context.hideViewDock("notes.list", "1")).toThrowError("The module notes does not declare the view with instances notes.list.");
    expect(() => context.showView("clock.face")).toThrowError(WindowPartAccessException);
    expect(() => context.hideViewDock("clock.face")).toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["refresh", "showView notes notes.list", "hideViewDock notes notes.list -"]);
  });

  it("hides the dock of its own view's instance through the host, and neither shows that view nor hides it without an instance that is not blank", () => {
    context.registerView(instanceView());

    context.hideViewDock("notes.list", "1");

    expect(() => context.showView("notes.list")).toThrowError("The module notes does not declare the view without instances notes.list.");
    expect(() => context.hideViewDock("notes.list")).toThrowError(WindowPartAccessException);
    expect(() => context.hideViewDock("notes.list", " ")).toThrowError("An instance is a string that is not blank.");
    expect(host.calls).toEqual(["refresh", "hideViewDock notes notes.list 1"]);
  });

  it("grows the dock of its own view's tab without instances through the host until it releases it, refusing an instance for it", () => {
    context.registerView(view("notes.list"));

    const release = context.growViewDock("notes.list", 12.5);
    release();

    expect(() => context.growViewDock("notes.list", 20, "1")).toThrowError("The module notes does not declare the view with instances notes.list.");
    expect(host.calls).toEqual(["refresh", "growViewDock notes.list - 12.5", "releaseViewDock notes.list -"]);
  });

  it("grows the dock of its own view's instance through the host until it releases it, refusing no instance or a blank one for it", () => {
    context.registerView(instanceView());

    const release = context.growViewDock("notes.list", 20, "1");
    release();

    expect(() => context.growViewDock("notes.list", 20)).toThrowError("The module notes does not declare the view without instances notes.list.");
    expect(() => context.growViewDock("notes.list", 20, " ")).toThrowError("An instance is a string that is not blank.");
    expect(host.calls).toEqual(["refresh", "growViewDock notes.list 1 20", "releaseViewDock notes.list 1"]);
  });

  it("shows an accent edge on its own view's tab without instances through the host until it ends it, refusing an instance for it", () => {
    context.registerView(view("notes.list"));

    const release = context.showViewAccentEdge("notes.list", [AccentEdgeSide.Top, AccentEdgeSide.Start]);
    release();

    expect(() => context.showViewAccentEdge("notes.list", [AccentEdgeSide.Top], "1")).toThrowError("The module notes does not declare the view with instances notes.list.");
    expect(host.calls).toEqual(["refresh", "showViewAccentEdge notes.list - Top,Start Card", "releaseViewAccentEdge notes.list -"]);
  });

  it("shows an accent edge on its own view's instance through the host until it ends it, refusing no instance or a blank one for it", () => {
    context.registerView(instanceView());

    const release = context.showViewAccentEdge("notes.list", [AccentEdgeSide.End, AccentEdgeSide.Bottom], "1");
    release();
    context.showViewAccentEdge("notes.list", [AccentEdgeSide.Top], "1", AccentEdgeReach.Content);

    expect(() => context.showViewAccentEdge("notes.list", [AccentEdgeSide.Top])).toThrowError("The module notes does not declare the view without instances notes.list.");
    expect(() => context.showViewAccentEdge("notes.list", [AccentEdgeSide.Top], " ")).toThrowError("An instance is a string that is not blank.");
    expect(host.calls).toEqual(["refresh", "showViewAccentEdge notes.list 1 End,Bottom Card", "releaseViewAccentEdge notes.list 1",
      "showViewAccentEdge notes.list 1 Top Content"]);
  });

  it("ends the accent edges it still shows when withdrawn, and shows none once withdrawn", () => {
    context.registerView(instanceView());
    context.showViewAccentEdge("notes.list", [AccentEdgeSide.Top], "1");

    context.withdraw();
    context.showViewAccentEdge("notes.list", [AccentEdgeSide.Top], "2")();

    expect(host.calls.filter(t => t.includes("AccentEdge"))).toEqual(["showViewAccentEdge notes.list 1 Top Card", "releaseViewAccentEdge notes.list 1"]);
  });

  it("shows an accent edge on its own document's instance through the host until it ends it", () => {
    const release = context.showDocumentAccentEdge("notes.note", "1", [AccentEdgeSide.Start, AccentEdgeSide.End]);
    release();
    context.showDocumentAccentEdge("notes.note", "2", [AccentEdgeSide.Top], AccentEdgeReach.Content);

    expect(host.calls).toEqual(["showDocumentAccentEdge notes.note 1 Start,End Card", "releaseDocumentAccentEdge notes.note 1",
      "showDocumentAccentEdge notes.note 2 Top Content"]);
  });

  it("ends the document accent edges it still shows when withdrawn, and shows none once withdrawn", () => {
    context.showDocumentAccentEdge("notes.note", "1", [AccentEdgeSide.Top]);

    context.withdraw();
    context.showDocumentAccentEdge("notes.note", "2", [AccentEdgeSide.Top])();

    expect(host.calls.filter(t => t.includes("AccentEdge"))).toEqual(["showDocumentAccentEdge notes.note 1 Top Card", "releaseDocumentAccentEdge notes.note 1"]);
  });

  it.each([
    new RefusedCallFixture("another module's document", t => t.showDocumentAccentEdge("clock.alarm", "1", [AccentEdgeSide.Top]),
      "The module notes may contribute only names of its own, not clock.alarm."),
    new RefusedCallFixture("an undeclared document", t => t.showDocumentAccentEdge("notes.draft", "1", [AccentEdgeSide.Top]), "The module notes does not declare the document notes.draft."),
    new RefusedCallFixture("a blank document instance", t => t.showDocumentAccentEdge("notes.note", " ", [AccentEdgeSide.Top]), "An instance is a string that is not blank."),
    new RefusedCallFixture("a document with no sides", t => t.showDocumentAccentEdge("notes.note", "1", []),
      "An accent edge names one or more sides, each Top, End, Bottom or Start, each once.")
  ])("shows no accent edge for $refused", refusal => {
    expect(() => refusal.call(context)).toThrowError(refusal.message);
    expect(host.calls).toEqual([]);
  });

  it.each<[string, (context: WindowPartContext) => unknown, string]>([
    ["another module's view", t => t.showViewAccentEdge("clock.face", [AccentEdgeSide.Top]), "The module notes may contribute only names of its own, not clock.face."],
    ["no sides", t => t.showViewAccentEdge("notes.list", [], "1"), "An accent edge names one or more sides, each Top, End, Bottom or Start, each once."],
    ["a side named twice", t => t.showViewAccentEdge("notes.list", [AccentEdgeSide.Top, AccentEdgeSide.Top], "1"),
      "An accent edge names one or more sides, each Top, End, Bottom or Start, each once."],
    ["a side that isn't one", t => Reflect.apply(t.showViewAccentEdge, t, ["notes.list", ["Left"], "1"]),
      "An accent edge names one or more sides, each Top, End, Bottom or Start, each once."],
    ["a reach that isn't one", t => Reflect.apply(t.showViewAccentEdge, t, ["notes.list", [AccentEdgeSide.Top], "1", "Tabs"]), "An accent edge reaches the Card or the Content."]
  ])("shows no accent edge for %s", (_, call, message) => {
    context.registerView(instanceView());

    expect(() => call(context)).toThrowError(message);
    expect(host.calls).toEqual(["refresh"]);
  });

  it("reads the dock of its own view's tab without instances through the host, refusing an instance for it", () => {
    context.registerView(view("notes.list"));
    host.docks.set(DockSide.Right);

    const dock = context.viewDockOf("notes.list");

    expect(() => context.viewDockOf("notes.list", "1")).toThrowError("The module notes does not declare the view with instances notes.list.");
    expect(() => context.viewDockOf("clock.face")).toThrowError(WindowPartAccessException);
    expect([dock(), host.calls]).toEqual([DockSide.Right, ["refresh", "viewDockOf notes.list -"]]);
  });

  it("reads the dock of its own view's instance through the host as it changes, refusing no instance or a blank one for it", () => {
    context.registerView(instanceView());

    const dock = context.viewDockOf("notes.list", "1");
    const before = dock();
    host.docks.set(DockSide.Bottom);

    expect(() => context.viewDockOf("notes.list")).toThrowError("The module notes does not declare the view without instances notes.list.");
    expect(() => context.viewDockOf("notes.list", " ")).toThrowError("An instance is a string that is not blank.");
    expect([before, dock(), host.calls]).toEqual([null, DockSide.Bottom, ["refresh", "viewDockOf notes.list 1"]]);
  });

  it("reads no dock once withdrawn, without asking the host", () => {
    context.registerView(instanceView());
    host.docks.set(DockSide.Left);

    context.withdraw();
    const dock = context.viewDockOf("notes.list", "1");

    expect([dock(), host.calls.filter(t => t.startsWith("viewDockOf"))]).toEqual([null, []]);
  });

  it("reads the group of its own view's tab without instances through the host, refusing an instance for it or another module's view", () => {
    context.registerView(view("notes.list"));
    host.groups.set("2");

    const group = context.viewGroupOf("notes.list");

    expect(() => context.viewGroupOf("notes.list", "1")).toThrowError("The module notes does not declare the view with instances notes.list.");
    expect(() => context.viewGroupOf("clock.face")).toThrowError(WindowPartAccessException);
    expect([group(), host.calls]).toEqual(["2", ["refresh", "viewGroupOf notes.list -"]]);
  });

  it("reads the group of its own view's instance through the host as it changes, refusing no instance or a blank one for it", () => {
    context.registerView(instanceView());

    const group = context.viewGroupOf("notes.list", "1");
    const before = group();
    host.groups.set("5");

    expect(() => context.viewGroupOf("notes.list")).toThrowError("The module notes does not declare the view without instances notes.list.");
    expect(() => context.viewGroupOf("notes.list", " ")).toThrowError("An instance is a string that is not blank.");
    expect([before, group(), host.calls]).toEqual([null, "5", ["refresh", "viewGroupOf notes.list 1"]]);
  });

  it("asks the host for a translucent window once per request, withdraws only that request at its release, and reads whether the window is translucent", () => {
    const first = context.requestTranslucentWindow();
    const second = context.requestTranslucentWindow();
    host.isWindowTranslucent.set(true);

    first();
    second();

    expect(context.isWindowTranslucent()).toBe(true);
    expect(host.calls.filter(t => t.includes("TranslucentWindow"))).toEqual(["requestTranslucentWindow notes", "requestTranslucentWindow notes", "releaseTranslucentWindow notes", "releaseTranslucentWindow notes"]);
  });

  it("withdraws the translucent window requests it still holds when withdrawn, and asks for none once withdrawn", () => {
    context.requestTranslucentWindow();

    context.withdraw();
    context.requestTranslucentWindow()();

    expect(host.calls.filter(t => t.includes("TranslucentWindow"))).toEqual(["requestTranslucentWindow notes", "releaseTranslucentWindow notes"]);
  });

  it("reads no group once withdrawn, without asking the host", () => {
    context.registerView(instanceView());
    host.groups.set("3");

    context.withdraw();
    const group = context.viewGroupOf("notes.list", "1");

    expect([group(), host.calls.filter(t => t.startsWith("viewGroupOf"))]).toEqual([null, []]);
  });

  it("reads the group of its own document's instance through the host as it changes, refusing another module's, an undeclared document or a blank instance", () => {
    const group = context.documentGroupOf("notes.note", "1");
    const before = group();
    host.groups.set("4");

    expect(() => context.documentGroupOf("clock.alarm", "1")).toThrowError(WindowPartAccessException);
    expect(() => context.documentGroupOf("notes.draft", "1")).toThrowError("The module notes does not declare the document notes.draft.");
    expect(() => context.documentGroupOf("notes.note", " ")).toThrowError("An instance is a string that is not blank.");
    expect([before, group(), host.calls]).toEqual([null, "4", ["documentGroupOf notes.note 1"]]);
  });

  it("reads no document's group once withdrawn, without asking the host", () => {
    host.groups.set("3");

    context.withdraw();
    const group = context.documentGroupOf("notes.note", "1");

    expect([group(), host.calls.filter(t => t.startsWith("documentGroupOf"))]).toEqual([null, []]);
  });

  it("releases the dock growths it still holds when withdrawn, and grows nothing once withdrawn", () => {
    context.registerView(instanceView());
    context.growViewDock("notes.list", 20, "1");
    context.growViewDock("notes.list", 30, "2");

    context.withdraw();
    context.growViewDock("notes.list", 40, "3")();

    expect(host.calls.filter(t => t.includes("ViewDock"))).toEqual(["growViewDock notes.list 1 20", "growViewDock notes.list 2 30",
      "releaseViewDock notes.list 1", "releaseViewDock notes.list 2"]);
  });

  it.each<[string, (context: WindowPartContext) => unknown, string]>([
    ["another module's view", t => t.growViewDock("clock.face", 20), "The module notes may contribute only names of its own, not clock.face."],
    ["a minimum of 0", t => t.growViewDock("notes.list", 0, "1"), "A dock growth's minimum is a finite number of rem above 0."],
    ["a negative minimum", t => t.growViewDock("notes.list", -1, "1"), "A dock growth's minimum is a finite number of rem above 0."],
    ["a minimum that is not finite", t => t.growViewDock("notes.list", Number.POSITIVE_INFINITY, "1"), "A dock growth's minimum is a finite number of rem above 0."],
    ["a minimum that is not a number", t => t.growViewDock("notes.list", Number.NaN, "1"), "A dock growth's minimum is a finite number of rem above 0."]
  ])("grows no dock for %s", (_, call, message) => {
    context.registerView(instanceView());

    expect(() => call(context)).toThrowError(message);
    expect(host.calls).toEqual(["refresh"]);
  });

  it("neither shows nor hides a view it has not registered", () => {
    expect(() => context.showView("notes.list")).toThrowError(WindowPartAccessException);
    expect(() => context.hideViewDock("notes.list")).toThrowError(WindowPartAccessException);
    expect(() => context.hideViewDock("notes.list", "1")).toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual([]);
  });

  it("refuses a blank instance, title or breadcrumb segment before it reaches the host", () => {
    context.registerView(instanceView());

    expect(() => context.openView("notes.list", " ", "Inbox")).toThrowError("An instance is a string that is not blank.");
    expect(() => context.openView("notes.list", "1", String.empty)).toThrowError(ArgumentException);
    expect(() => context.updateView("notes.list", String.empty, { icon: "mail" })).toThrowError(ArgumentException);
    expect(() => context.updateView("notes.list", "1", { title: " " })).toThrowError(ArgumentException);
    expect(() => context.openView("notes.list", "1", "Inbox", { breadcrumb: ["Mail", String.empty] })).toThrowError("A breadcrumb is a list of segments that are not blank.");
    expect(() => context.updateView("notes.list", "1", { breadcrumb: [" "] })).toThrowError(ArgumentException);
    expect(() => context.openView("notes.list", "1", "Inbox", { breadcrumbIcon: String.empty })).toThrowError(ArgumentException);
    expect(() => context.updateView("notes.list", "1", { breadcrumb: ["Mail"], breadcrumbIcon: " " })).toThrowError(ArgumentException);
    expect(() => context.updateView("notes.list", "1", { breadcrumbIcon: "mail" })).toThrowError("A breadcrumb's glyph comes with the breadcrumb it goes before.");
    expect(() => context.closeView("notes.list", String.empty)).toThrowError(ArgumentException);
    expect(() => context.returnView("notes.list", " ")).toThrowError(ArgumentException);
    expect(host.calls).toEqual(["refresh"]);
  });

  it("hears the person closing its own view's instances until it stops listening or is withdrawn", () => {
    const heard: string[] = [];
    const tell = (name: string, instance: string): void => {
      for (const entry of [...host.viewListeners])
        if (entry.name === name)
          entry.listener(instance);
    };
    context.registerView(instanceView());
    const stop = context.onViewClosed("notes.list", t => heard.push(t));
    context.onViewClosed("notes.list", t => heard.push(`still ${t}`));
    tell("notes.list", "1");
    stop();
    tell("notes.list", "3");
    context.withdraw();
    tell("notes.list", "4");

    expect(heard).toEqual(["1", "still 1", "still 3"]);
    expect(host.viewListeners.size).toBe(0);
  });

  describe("with places", () => {
    let part: WindowPartContext;

    beforeEach(() => {
      part = new WindowPartContext(new WindowPartSource("notes", [], ["notes.list", "notes.panel"], [], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused"))), host);
      part.registerView(instanceView());
      part.registerView(view("notes.panel"));
      host.calls.length = 0;
    });

    it("records and forgets its own views' places through the host, with the instance only for a view with instances", () => {
      part.recordPlace("notes.panel", "note-1");
      part.recordPlace("notes.list", "/home", "1");
      part.forgetPlace("notes.panel", "note-1");
      part.forgetPlace("notes.list", "/home", "1");

      expect(host.calls).toEqual(["place notes.panel - note-1", "place notes.list 1 /home", "forget place notes.panel - note-1", "forget place notes.list 1 /home"]);
    });

    it("hears Back and Forward reach its own views' places until it stops listening or is withdrawn", () => {
      const heard: string[] = [];
      const tell = (name: string, place: string, instance: string | null): void => {
        for (const entry of [...host.placeListeners])
          if (entry.name === name)
            entry.listener(place, instance);
      };
      const stop = part.onPlaceShown("notes.panel", (place, instance) => heard.push(`${place} ${instance ?? "-"}`));
      part.onPlaceShown("notes.list", (place, instance) => heard.push(`list ${place} ${instance ?? "-"}`));
      tell("notes.panel", "note-1", null);
      tell("notes.list", "/home", "1");
      stop();
      tell("notes.panel", "note-2", null);
      part.withdraw();
      tell("notes.list", "/tmp", "1");

      expect(heard).toEqual(["note-1 -", "list /home 1"]);
      expect(host.placeListeners.size).toBe(0);
    });

    it("refuses a place of another module's view, of a view it has not registered, with a wrong instance or blank", () => {
      const listen = (name: string): (() => void) => part.onPlaceShown(name, () => undefined);

      expect(() => context.recordPlace("notes.list", "note-1")).toThrowError("The module notes does not declare the view without instances notes.list.");
      expect(() => part.recordPlace("clock.face", "note-1")).toThrowError(WindowPartAccessException);
      expect(() => part.recordPlace("notes.panel", "note-1", "1")).toThrowError("The module notes does not declare the view with instances notes.panel.");
      expect(() => part.recordPlace("notes.list", "/home")).toThrowError("The module notes does not declare the view without instances notes.list.");
      expect(() => part.recordPlace("notes.list", "/home", " ")).toThrowError("An instance is a string that is not blank.");
      expect(() => part.recordPlace("notes.panel", " ")).toThrowError("A place is a string that is not blank.");
      expect(() => part.forgetPlace("notes.list", String.empty, "1")).toThrowError("A place is a string that is not blank.");
      expect(() => part.forgetPlace("clock.face", "note-1")).toThrowError(WindowPartAccessException);
      expect(() => listen("clock.face")).toThrowError(WindowPartAccessException);
      expect(() => context.onPlaceShown("notes.list", () => undefined)).toThrowError("The module notes does not declare the view notes.list.");
      expect([host.calls, host.placeListeners.size]).toEqual([[], 0]);
    });
  });

  it("hears the person closing its own document's tabs until it stops listening or is withdrawn, and refuses another module's or an undeclared document", () => {
    const heard: string[] = [];
    const tell = (name: string, instance: string): void => {
      for (const entry of [...host.documentListeners])
        if (entry.name === name)
          entry.listener(instance);
    };
    const stop = context.onDocumentClosed("notes.note", t => heard.push(t));
    context.onDocumentClosed("notes.note", t => heard.push(`still ${t}`));
    tell("notes.note", "1");
    stop();
    tell("notes.note", "3");
    const refusals = [() => context.onDocumentClosed("clock.alarm", () => undefined), () => context.onDocumentClosed("notes.draft", () => undefined)];
    refusals.forEach(t => expect(t).toThrowError(WindowPartAccessException));
    context.withdraw();
    tell("notes.note", "4");

    expect(heard).toEqual(["1", "still 1", "still 3"]);
    expect(host.documentListeners.size).toBe(0);
  });

  it("hears the person closing a group of its own document's tabs and opens one again until it is withdrawn, and refuses another module's or an undeclared document", () => {
    const heard: string[] = [];
    const trip: IKeptTabGroup = { name: "Trip", color: "Blue", instances: ["1", "2"] };
    const tell = (): void => [...host.groupListeners].forEach(([name, listener]) => {
      heard.push(name);
      listener(trip);
    });
    const stop = context.onTabGroupClosing("notes.note", t => heard.push(t.name));
    tell();
    stop();
    tell();
    context.onTabGroupClosing("notes.note", t => heard.push(`still ${t.name}`));
    context.openTabGroup("notes.note", trip);
    const refusals = ["clock.alarm", "notes.draft"].flatMap(t => [() => context.onTabGroupClosing(t, () => undefined), () => context.openTabGroup(t, trip)]);
    refusals.forEach(t => expect(t).toThrowError(WindowPartAccessException));
    context.withdraw();
    tell();
    context.onTabGroupClosing("notes.note", t => heard.push(`late ${t.name}`))();
    context.openTabGroup("notes.note", trip);

    expect(heard).toEqual(["notes.note", "Trip"]);
    expect([host.groupListeners.size, host.calls.filter(t => t.startsWith("open group "))]).toEqual([0, ["open group notes notes.note Trip Blue 1 2"]]);
  });

  it("lets go of its own document's tabs for another window until it stops or is withdrawn, and refuses another module's or an undeclared document", async () => {
    const left: string[] = [];
    const leaveAsync = (instance: string): Promise<void> => {
      left.push(instance);
      return Promise.resolve();
    };
    const stop = context.onDocumentLeaving("notes.note", leaveAsync);
    await host.leavingListeners.get("notes.note")?.("1");
    stop();
    const stopped = host.leavingListeners.size;
    context.onDocumentLeaving("notes.note", leaveAsync);
    ["clock.alarm", "notes.draft"].forEach(t => expect(() => context.onDocumentLeaving(t, leaveAsync)).toThrowError(WindowPartAccessException));
    context.withdraw();
    context.onDocumentLeaving("notes.note", leaveAsync)();

    expect([left, stopped, host.leavingListeners.size]).toEqual([["1"], 0, 0]);
  });

  it("registers one close check for each of its own documents, logs one that throws as keeping the tab open, and withdraws it when it stops or is withdrawn", async () => {
    const asked: string[] = [];
    const withdraw = context.registerCloseCheck("notes.note", t => {
      asked.push(t);
      if (t === "2")
        throw new Error("unreadable");
      return t === "1" ? Promise.resolve(true) : Promise.reject<boolean>("gone");
    });
    const refusals = [() => context.registerCloseCheck("clock.alarm", () => Promise.resolve(true)), () => context.registerCloseCheck("notes.draft", () => Promise.resolve(true)),
      () => context.registerCloseCheck("notes.note", () => Promise.resolve(true))];
    refusals.forEach(t => expect(t).toThrowError(WindowPartAccessException));
    const check = host.closeChecks.get("notes.note");
    const answers = await Promise.all(["1", "2", "3"].map(t => check?.(t)));
    withdraw();
    const isWithdrawn = !host.closeChecks.has("notes.note");
    context.registerCloseCheck("notes.note", () => Promise.resolve(true));
    context.withdraw();

    expect([asked, answers, isWithdrawn, host.closeChecks.size]).toEqual([["1", "2", "3"], [true, false, false], true, 0]);
    expect(host.calls.filter(t => t.startsWith("log "))).toEqual(["log notes The close check of the document notes.note failed, so its tab stayed open: Error.",
      "log notes The close check of the document notes.note failed, so its tab stayed open: string."]);
  });

  it("hears the person renaming its own renamable view's or document's tabs until it stops listening or is withdrawn", () => {
    const heard: string[] = [];
    const tell = (name: string, instance: string, title: string): void => {
      for (const entry of [...host.renameListeners])
        if (entry.name === name)
          entry.listener(instance, title);
    };
    context.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, false, load, undefined, { hasInstances: true, isRenamable: true }));
    context.registerDocument(new DocumentContribution("notes.note", load, undefined, { isRenamable: true }));
    const stop = context.onTabRenamed("notes.list", (instance, title) => heard.push(`list ${instance} ${title}`));
    context.onTabRenamed("notes.note", (instance, title) => heard.push(`note ${instance} ${title}`));
    tell("notes.list", "1", "Inbox");
    tell("notes.note", "2", String.empty);
    stop();
    tell("notes.list", "3", "Later");
    context.withdraw();
    tell("notes.note", "4", "Gone");

    expect(heard).toEqual(["list 1 Inbox", "note 2 "]);
    expect(host.renameListeners.size).toBe(0);
  });

  it("refuses to hear renames of another module's tabs, or of a view or document it does not register as renamable", () => {
    context.registerView(instanceView());
    context.registerDocument(new DocumentContribution("notes.note", load));

    for (const name of ["clock.alarm", "notes.list", "notes.note"])
      expect(() => context.onTabRenamed(name, () => undefined)).toThrowError(WindowPartAccessException);
    expect(() => context.onTabRenamed("notes.note", () => undefined)).toThrowError("The module notes does not declare the renamable view or document notes.note.");
    expect(host.renameListeners.size).toBe(0);
  });

  it("lists its own document's open instances through the host, refuses another module's or an undeclared document, and lists nothing once withdrawn", async () => {
    host.openDocuments = ["1", "2"];
    const open = await context.listOpenDocumentsAsync("notes.note");

    await expect(context.listOpenDocumentsAsync("clock.alarm")).rejects.toThrowError(WindowPartAccessException);
    await expect(context.listOpenDocumentsAsync("notes.draft")).rejects.toThrowError("The module notes does not declare the document notes.draft.");
    context.withdraw();
    const withdrawn = await context.listOpenDocumentsAsync("notes.note");

    expect([open, withdrawn]).toEqual([["1", "2"], null]);
    expect(host.calls).toEqual(["list notes notes.note", "refresh"]);
  });

  it("registers a view whose tab-row place is its own, and refuses one whose place is another module's", () => {
    expect(() => context.registerView(instanceView("clock.tabRow"))).toThrowError(WindowPartAccessException);
    context.registerView(instanceView("notes.tabRow"));

    expect(context.views.map(t => t.tabRowPlace)).toEqual(["notes.tabRow"]);
  });

  it("registers a document whose tab-row place is its own, and refuses one whose place is another module's", () => {
    expect(() => context.registerDocument(new DocumentContribution("notes.note", load, undefined, { tabRowPlace: "clock.tabRow" }))).toThrowError(WindowPartAccessException);
    context.registerDocument(new DocumentContribution("notes.note", load, undefined, { tabRowPlace: "notes.tabRow" }));

    expect(context.documents.map(t => t.tabRowPlace)).toEqual(["notes.tabRow"]);
  });

  it("shows its own, its dependencies' and the shell's views and documents in a dialog through the host, and refuses another module's", async () => {
    await context.showInDialogAsync("notes.list");
    await context.showInDialogAsync("notes.note", { instance: "1", title: "Note 1" });
    await context.showInDialogAsync("tasks.board", { title: "Board" });
    await context.showInDialogAsync("desktop.settings");

    await expect(context.showInDialogAsync("clock.face")).rejects.toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["show notes.list - -", "show notes.note 1 Note 1", "show tasks.board - Board", "show desktop.settings - -"]);
  });

  it("opens a palette below the window row through the host as its context, and closes those still open when withdrawn", async () => {
    const first = await context.openBelowWindowRowAsync(() => Promise.resolve(ListComponent));
    const second = await context.openBelowWindowRowAsync(() => Promise.resolve(ListComponent));
    first?.close();
    host.isPaletteRefused = true;
    const refused = await context.openBelowWindowRowAsync(() => Promise.resolve(ListComponent));
    context.withdraw();

    expect([second?.componentRef.instance instanceof ListComponent, refused, host.paletteContexts.every(t => t === context)]).toEqual([true, null, true]);
    expect(host.calls).toEqual(["palette 1", "palette 2", "close palette 1", "palette 3", "close palette 2", "refresh"]);
  });

  it("opens a dialog of its own through the host with the focus it names, and closes those still open when withdrawn", async () => {
    const first = await context.openDialogAsync(() => Promise.resolve(ListComponent));
    const second = await context.openDialogAsync(() => Promise.resolve(ListComponent), ".notes-cancel");
    first?.close();
    await first?.closed;
    context.withdraw();

    expect(second?.componentRef?.instance).toBeInstanceOf(ListComponent);
    expect(host.calls).toEqual(["dialog 1 -", "dialog 2 .notes-cancel", "close dialog 1", "close dialog 2", "refresh"]);
  });

  it("takes no input in its open and new dialogs while it is held, and gives the focus back after", async () => {
    const first = DomFixture.present((await context.openDialogAsync(() => Promise.resolve(ListComponent)))?.componentRef);
    const field = document.createElement("input");
    first.location.nativeElement.append(field);
    document.body.append(first.location.nativeElement);
    field.focus();

    context.hold(true);
    context.hold(true);
    const second = DomFixture.present((await context.openBelowWindowRowAsync(() => Promise.resolve(ListComponent)))?.componentRef);
    const during = [first, second].map(t => t.location.nativeElement.inert);
    const isBlurred = document.activeElement === document.body;
    context.hold(false);
    const isGivenBack = document.activeElement === field;
    first.location.nativeElement.remove();

    expect([during, isBlurred, [first, second].map(t => t.location.nativeElement.inert), isGivenBack]).toEqual([[true, true], true, [false, false], true]);
  });

  it("holds and gives back its other dialogs when one has no component", async () => {
    const empty = new FakeWindowDialog<unknown>();
    empty.answer("componentRef", null);
    empty.answer("closed", Promise.race([]));
    vi.spyOn(host, "openDialog").mockReturnValueOnce(empty);
    await context.openDialogAsync(() => Promise.resolve(ListComponent));
    const other = DomFixture.present((await context.openDialogAsync(() => Promise.resolve(ListComponent)))?.componentRef);

    context.hold(true);
    const during = other.location.nativeElement.inert;
    context.hold(false);

    expect([during, other.location.nativeElement.inert]).toEqual([true, false]);
  });

  it("creates no dialog whose component loads after its part is withdrawn, and rejects with what the loading throws", async () => {
    await expect(context.openDialogAsync(() => Promise.reject(new Error("no dialog")))).rejects.toThrowError("no dialog");
    let release: () => void = () => undefined;
    const late = context.openDialogAsync(() => new Promise<typeof ListComponent>(resolve => {
      release = () => resolve(ListComponent);
    }));
    context.withdraw();
    release();

    expect(await late).toBeNull();
    expect(host.calls).toEqual(["refresh"]);
  });

  it("asks the person through the host, and answers what they answered", async () => {
    const confirmed = context.confirmAsync(new Confirmation("Delete one?", "It is deleted for good.", "Delete it"));
    host.answerQuestion(true);
    const first = await confirmed;
    const cancelled = context.confirmAsync(new Confirmation("Delete two?", "It is deleted for good.", "Delete it"));
    host.answerQuestion(false);

    expect([first, await cancelled]).toEqual([true, false]);
    expect(host.calls.filter(t => t.startsWith("confirm"))).toEqual(["confirm Delete one?", "confirm Delete two?"]);
  });

  it("closes a question still open when it is withdrawn, which answers no, and asks nothing afterwards", async () => {
    const question = new Confirmation("Delete one?", "It is deleted for good.", "Delete it");
    const asked = context.confirmAsync(question);
    context.withdraw();

    expect([await asked, await context.confirmAsync(question)]).toEqual([false, false]);
    expect(host.calls).toEqual(["confirm Delete one?", "close Delete one?", "refresh"]);
  });

  it("rejects with what the host fails with, and leaves nothing to close", async () => {
    vi.spyOn(host, "confirmAsync").mockRejectedValue(new Error("no dialog"));

    await expect(context.confirmAsync(new Confirmation("Delete one?", "It is deleted for good.", "Delete it"))).rejects.toThrowError("no dialog");
    context.withdraw();
    expect(host.calls).toEqual(["refresh"]);
  });

  it("creates no palette whose component loads after its part is withdrawn, and answers null", async () => {
    let release: () => void = () => undefined;
    const late = context.openBelowWindowRowAsync(() => new Promise<typeof ListComponent>(resolve => {
      release = () => resolve(ListComponent);
    }));
    context.withdraw();
    release();

    expect(await late).toBeNull();
    expect(host.calls).toEqual(["refresh"]);
  });

  it("rejects with what a palette's loading throws, asking the host for nothing", async () => {
    await expect(context.openBelowWindowRowAsync(() => Promise.reject(new Error("no palette")))).rejects.toThrowError("no palette");

    expect(host.calls).toEqual([]);
  });

  it("writes its log lines through the host under its module's id", () => {
    context.log("Opened the list");

    expect(host.calls).toEqual(["log notes Opened the list"]);
  });

  it("opens a link through the host, with no options or with the gesture and place the part gives", async () => {
    await context.openLinkAsync("https://example.com/help");
    await context.openLinkAsync("https://example.com/docs", { gesture: LinkGesture.Middle, place: LinkPlace.System });

    expect(host.calls).toEqual(["openLink https://example.com/help {}", "openLink https://example.com/docs {\"gesture\":\"Middle\",\"place\":\"System\"}"]);
  });

  it("shows a link's menu through the host", () => {
    context.showLinkMenu("https://example.com/help", new MouseEvent("contextmenu"));

    expect(host.calls).toEqual(["linkMenu https://example.com/help contextmenu"]);
  });

  it("registers the part as the in-app browser, logging in its module's name, and unregisters it when the part is withdrawn", () => {
    const browser = { placeFor: () => LinkPlace.InApp, openAsync: () => Promise.resolve() };
    context.registerInAppBrowser(browser);
    const registered = host.inAppBrowsers[0];
    registered?.log("The in-app browser failed.");
    context.withdraw();

    expect([registered?.browser, host.calls[0], host.calls.filter(t => t === "unregisterInAppBrowser").length]).toEqual([browser, "log notes The in-app browser failed.", 1]);
  });

  it("shows a file in its folder through the host", async () => {
    await context.showInFolderAsync("/home/ada/report.pdf");

    expect(host.calls).toEqual(["showInFolder /home/ada/report.pdf"]);
  });

  it("reads whether a document is open and closes the window through the host", async () => {
    const before = context.hasDocuments();
    host.hasDocuments.set(true);

    await context.closeWindowAsync();

    expect([before, context.hasDocuments(), host.calls]).toEqual([false, true, ["closeWindow"]]);
  });

  it("opens a file in its default app through the host", async () => {
    await context.openFileAsync("/home/ada/notes.md");

    expect(host.calls).toEqual(["openFile /home/ada/notes.md"]);
  });

  it("opens web views for its own views and documents through the host, refuses another module's or an undeclared pane, and closes the ones it holds when withdrawn", async () => {
    const list = await context.webViews.openAsync(new WebViewPane(QualifiedName.parse("notes.list")), "workspace-1");
    await context.webViews.openAsync(new WebViewPane(QualifiedName.parse("notes.note"), "plan"), "workspace-2",
      { name: "Notes' browser", downloads: WebViewDownloads.ToDownloads, sessionKey: "tab-1" });
    list.close();
    await context.webViews.openAsync(new WebViewPane(QualifiedName.parse("notes.list")), "workspace-3");
    const foreign = await context.webViews.openAsync(new WebViewPane(QualifiedName.parse("tasks.list")), "workspace-1").catch((error: unknown) => error);
    const undeclared = await context.webViews.openAsync(new WebViewPane(QualifiedName.parse("notes.other")), "workspace-1").catch((error: unknown) => error);
    context.withdraw();

    expect(host.calls.filter(t => t.startsWith("openWebView"))).toEqual([
      `openWebView notes ${new ViewTab("notes.list").key} workspace-1`,
      `openWebView notes ${new DocumentTab("notes.note", "plan").key} workspace-2 as Notes' browser downloads ToDownloads session tab-1`,
      `openWebView notes ${new ViewTab("notes.list").key} workspace-3`
    ]);
    expect([foreign, undeclared].map(t => t instanceof WindowPartAccessException)).toEqual([true, true]);
    expect(host.webViews.map(t => t.calls.join(","))).toEqual(["close", "withdraw", "withdraw"]);
  });

  it("closes a web view that opens after it was withdrawn, and rejects the open", async () => {
    const opening = context.webViews.openAsync(new WebViewPane(QualifiedName.parse("notes.list")), "workspace-1");
    context.withdraw();
    const error = await opening.catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(WebViewClosedException);
    expect(host.webViews.map(t => t.calls.join(","))).toEqual(["withdraw"]);
  });

  it("asks for a folder through the host, from the starting folder given or where the system starts it", async () => {
    const answers = [await context.chooseFolderAsync({ folder: "/home/person/notes" }), await context.chooseFolderAsync()];

    expect(answers).toEqual(["/home/person/notes", "/home/person/notes"]);
    expect(host.calls).toEqual(["chooseFolder {\"folder\":\"/home/person/notes\"}", "chooseFolder {}"]);
  });

  it.each<[string, string]>([
    ["a blank folder", " "],
    ["a relative folder", "home/person"],
    ["a Windows folder on Linux", "C:/Users/person"],
    ["a folder with a control character", "/home/person\u0007"]
  ])("refuses %s to start the folder chooser in before asking the host", async (_, folder) => {
    const error = await context.chooseFolderAsync({ folder }).catch((reason: unknown) => reason);

    expect([error instanceof ArgumentException, error instanceof ArgumentException ? error.parameterName : null, host.calls]).toEqual([true, "folder", []]);
  });

  it("asks for a file's path through the host with the options given, and any file without them", async () => {
    const answers = [await context.chooseFilePathAsync({ extensions: ["exe", "CMD"], folder: "/opt/tools" }), await context.chooseFilePathAsync()];

    expect(answers).toEqual(["/opt/tools/agent", "/opt/tools/agent"]);
    expect(host.calls).toEqual(["chooseFilePath {\"extensions\":[\"exe\",\"CMD\"],\"folder\":\"/opt/tools\"}", "chooseFilePath {}"]);
  });

  it.each<[string, IFilePathChoiceOptions, string]>([
    ["no extensions", { extensions: [] }, "extensions"],
    ["an extension with a dot", { extensions: [".exe"] }, "extensions"],
    ["an extension of 17 characters", { extensions: ["e".repeat(17)] }, "extensions"],
    ["33 extensions", { extensions: Array.from({ length: 33 }, (_, index) => `e${index}`) }, "extensions"],
    ["a blank folder", { folder: " " }, "folder"],
    ["a relative folder", { folder: "opt/tools" }, "folder"],
    ["a Windows folder on Linux", { folder: "C:/Tools" }, "folder"],
    ["a folder with a control character", { folder: "/opt/tools\u0007" }, "folder"]
  ])("refuses %s before asking the host", async (_, options, parameter) => {
    const error = await context.chooseFilePathAsync(options).catch((reason: unknown) => reason);

    expect([error instanceof ArgumentException, error instanceof ArgumentException ? error.parameterName : null, host.calls]).toEqual([true, parameter, []]);
  });

  it("takes a folder absolute on Windows there, from a drive, a share or the drive's root, and refuses one relative to a drive or the current folder", async () => {
    host.platform = "win32";
    const folders = ["C:/Tools", "D:\\Tools", "\\\\server\\tools", "/tools", "C:tools", "tools"];

    const answers = await Promise.all(folders.map(t => context.chooseFilePathAsync({ folder: t }).catch((reason: unknown) => reason instanceof ArgumentException ? reason.parameterName : reason)));

    expect(answers).toEqual(["/opt/tools/agent", "/opt/tools/agent", "/opt/tools/agent", "/opt/tools/agent", "folder", "folder"]);
  });

  it("asks for files through the host for its module, keeps their grants and discards only its own, once each", async () => {
    const chosen = await context.chooseFilesAsync({ multiple: true });
    const offered = await context.grantFilesAsync([new File(["notes"], "notes.txt", { type: "text/plain" }), new File(["plan"], "plan.md")], { lifetime: 60_000 });
    const none = await context.grantFilesAsync([]);
    context.discardFileGrants(["a".repeat(32), "1".repeat(32), "a".repeat(32), "f".repeat(32)]);
    context.discardFileGrants(["a".repeat(32), "f".repeat(32)]);

    expect([chosen.files.map(t => t.name), offered.files.map(t => `${t.name} ${t.mediaType} ${t.size}`), none]).toEqual([
      ["report.pdf"], ["notes.txt text/plain 5", "plan.md  4"], IssuedFileGrants.none
    ]);
    expect(host.calls).toEqual([
      "chooseFiles notes {\"multiple\":true}",
      "grantFiles notes notes.txt,plan.md {\"lifetime\":60000}",
      "discardFileGrants a,1"
    ]);
  });

  it("turns a shared file's grant into its address and holds the share until it discards it, once", () => {
    const address = context.fileAddressOf("c".repeat(32));
    context.discardFileGrants(["c".repeat(32)]);
    context.discardFileGrants(["c".repeat(32)]);

    expect(address).toBe(`desktop-file://${"c".repeat(32)}/`);
    expect(host.calls).toEqual(["discardFileGrants c"]);
  });

  it("ends its shares when withdrawn, and a share it is given after at once", () => {
    context.fileAddressOf("c".repeat(32));
    context.withdraw();
    const late = context.fileAddressOf("d".repeat(32));

    expect(late).toBe(`desktop-file://${"d".repeat(32)}/`);
    expect(host.calls.filter(t => t.startsWith("discardFileGrants"))).toEqual(["discardFileGrants c", "discardFileGrants d"]);
  });

  it.each<[string, string]>([
    ["nothing", String.empty],
    ["capital letters", "C".repeat(32)],
    ["31 digits", "c".repeat(31)],
    ["a path", `${"c".repeat(31)}/`],
    ["another address", `desktop-file://${"c".repeat(32)}/`]
  ])("refuses %s as a shared file's grant", (_, grant) => {
    expect(() => context.fileAddressOf(grant)).toThrow(ArgumentException);
    expect(host.calls).toEqual([]);
  });

  it("discards the grants it keeps when withdrawn and those that arrive after", async () => {
    let answer: (issued: IssuedFileGrants) => void = () => undefined;
    await context.grantFilesAsync([new File(["notes"], "notes.txt")]);
    host.fileAnswer = new Promise(resolve => answer = resolve);
    const choosing = context.chooseFilesAsync();

    context.withdraw();
    answer(new IssuedFileGrants([new IssuedFileGrant("b".repeat(32), "late.txt", "text/plain", 1)], []));

    expect(await choosing).toBe(IssuedFileGrants.none);
    expect(host.calls.filter(t => t.startsWith("discardFileGrants"))).toEqual(["discardFileGrants 1", "discardFileGrants b"]);
  });

  it.each<[string, number]>([["no time", 0], ["a part of a millisecond", 1.5], ["more than ten minutes", 600_001]])(
    "refuses a grant's lifetime of %s",
    async (_, lifetime) => {
      await expect(context.chooseFilesAsync({ lifetime })).rejects.toThrowError(ArgumentOutOfRangeException);
      await expect(context.grantFilesAsync([], { lifetime })).rejects.toThrowError("A file grant's lifetime is a whole number of milliseconds from 1 to 600 000.");
      expect(host.calls).toEqual([]);
    });

  it("refuses more than 256 files at once", async () => {
    const files = Array.from({ length: 257 }, () => new File([], "empty.txt"));

    await expect(context.grantFilesAsync(files)).rejects.toThrowError("A window part offers at most 256 files at once.");
    expect(host.calls).toEqual([]);
  });

  it("saves a file through the host", async () => {
    expect(await context.saveFileAsync("note.txt", new Uint8Array([1, 2, 3]))).toBe(FileSaveOutcome.Saved);
    expect(host.calls).toEqual(["saveFile note.txt 3"]);
  });

  it("calls its own module's and its dependencies' methods and refuses others", async () => {
    expect(await context.requestAsync("notes.read", { id: 1 })).toEqual({ method: "notes.read", payload: { id: 1 } });
    expect(await context.requestAsync("tasks.list", null)).toEqual({ method: "tasks.list", payload: null });
    await expect(context.requestAsync("clock.time", null)).rejects.toThrowError(WindowPartAccessException);
    await expect(context.requestAsync("desktop.stop", null)).rejects.toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["request notes.read", "request tasks.list"]);
  });

  it("gives the host a request's signal", async () => {
    const signal = new AbortController().signal;

    await context.requestAsync("notes.read", null, signal);
    await context.requestAsync("notes.read", null);

    expect(host.requestSignals).toEqual([signal, undefined]);
    expect(host.requestSignals[0]).toBe(signal);
  });

  it("gives a part the host's own promise of a request, so a signal that aborts before the part has the answer still cancels it", () => {
    const request = Promise.resolve<JsonValue>(null);
    vi.spyOn(host, "requestAsync").mockReturnValue(request);

    expect(context.requestAsync("notes.read", null)).toBe(request);
  });

  it("sends its own module's secrets to Noldova Desktop's methods, which its requests may not call, and refuses a dependency's", async () => {
    await context.secrets.saveAsync("notes.syncToken", "s3cret");

    await expect(context.secrets.saveAsync("tasks.token", "s3cret")).rejects.toThrowError(WindowPartAccessException);
    await expect(context.requestAsync("desktop.saveSecret", { name: "notes.syncToken", value: "s3cret" })).rejects.toThrowError(WindowPartAccessException);
    expect(host.calls).toEqual(["request desktop.saveSecret"]);
  });

  it("hears only the event it listens for, from its module or a dependency, until it stops listening", () => {
    const heard: JsonValue[] = [];
    const stop = context.onEvent("tasks.changed", t => heard.push(t));

    host.publish("tasks.changed", 1);
    host.publish("notes.changed", 2);
    stop();
    host.publish("tasks.changed", 3);

    expect(heard).toEqual([1]);
    expect(() => context.onEvent("clock.ticked", () => undefined)).toThrowError(WindowPartAccessException);
  });

  it("hands the host each icon name it is given, by its module, so the host can log a name the kit doesn't know", () => {
    context.registerView(instanceView());
    context.registerCommand(new CommandContribution("notes.newNote", "New note", "edit_note", null, () => Promise.resolve(null)));
    context.registerSearchSource(new SearchSourceContribution("notes.notes", "Notes", "notes", "Notes", null, "unknown_search", () => Promise.resolve([]), () => Promise.resolve(new SearchAnswer([]))));
    const share = context.registerTopBarAction(new TopBarActionContribution("notes.share", new TopBarActionState("unknown_share", "Share", "tasks.share")));
    share.update(new TopBarActionState("unknown_shared", "Shared", "tasks.share"));
    context.provideMenuGroup("notes.recent", () => [new MenuRowContribution("notes.newNote", {}, "New", "unknown_row")]);
    host.providers.get("notes.recent")?.({});
    context.openDocument("notes.note", "1", "Note 1", { imageGlyph: "unknown_image", status: { glyph: "unknown_status", description: "Gone" }, marker: { glyph: "unknown_marker", label: "From" } });
    context.updateDocument("notes.note", "1", { title: "Note one" });
    context.updateDocument("notes.note", "1", { imageGlyph: "unknown_glyph" });
    context.openView("notes.list", "1", "Inbox", { icon: "unknown_view" });
    context.updateView("notes.list", "1", { icon: "unknown_icon" });

    expect(host.icons).toEqual(["notes sticky_note_2", "notes edit_note", "notes unknown_search", "notes unknown_share", "notes unknown_shared", "notes unknown_row",
      "notes unknown_image", "notes unknown_status", "notes unknown_marker", "notes unknown_glyph", "notes -", "notes -", "notes unknown_view", "notes unknown_icon"]);
  });

  it("refuses a blank icon for an instance of its view, as for its other icons", () => {
    context.registerView(instanceView());
    const noted = [...host.icons];

    expect(() => context.openView("notes.list", "1", "Inbox", { icon: " " })).toThrowError(ArgumentException);
    expect(() => context.updateView("notes.list", "1", { icon: String.empty })).toThrowError(ArgumentException);
    expect([host.calls.filter(t => t.startsWith("openView") || t.startsWith("updateView")), host.icons]).toEqual([[], noted]);
  });

  it("supplies the rows of its own dynamic groups, keeps only the commands it may run and stops supplying them when withdrawn", () => {
    const withdraw = context.provideMenuGroup("notes.recent", t => [new MenuRowContribution("notes.newNote", t, "New", "note_add"), new MenuRowContribution("tasks.show"), new MenuRowContribution("other.show")]);
    const items = host.providers.get("notes.recent")?.({ tab: "a" }) ?? [];

    expect(items.map(t => [t.command, t.commandArguments, t.label, t.icon])).toEqual([["notes.newNote", { tab: "a" }, "New", "note_add"], ["tasks.show", {}, null, null]]);
    withdraw();
    expect(host.providers.has("notes.recent")).toBe(false);
    context.provideMenuGroup("notes.recent", () => []);
    context.withdraw();
    expect(host.providers.has("notes.recent")).toBe(false);
  });

  it("supplies the notes of its own dynamic groups in their order among the rows, also alone", () => {
    context.provideMenuGroup("notes.recent", t => "tab" in t
      ? [new MenuNoteContribution("Older ones are in the list"), new MenuRowContribution("notes.newNote"), new MenuRowContribution("other.show")]
      : [new MenuNoteContribution("No notes yet")]);
    const beside = host.providers.get("notes.recent")?.({ tab: "a" });
    const alone = host.providers.get("notes.recent")?.({});

    expect(beside?.map(t => [t.command, t.note])).toEqual([[null, "Older ones are in the list"], ["notes.newNote", null]]);
    expect(alone?.map(t => [t.command, t.note])).toEqual([[null, "No notes yet"]]);
  });

  it("takes a copy of a note or a row as the note or row it was, and still keeps out a copied row of another module", () => {
    const note = new MenuNoteContribution("No older entries");
    const rows = [new MenuRowContribution("notes.newNote"), new MenuRowContribution("other.show")];
    context.provideMenuGroup("notes.recent", () => [{ ...note }, ...rows.map(t => ({ ...t }))]);

    expect(host.providers.get("notes.recent")?.({}).map(t => [t.command, t.note])).toEqual([[null, "No older entries"], ["notes.newNote", null]]);
  });

  it("refuses a copied note without a text", () => {
    context.provideMenuGroup("notes.recent", () => [{ text: " " }]);

    expect(() => host.providers.get("notes.recent")?.({})).toThrowError(ArgumentException);
  });

  it("supplies the count of its own menu place, given the menu's context, and stops supplying it when withdrawn", () => {
    const withdraw = context.provideMenuCount("notes.recentMenu", t => `${String(t["tabGroup"])} notes`);
    const count = host.countProviders.get("notes.recentMenu")?.({ tabGroup: 2 });

    withdraw();
    const kept = host.countProviders.has("notes.recentMenu");
    context.provideMenuCount("notes.recentMenu", () => null);
    context.withdraw();

    expect([count, kept, host.countProviders.has("notes.recentMenu")]).toEqual(["2 notes", false, false]);
  });

  it("refuses to supply the count of another module's place and of a place that it does not declare", () => {
    expect(() => context.provideMenuCount("tasks.recentMenu", () => null)).toThrowError(WindowPartAccessException);
    expect(() => context.provideMenuCount("notes.gone", () => null)).toThrowError(WindowPartAccessException);
  });

  it("refuses to supply another module's group and a group that it does not declare as dynamic", () => {
    expect(() => context.provideMenuGroup("tasks.recent", () => [])).toThrowError(WindowPartAccessException);
    expect(() => context.provideMenuGroup("notes.sorting", () => [])).toThrowError(WindowPartAccessException);
  });

  it("supplies and refreshes the options of its own dynamic choice settings and stops supplying them when withdrawn", () => {
    const provider = (): readonly SettingOption[] => [new SettingOption(String.empty, "Provider default")];

    const stop = context.provideSettingOptions("notes.model", provider);
    context.refreshSettingOptions("notes.model");

    expect(host.optionProviders.get("notes.model")).toBe(provider);
    expect(host.calls).toEqual(["refresh notes.model"]);
    stop();
    expect(host.optionProviders.has("notes.model")).toBe(false);
    context.provideSettingOptions("notes.model", provider);
    context.withdraw();
    expect(host.optionProviders.has("notes.model")).toBe(false);
  });

  it("refuses to supply or refresh another module's setting and a setting that is not a dynamic choice", () => {
    host.dynamicSettings.add("tasks.model");

    for (const setting of ["tasks.model", "notes.wrapLines"]) {
      expect(() => context.provideSettingOptions(setting, () => [])).toThrowError(WindowPartAccessException);
      expect(() => context.refreshSettingOptions(setting)).toThrowError(WindowPartAccessException);
    }
    expect(host.optionProviders.size).toBe(0);
    expect(host.calls).toEqual([]);
  });

  it("supplies a check of its own checked text setting, logs a check that throws without the value, and stops supplying it when withdrawn", () => {
    const stop = context.provideSettingCheck("notes.sites", t => t.includes(" ") ? "Enter hosts only." : null);
    const check = host.checks.get("notes.sites");

    expect([check?.("github.com"), check?.("git hub.com")]).toEqual([null, "Enter hosts only."]);
    stop();
    expect(host.checks.has("notes.sites")).toBe(false);
    context.provideSettingCheck("notes.sites", () => {
      throw new TypeError("secret.example");
    });
    expect(host.checks.get("notes.sites")?.("secret.example")).toBeNull();
    context.provideSettingCheck("notes.sites", value => {
      throw `The entry ${value} has no host.`;
    });
    expect(host.checks.get("notes.sites")?.("secret.example")).toBeNull();
    expect(host.calls).toEqual([
      "log notes The check of the setting notes.sites failed, so Settings accepted its value unchecked: TypeError.",
      "log notes The check of the setting notes.sites failed, so Settings accepted its value unchecked: string."
    ]);
    context.withdraw();
    expect(host.checks.has("notes.sites")).toBe(false);
  });

  it("refuses to supply a check for another module's setting and a setting that is not a checked text", () => {
    host.checkedSettings.add("tasks.sites");

    for (const setting of ["tasks.sites", "notes.wrapLines"])
      expect(() => context.provideSettingCheck(setting, () => null)).toThrowError(WindowPartAccessException);
    expect(host.checks.size).toBe(0);
  });

  it("sets and removes the line of its own declared settings only, and removes what it set when withdrawn", () => {
    context.setSettingNote("notes.sync", "Last synced at noon.");
    context.setSettingNote("notes.sync", null);
    context.setSettingNote("notes.sync", "Last synced at one.", new SettingNoteAction("Sync now", "notes.syncNow"));

    expect(() => context.setSettingNote("tasks.sync", null)).toThrowError(WindowPartAccessException);
    expect(() => context.setSettingNote("notes.other", null)).toThrowError("The module notes does not declare the setting notes.other.");
    context.withdraw();
    context.withdraw();
    expect(host.calls.filter(t => t.startsWith("note "))).toEqual(["note notes.sync Last synced at noon.", "note notes.sync none", "note notes.sync Last synced at one. Sync now notes.syncNow",
      "note notes.sync none"]);
  });

  it("sets and clears a badge on its own declared views only, and clears what it set when withdrawn", () => {
    context.setViewBadge("notes.list", new ViewBadge(3, "3 unread"));
    context.setViewBadge("notes.list", null);
    context.setViewBadge("notes.list", new ViewBadge(null, "Changed"));

    expect(() => context.setViewBadge("tasks.list", null)).toThrowError(WindowPartAccessException);
    expect(() => context.setViewBadge("notes.outline", null)).toThrowError("The module notes does not declare the view notes.outline.");
    context.withdraw();
    context.withdraw();
    expect(host.calls).toEqual(["badge notes.list 3 3 unread", "badge notes.list dot none", "badge notes.list dot Changed", "badge notes.list dot none", "refresh", "refresh"]);
  });

  it("marks its own declared views' and documents' tabs as working until every mark on a tab is cleared, and clears the rest when withdrawn", () => {
    const list = context.markWorking("notes.list");
    const first = context.markWorking("notes.note", "1");
    const second = context.markWorking("notes.note", "1");
    context.markWorking("notes.note", "2");
    first();
    first();
    list();
    const before = [...host.calls];
    second();
    const late = context.markWorking("notes.list");
    context.withdraw();
    late();

    expect(() => context.markWorking("tasks.list")).toThrowError(WindowPartAccessException);
    expect(() => context.markWorking("notes.outline")).toThrowError("The module notes does not declare the view or document notes.outline.");
    expect(() => context.markWorking("notes.note", String.empty)).toThrowError(ArgumentException);
    expect(before).toEqual(["working view/notes.list true", "working document/notes.note/1 true", "working document/notes.note/2 true", "working view/notes.list false"]);
    expect(host.calls.slice(before.length)).toEqual([
      "working document/notes.note/1 false", "working view/notes.list true", "working document/notes.note/2 false", "working view/notes.list false", "refresh"
    ]);
  });

  it("marks its own declared views' and documents' tabs as waiting until every mark on a tab is cleared, apart from working, and clears both when withdrawn", () => {
    const list = context.markWaiting("notes.list");
    const first = context.markWaiting("notes.note", "1");
    const second = context.markWaiting("notes.note", "1");
    const working = context.markWorking("notes.note", "1");
    first();
    list();
    list();
    const before = [...host.calls];
    second();
    working();
    const late = context.markWaiting("notes.list");
    context.markWorking("notes.list");
    context.withdraw();
    late();

    expect(() => context.markWaiting("tasks.list")).toThrowError(WindowPartAccessException);
    expect(() => context.markWaiting("notes.outline")).toThrowError("The module notes does not declare the view or document notes.outline.");
    expect(() => context.markWaiting("notes.note", String.empty)).toThrowError(ArgumentException);
    expect(before).toEqual(["waiting view/notes.list true", "waiting document/notes.note/1 true", "working document/notes.note/1 true", "waiting view/notes.list false"]);
    expect(host.calls.slice(before.length)).toEqual([
      "waiting document/notes.note/1 false", "working document/notes.note/1 false", "waiting view/notes.list true", "working view/notes.list true",
      "working view/notes.list false", "waiting view/notes.list false", "refresh"
    ]);
  });

  it("notes its own declared views' and documents' tabs with the latest note still set, and clears them when withdrawn", () => {
    const first = context.markNote("notes.note", "for you, no rush", "1");
    const second = context.markNote("notes.note", "two for you", "1");
    const third = context.markNote("notes.note", "three for you", "1");
    second();
    third();
    third();
    first();
    const before = [...host.calls];
    const late = context.markNote("notes.list", "for you, no rush");
    context.withdraw();
    late();

    expect(() => context.markNote("tasks.list", "for you")).toThrowError(WindowPartAccessException);
    expect(() => context.markNote("notes.outline", "for you")).toThrowError("The module notes does not declare the view or document notes.outline.");
    expect(() => context.markNote("notes.note", "for you", String.empty)).toThrowError(ArgumentException);
    expect(() => context.markNote("notes.note", " ", "1")).toThrowError(ArgumentException);
    expect(before).toEqual([
      "note document/notes.note/1 for you, no rush", "note document/notes.note/1 two for you", "note document/notes.note/1 three for you",
      "note document/notes.note/1 three for you", "note document/notes.note/1 for you, no rush", "note document/notes.note/1 none"
    ]);
    expect(host.calls.slice(before.length)).toEqual(["note view/notes.list for you, no rush", "note view/notes.list none", "refresh"]);
  });

  it("keeps one instance's waiting mark when another instance of the same document clears its own", () => {
    const first = context.markWaiting("notes.note", "1");
    const second = context.markWaiting("notes.note", "2");
    second();
    const kept = [...host.calls];
    first();

    expect(kept).toEqual(["waiting document/notes.note/1 true", "waiting document/notes.note/2 true", "waiting document/notes.note/2 false"]);
    expect(host.calls.slice(kept.length)).toEqual(["waiting document/notes.note/1 false"]);
  });

  it("keeps a tab that its part's next context marks working when a mark from before the withdraw is cleared", () => {
    const old = context.markWorking("notes.note", "1");
    context.withdraw();
    const next = new WindowPartContext(new WindowPartSource("notes", [], [], ["notes.note"], [], [], [], [], () => Promise.reject<IWindowPart>(new Error("unused"))), host);
    const current = next.markWorking("notes.note", "1");
    old();
    const before = [...host.calls];
    current();

    expect(before).toEqual(["working document/notes.note/1 true", "working document/notes.note/1 false", "refresh", "working document/notes.note/1 true"]);
    expect(host.calls.slice(before.length)).toEqual(["working document/notes.note/1 false"]);
  });

  it.each<[string, (part: WindowPartContext) => () => void]>([
    ["registerUnsavedText", t => t.registerUnsavedText()],
    ["registerCloseCheck", t => t.registerCloseCheck("notes.note", () => Promise.resolve(true))],
    ["registerSelectionSource", t => t.registerSelectionSource(document.createElement("div"), { hasSelection: () => true, readSelection: () => "total 8" })],
    ["provideUndo", t => t.provideUndo({ canUndo: () => true, undoAsync: () => Promise.resolve() })],
    ["registerPathOpener", t => t.registerPathOpener(() => undefined)],
    ["provideMenuGroup", t => t.provideMenuGroup("notes.recent", () => [])],
    ["provideMenuCount", t => t.provideMenuCount("notes.recentMenu", () => null)],
    ["provideSettingOptions", t => t.provideSettingOptions("notes.model", () => [])],
    ["provideSettingCheck", t => t.provideSettingCheck("notes.sites", () => null)],
    ["growViewDock", t => t.growViewDock("notes.list", 20, "1")],
    ["requestTranslucentWindow", t => t.requestTranslucentWindow()],
    ["showViewAccentEdge", t => t.showViewAccentEdge("notes.list", [AccentEdgeSide.Top], "1")],
    ["showDocumentAccentEdge", t => t.showDocumentAccentEdge("notes.note", "1", [AccentEdgeSide.Top])],
    ["registerInAppBrowser", t => t.registerInAppBrowser({ placeFor: () => LinkPlace.InApp, openAsync: () => Promise.resolve() })],
    ["onViewClosed", t => t.onViewClosed("notes.list", () => undefined)],
    ["onPlaceShown", t => t.onPlaceShown("notes.list", () => undefined)],
    ["onDocumentClosed", t => t.onDocumentClosed("notes.note", () => undefined)],
    ["onTabRenamed", t => t.onTabRenamed("notes.note", () => undefined)],
    ["onEvent", t => t.onEvent("tasks.changed", () => undefined)],
    ["onSettingChanged", t => t.onSettingChanged("tasks.size", () => undefined)]
  ])("lets go of what %s registered once its part ends it, ends it once, and ends at the withdrawal only what is left", async (_, register) => {
    const stops = new HeldStopsFixture();
    const part = new WindowPartContext(new WindowPartSource("notes", ["tasks"], ["notes.list"], ["notes.note"], [], [], [], [],
      () => Promise.reject<IWindowPart>(new Error("unused"))), new Proxy(host, stops));
    part.registerView(instanceView());
    part.registerDocument(new DocumentContribution("notes.note", load, undefined, { isRenamable: true }));

    stops.registerAndStopTwice(part, register);
    const ended = [await stops.countHeldAsync(), stops.stopped];
    const stop = register(part);
    const registered = [await stops.countHeldAsync(), stops.stopped];
    part.withdraw();
    stop();

    expect([ended, registered, stops.stopped]).toEqual([[0, 1], [1, 1], 2]);
  });

  it("lets go of a dependency listener once its part stops it, and of the ones left once withdrawn", async () => {
    const stops = new HeldStopsFixture();

    stops.registerAndStopTwice(context, t => t.onDependencyChanged(stops.follow(() => undefined)));
    const stopped = await stops.countHeldAsync();
    context.onDependencyChanged(stops.follow(() => undefined));
    const registered = await stops.countHeldAsync();
    context.withdraw();

    expect([stopped, registered, await stops.countHeldAsync()]).toEqual([0, 1, 0]);
  });

  it("ends each of two registrations of the same listener apart", () => {
    const heard: JsonValue[] = [];
    const listener = (payload: JsonValue): void => {
      heard.push(payload);
    };
    const stop = context.onEvent("notes.changed", listener);
    context.onEvent("notes.changed", listener);

    stop();
    stop();
    host.publish("notes.changed", 1);

    expect([heard, host.listeners.size]).toEqual([[1], 1]);
  });

  it("says whether unsaved text was saved or only left behind as the part is withdrawn, and reaches its own module's kept texts", async () => {
    const releaseSaved = context.registerUnsavedText(() => new KeptText("plan", "Your plan", "Ship it."));
    releaseSaved();
    releaseSaved();
    context.registerUnsavedText();
    const kept = await context.readKeptTextsAsync();
    await context.forgetKeptTextAsync("plan");
    context.withdraw();

    expect(kept.map(t => t.text)).toEqual(["Kept for notes"]);
    expect(host.calls.filter(t => /text|unsaved|released|left/.test(t))).toEqual(["unsaved notes Ship it.", "released", "unsaved notes unread", "forget text notes plan", "left"]);
  });

  it("leaves unsaved text on the device that a view releases while its part goes away", () => {
    const release = context.registerUnsavedText(() => new KeptText("plan", "Your plan", "Ship it."));

    context.leave();
    release();

    expect(host.calls.filter(t => /unsaved|released|left/.test(t))).toEqual(["unsaved notes Ship it.", "left"]);
  });

  it("doesn't end again, when withdrawn, a registration whose end failed", () => {
    vi.spyOn(host, "registerSelectionSource").mockReturnValue(() => {
      throw new Error("The selection source is gone.");
    });
    const stop = context.registerSelectionSource(document.createElement("div"), { hasSelection: () => true, readSelection: () => "total 8" });

    expect(stop).toThrowError("The selection source is gone.");
    expect(() => context.withdraw()).not.toThrow();
  });

  it.each<[string, (part: WindowPartContext) => unknown, (part: WindowPartContext) => number]>([
    ["registerView", t => t.registerView(view("notes.list")), t => t.views.length],
    ["registerDocument", t => t.registerDocument(new DocumentContribution("notes.note", load)), t => t.documents.length],
    ["registerPlaceholder", t => t.registerPlaceholder(new PlaceholderContribution("notes.start", load)), t => t.placeholders.length],
    ["registerSettingsPage", t => t.registerSettingsPage(new SettingsPageContribution("notes.sync", load)), t => t.settingsPages.length],
    ["registerCommand", t => t.registerCommand(new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null))), t => t.commands.length],
    ["registerSearchSource", t => t.registerSearchSource(searchSource("notes.notes")), t => t.searchSources.length],
    ["registerStatusBarItem", t => t.registerStatusBarItem(new StatusBarItemContribution("notes.count", StatusBarSide.Left, new StatusBarItemState("2 notes"))), t => t.statusBarItems.length],
    ["registerTopBarAction", t => t.registerTopBarAction(new TopBarActionContribution("notes.compose", new TopBarActionState("note_add", "New note", "notes.newNote"))),
      t => t.topBarActions.length],
    ["registerSave", t => t.registerSave(() => Promise.resolve()), t => t.saves.length],
    ["registerUnsavedText", t => t.registerUnsavedText(), () => host.calls.length],
    ["registerCloseCheck", t => t.registerCloseCheck("notes.note", () => Promise.resolve(true)), () => host.closeChecks.size],
    ["registerSelectionSource", t => t.registerSelectionSource(document.createElement("div"), { hasSelection: () => true, readSelection: () => "total 8" }),
      () => host.selectionSources.size],
    ["provideUndo", t => t.provideUndo({ canUndo: () => true, undoAsync: () => Promise.resolve() }), () => host.undoProviders.length],
    ["registerPathOpener", t => t.registerPathOpener(() => undefined), () => host.pathOpeners.length],
    ["provideMenuGroup", t => t.provideMenuGroup("notes.recent", () => []), () => host.providers.size],
    ["provideMenuCount", t => t.provideMenuCount("notes.recentMenu", () => null), () => host.countProviders.size],
    ["provideSettingOptions", t => t.provideSettingOptions("notes.model", () => []), () => host.optionProviders.size],
    ["provideSettingCheck", t => t.provideSettingCheck("notes.sites", () => null), () => host.checks.size],
    ["setSettingNote", t => t.setSettingNote("notes.sync", "Last synced at noon."), () => 0],
    ["setViewBadge", t => t.setViewBadge("notes.list", new ViewBadge(3, "3 unread")), () => 0],
    ["markWorking", t => t.markWorking("notes.note", "1"), () => 0],
    ["markWaiting", t => t.markWaiting("notes.note", "1"), () => 0],
    ["markNote", t => t.markNote("notes.note", "for you, no rush", "1"), () => 0],
    ["onViewClosed", t => t.onViewClosed("notes.list", () => undefined), () => host.viewListeners.size],
    ["onPlaceShown", t => t.onPlaceShown("notes.list", () => undefined), () => host.placeListeners.size],
    ["onDocumentClosed", t => t.onDocumentClosed("notes.note", () => undefined), () => host.documentListeners.size],
    ["onTabRenamed", t => t.onTabRenamed("notes.note", () => undefined), () => host.renameListeners.size],
    ["onEvent", t => t.onEvent("tasks.changed", () => undefined), () => host.listeners.size],
    ["onSettingChanged", t => t.onSettingChanged("tasks.size", () => undefined), () => host.settingListeners.size],
    ["onDependencyChanged", t => t.onDependencyChanged(() => {
      throw new Error("heard");
    }), t => {
      const failures: unknown[] = [];
      t.announceDependency("clock", true, u => failures.push(u));
      return failures.length;
    }]
  ])("ignores %s once withdrawn, so the window holds nothing for it and its remover does nothing", (_, register, count) => {
    const part = new WindowPartContext(new WindowPartSource("notes", ["tasks"], ["notes.list"], ["notes.note"], ["notes.newNote"], ["notes.count"], ["notes.compose"], ["notes.saved"],
      () => Promise.reject<IWindowPart>(new Error("unused")), ["notes.start"], [], [{ name: "notes.sync", title: "Sync" }]), host);
    part.registerView(instanceView());
    part.withdraw();
    host.calls.length = 0;

    const registered = register(part);
    const held = count(part);
    if (Object.isFunction(registered))
      registered();

    expect([held, host.calls]).toEqual([0, []]);
  });

  describe("once withdrawn", () => {
    let part: WindowPartContext;

    beforeEach(() => {
      part = new WindowPartContext(new WindowPartSource("notes", ["tasks"], ["notes.list", "notes.panel"], ["notes.note"], [], [], [], [],
        () => Promise.reject<IWindowPart>(new Error("unused"))), host);
      part.registerView(instanceView());
      part.registerView(view("notes.panel"));
      part.withdraw();
      host.calls.length = 0;
    });

    it.each<[string, (withdrawn: WindowPartContext) => unknown]>([
      ["openDocument", t => t.openDocument("notes.note", "1", "Note 1", { preview: true })],
      ["keepDocument", t => t.keepDocument("notes.note", "1")],
      ["prepareDocument", t => t.prepareDocument("notes.note", "1")],
      ["closeDocument", t => t.closeDocument("notes.note", "1")],
      ["updateDocument", t => t.updateDocument("notes.note", "1", { title: "Note 2" })],
      ["openView", t => t.openView("notes.list", "1", "Shell 1")],
      ["updateView", t => t.updateView("notes.list", "1", { title: "Shell 2" })],
      ["closeView", t => t.closeView("notes.list", "1")],
      ["returnView", t => t.returnView("notes.list", "1")],
      ["showView", t => t.showView("notes.panel")],
      ["recordPlace", t => t.recordPlace("notes.panel", "note-1")],
      ["forgetPlace with an instance", t => t.forgetPlace("notes.list", "/home", "1")],
      ["hideViewDock", t => t.hideViewDock("notes.panel")],
      ["hideViewDock with an instance", t => t.hideViewDock("notes.list", "1")],
      ["growViewDock and its release", t => t.growViewDock("notes.list", 20, "1")()],
      ["showViewAccentEdge and its end", t => t.showViewAccentEdge("notes.list", [AccentEdgeSide.Top], "1")()],
      ["showDocumentAccentEdge and its end", t => t.showDocumentAccentEdge("notes.note", "1", [AccentEdgeSide.Top])()],
      ["showInDialogAsync", t => t.showInDialogAsync("tasks.board", { title: "Board" })],
      ["openLinkAsync", t => t.openLinkAsync("https://example.com/help")],
      ["showLinkMenu", t => t.showLinkMenu("https://example.com/help", new MouseEvent("contextmenu"))],
      ["registerInAppBrowser and its release", t => t.registerInAppBrowser({ placeFor: () => LinkPlace.InApp, openAsync: () => Promise.resolve() })()],
      ["closeWindowAsync", t => t.closeWindowAsync()],
      ["showInFolderAsync", t => t.showInFolderAsync("/home/person/notes/note.txt")],
      ["openFileAsync", t => t.openFileAsync("/home/person/notes/note.txt")]
    ])("does nothing for %s", async (_, call) => {
      await call(part);

      expect(host.calls).toEqual([]);
    });

    it("shows no system dialog: the folder chooser answers no folder and the save dialog answers cancelled", async () => {
      const answers = [await part.chooseFolderAsync(), await part.saveFileAsync("note.txt", new Uint8Array([1, 2, 3]))];

      expect([answers, host.calls]).toEqual([[null, FileSaveOutcome.Cancelled], []]);
    });

    it("shows no file chooser and answers no path, still refusing options a live context refuses", async () => {
      const answer = await part.chooseFilePathAsync({ extensions: ["exe"], folder: "/opt/tools" });

      expect([answer, host.calls]).toEqual([null, []]);
      await expect(part.chooseFilePathAsync({ extensions: [".exe"] })).rejects.toThrowError(ArgumentException);
    });

    it("grants no file and discards nothing", async () => {
      const answers = [await part.chooseFilesAsync(), await part.grantFilesAsync([new File(["notes"], "notes.txt")])];
      part.discardFileGrants(["a".repeat(32)]);

      expect([answers, host.calls]).toEqual([[IssuedFileGrants.none, IssuedFileGrants.none], []]);
      await expect(part.chooseFilesAsync({ lifetime: 0 })).rejects.toThrowError(ArgumentOutOfRangeException);
    });

    it("still refuses the names and values a live context refuses", async () => {
      expect(() => part.onViewClosed("notes.panel", () => undefined)).toThrowError("The module notes does not declare the view with instances notes.panel.");
      expect(() => part.onViewClosed("notes.outline", () => undefined)).toThrowError(WindowPartAccessException);
      expect(() => part.showView("notes.list")).toThrowError(WindowPartAccessException);
      expect(() => part.openView("notes.list", " ", "Shell")).toThrowError(ArgumentException);
      expect(() => part.openDocument("tasks.note", "1", "Task")).toThrowError(WindowPartAccessException);
      expect(() => part.updateDocument("notes.note", "1", { title: " " })).toThrowError(ArgumentException);
      await expect(part.showInDialogAsync("clock.face")).rejects.toThrowError(WindowPartAccessException);
      expect(host.calls).toEqual([]);
    });
  });

  it("posts nothing once withdrawn, and its handle dismisses nothing", async () => {
    context.withdraw();
    host.calls.length = 0;

    const handle = await context.postNotificationAsync(notification("notes.saved", "Saved", null));
    handle.dismiss();

    expect([handle.id, host.calls]).toEqual([String.empty, []]);
  });

  it("dismisses a notification the window posts after its part is withdrawn, and its handle does not dismiss it again", async () => {
    const posting = context.postNotificationAsync(notification("notes.saved", "Saved", null));
    context.withdraw();

    const handle = await posting;
    handle.dismiss();

    expect([handle.id, host.calls]).toEqual(["1", ["post Saved", "refresh", "dismiss 1 1"]]);
  });

  it("shows its declared notifications for the moment, and closes each once: by its function or when withdrawn", () => {
    const closeFirst = context.showMomentaryNotification(notification("notes.saved", "Saved", "tasks.show"));
    const closeSecond = context.showMomentaryNotification(notification("notes.saved", "Saved again", "notes.newNote"));
    closeFirst();
    closeFirst();
    context.withdraw();
    closeSecond();
    context.showMomentaryNotification(notification("notes.saved", "Too late", null))();

    expect(host.calls).toEqual(["show Saved", "show Saved again", "close Saved", "close Saved again", "refresh"]);
  });

  it("refuses to show for the moment a notification of another module, an undeclared kind or another module's command", () => {
    expect(() => context.showMomentaryNotification(notification("tasks.due", "Due", null))).toThrowError(WindowPartAccessException);
    expect(() => context.showMomentaryNotification(notification("notes.deleted", "Deleted", null)))
      .toThrowError("The module notes does not declare the notification kind notes.deleted.");
    expect(() => context.showMomentaryNotification(notification("notes.saved", "Saved", "calendar.show"))).toThrowError(WindowPartAccessException);

    expect(host.calls).toEqual([]);
  });

  it("withdraws its contributions and listeners and has the host refresh", () => {
    const heard: JsonValue[] = [];
    context.registerView(view("notes.list"));
    context.registerDocument(new DocumentContribution("notes.note", load));
    context.registerStatusBarItem(new StatusBarItemContribution("notes.count", StatusBarSide.Left, new StatusBarItemState("2 notes")));
    context.registerTopBarAction(new TopBarActionContribution("notes.compose", new TopBarActionState("note_add", "New note", "notes.newNote")));
    context.onEvent("notes.changed", t => heard.push(t));

    context.withdraw();
    host.publish("notes.changed", 1);

    expect([context.views, context.documents, context.statusBarItems, context.topBarActions, heard, host.listeners.size]).toEqual([[], [], [], [], [], 0]);
    expect(host.calls).toEqual(["refresh", "refresh", "refresh", "refresh", "refresh"]);
  });

  it("asks the host which command the window would run for a key", () => {
    const answers = ["k", "x"].map(t => context.findWindowCommand(new KeyboardEvent("keydown", { key: t, ctrlKey: true })));

    expect(answers).toEqual(["notes.find", null]);
    expect(context.findWindowCommands?.(new KeyboardEvent("keydown", { key: "k" }))).toEqual(["notes.find"]);
    expect(host.calls).toEqual(["findWindowCommand k", "findWindowCommand x", "findWindowCommands k"]);
  });

  it("reads a command's key from the host", () => {
    const key = context.keyOf("notes.find");
    host.keys.set({ label: "F6", ariaKeyShortcuts: "F6" });

    expect(key()).toEqual({ label: "F6", ariaKeyShortcuts: "F6" });
    expect(host.calls).toEqual(["keyOf notes.find"]);
  });
});
