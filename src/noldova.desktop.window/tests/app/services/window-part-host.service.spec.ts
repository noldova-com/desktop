/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ElementRef, EnvironmentInjector, ErrorHandler, type Injector, type Type, afterNextRender, effect, inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { ArgumentException } from "@noldova/context.exceptions";
import type { JsonValue } from "@noldova/context.json";
import {
  KeptText, ModuleState, type ModuleStatus, NotificationPost, NotificationSeverity, QualifiedName, type SettingOption, SettingScope, WebViewDownloadAction,
  WebViewDownloadRules, WebViewHistoryRules, WebViewPane, WebViewPermission, WebViewPermissionSetting, WebViewSitePermission
} from "@noldova/desktop.protocol";
import { FileNotOpenedException as ExportedFileNotOpenedException, FileNotShownException as ExportedFileNotShownException, TimeFormatService } from "@noldova/desktop.window";
import { LinkGesture } from "@noldova/ui.components.angular";
import { userEvent } from "vitest/browser";

import { ModulesComponent } from "../../../src/app/components/modules/modules.component";
import { SettingsComponent } from "../../../src/app/components/settings/settings.component";
import { AccentEdgeReach } from "../../../src/app/enums/accent-edge-reach";
import { AccentEdgeSide } from "../../../src/app/enums/accent-edge-side";
import { ContentPadding } from "../../../src/app/enums/content-padding";
import { DockSide } from "../../../src/app/enums/dock-side";
import { LinkPlace } from "../../../src/app/enums/link-place";
import { PanelEdge } from "../../../src/app/enums/panel-edge";
import { FileSaveOutcome } from "../../../src/app/enums/file-save-outcome";
import { CommandNotEnabledException } from "../../../src/app/exceptions/command-not-enabled.exception";
import { FileNotOpenedException } from "../../../src/app/exceptions/file-not-opened.exception";
import { FileNotShownException } from "../../../src/app/exceptions/file-not-shown.exception";
import { LinkNotOpenedException } from "../../../src/app/exceptions/link-not-opened.exception";
import { RuntimeDisconnectedException } from "../../../src/app/exceptions/runtime-disconnected.exception";
import { WebViewNotOpenedException } from "../../../src/app/exceptions/web-view-not-opened.exception";
import { WindowPartFailureException } from "../../../src/app/exceptions/window-part-failure.exception";
import { StatusBarSide } from "../../../src/app/enums/status-bar-side";
import type { IProductLayout } from "../../../src/app/interfaces/i-product-layout";
import type { IWindowPart } from "../../../src/app/interfaces/i-window-part";
import type { IWindowPartContext } from "../../../src/app/interfaces/i-window-part-context";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../src/app/models/command-contribution";
import { Confirmation } from "../../../src/app/models/confirmation";
import { DocumentContribution } from "../../../src/app/models/document-contribution";
import { PlaceholderContribution } from "../../../src/app/models/placeholder-contribution";
import { SearchAnswer } from "../../../src/app/models/search-answer";
import { SearchSourceContribution } from "../../../src/app/models/search-source-contribution";
import { SettingNoteAction } from "../../../src/app/models/setting-note-action";
import { SettingsPageContribution } from "../../../src/app/models/settings-page-contribution";
import { DocumentHeading } from "../../../src/app/models/document-heading";
import type { Bounds } from "../../../src/app/models/layout/bounds";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { SideDropTarget } from "../../../src/app/models/layout/side-drop-target";
import { SplitDropTarget } from "../../../src/app/models/layout/split-drop-target";
import type { Tab } from "../../../src/app/models/layout/tab";
import { TabDropTarget } from "../../../src/app/models/layout/tab-drop-target";
import { TabLabel } from "../../../src/app/models/layout/tab-label";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../src/app/models/layout/view-type";
import type { MenuItem } from "../../../src/app/models/menu-item";
import type { NotificationHandle } from "../../../src/app/models/notification-handle";
import { ShellDocuments } from "../../../src/app/models/shell-documents";
import { ShellViews } from "../../../src/app/models/shell-views";
import { StatusBarItemContribution } from "../../../src/app/models/status-bar-item-contribution";
import { StatusBarItemState } from "../../../src/app/models/status-bar-item-state";
import type { TopBarAction } from "../../../src/app/models/top-bar-action";
import { TopBarActionContribution } from "../../../src/app/models/top-bar-action-contribution";
import { TopBarActionState } from "../../../src/app/models/top-bar-action-state";
import { ViewBadge } from "../../../src/app/models/view-badge";
import { ViewContribution } from "../../../src/app/models/view-contribution";
import type { WindowPartContext } from "../../../src/app/models/window-part-context";
import { WindowPartSource } from "../../../src/app/models/window-part-source";
import { WindowPartTokens } from "../../../src/app/models/window-part-tokens";
import { AccentEdgeService } from "../../../src/app/services/accent-edge.service";
import { BarItemsService } from "../../../src/app/services/bar-items.service";
import { CommandService } from "../../../src/app/services/command.service";
import { ConfirmationService } from "../../../src/app/services/confirmation.service";
import { DockGrowthService } from "../../../src/app/services/dock-growth.service";
import { DocumentHistoryService } from "../../../src/app/services/document-history.service";
import { DocumentOpenerService } from "../../../src/app/services/document-opener.service";
import { EditTargetService } from "../../../src/app/services/edit-target.service";
import { LayoutStoreService } from "../../../src/app/services/layout-store.service";
import { InputHoldService } from "../../../src/app/services/input-hold.service";
import { LayoutService } from "../../../src/app/services/layout.service";
import { LinkService } from "../../../src/app/services/link.service";
import { LiveViewService } from "../../../src/app/services/live-view.service";
import { MenuService } from "../../../src/app/services/menu.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { MomentaryNotificationService } from "../../../src/app/services/momentary-notification.service";
import { SettingCheckService } from "../../../src/app/services/setting-check.service";
import { SettingNoteService } from "../../../src/app/services/setting-note.service";
import { SettingOptionsService } from "../../../src/app/services/setting-options.service";
import { TabFocusService } from "../../../src/app/services/tab-focus.service";
import { TabLabelService } from "../../../src/app/services/tab-label.service";
import { CloseCheckService } from "../../../src/app/services/close-check.service";
import { TabRenameService } from "../../../src/app/services/tab-rename.service";
import { UndoService } from "../../../src/app/services/undo.service";
import { ViewDialogService } from "../../../src/app/services/view-dialog.service";
import { SettingsService } from "../../../src/app/services/settings.service";
import { WebViewService } from "../../../src/app/services/web-view.service";
import { UnsavedTextsService } from "../../../src/app/services/unsaved-texts.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { WindowTranslucencyService } from "../../../src/app/services/window-translucency.service";
import { AccentEdgeFixture } from "../../fixtures/accent-edge.fixture";
import { AccentEdgeReadingFixture } from "../../fixtures/accent-edge-reading.fixture";
import { FailureFixture } from "../../fixtures/failure.fixture";
import { LayoutMetricsFixture } from "../../fixtures/layout-metrics.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { WindowPartFixture } from "../../fixtures/window-part.fixture";
import { DomFixture } from "../../fixtures/dom.fixture";

@Component({ selector: "nol-test-content", template: "" })
class ContentComponent {
}

@Component({ selector: "nol-test-palette", template: "" })
class PaletteComponent {
  public readonly context = inject(WindowPartTokens.context);
  public readonly padding = inject(WindowPartTokens.contentPadding);
  public readonly shown = inject(WindowPartTokens.shown);
  public readonly activeDocument = inject(WindowPartTokens.activeDocument);
}

@Component({ selector: "nol-test-saved", template: "" })
class SavedComponent {
  public readonly times = inject(TimeFormatService);
}

@Component({ template: "<input class=\"palette-field\" aria-label=\"Find\" />" })
class FocusingPaletteComponent {
  public constructor() {
    const host: HTMLElement = DomFixture.host(inject(ElementRef));
    afterNextRender(() => host.querySelector("input")?.focus());
  }
}

@Component({ selector: "nol-test-choices", template: "<button type=\"button\" class=\"choices-clear\">Clear</button><button type=\"button\" class=\"choices-cancel\">Cancel</button>" })
class ChoicesDialogComponent {
}

class EffectCase {
  public readonly name: string;
  public readonly prepareAsync: (context: IWindowPartContext, compose: TopBarAction) => Promise<(context: IWindowPartContext) => unknown>;
  public readonly change: (context: IWindowPartContext, bridge: PreloadBridgeFixture) => void;

  public constructor(
    name: string,
    prepareAsync: (context: IWindowPartContext, compose: TopBarAction) => Promise<(context: IWindowPartContext) => unknown>,
    change: (context: IWindowPartContext, bridge: PreloadBridgeFixture) => void = () => undefined) {
    this.name = name;
    this.prepareAsync = prepareAsync;
    this.change = change;
  }

  public static of(name: string, call: (context: IWindowPartContext) => unknown,
    change: (context: IWindowPartContext, bridge: PreloadBridgeFixture) => void = () => undefined): EffectCase {
    return new EffectCase(name, () => Promise.resolve(call), change);
  }

  public static swapping(name: string, provide: (context: IWindowPartContext) => () => void): EffectCase {
    return new EffectCase(name, () => {
      let release: (() => void) | null = null;
      return Promise.resolve((context: IWindowPartContext) => {
        release?.();
        release = provide(context);
      });
    });
  }

  public static all(): readonly EffectCase[] {
    const saved = new NotificationPost(QualifiedName.parse("notes.saved"), null, "Saved", null, NotificationSeverity.Success, null, [], null);
    return [
      EffectCase.of("updateDocument with a title and a breadcrumb", t => t.updateDocument("notes.note", "1", { title: "Plan", breadcrumb: ["Notes"] })),
      EffectCase.of("updateDocument with a look", t => t.updateDocument("notes.note", "1", { imageGlyph: "share", status: { glyph: "error", description: "Gone" }, marker: { glyph: "lock", label: "Locked" } })),
      EffectCase.of("openDocument", t => t.openDocument("notes.note", "2", "Note 2", { imageGlyph: "share" })),
      EffectCase.of("openDocument in the background", t => t.openDocument("notes.note", "3", "Note 3", { activate: false })),
      EffectCase.of("keepDocument", t => t.keepDocument("notes.note", "1")),
      EffectCase.of("prepareDocument", t => t.prepareDocument("notes.note", "1")),
      EffectCase.of("closeDocument", t => t.closeDocument("notes.note", "1")),
      EffectCase.of("forgetDocument", t => t.forgetDocument("notes.note", "1")),
      EffectCase.of("updateView", t => t.updateView("notes.shell", "1", { title: "Build", breadcrumb: ["Work"] })),
      EffectCase.of("openView", t => t.openView("notes.shell", "2", "Shell 2")),
      EffectCase.of("closeView", t => t.closeView("notes.shell", "1")),
      EffectCase.of("returnView", t => t.returnView("notes.shell", "1")),
      EffectCase.of("closeDialog", t => t.closeDialog("notes.note", "1")),
      EffectCase.of("setViewBadge", t => t.setViewBadge("notes.list", new ViewBadge(2, "2 new"))),
      EffectCase.of("showView", t => t.showView("notes.list")),
      EffectCase.of("hideViewDock", t => t.hideViewDock("notes.list")),
      EffectCase.of("recordPlace", t => t.recordPlace("notes.list", "inbox")),
      EffectCase.of("forgetPlace", t => t.forgetPlace("notes.list", "inbox")),
      EffectCase.of("listOpenDocumentsAsync", t => t.listOpenDocumentsAsync("notes.note"), t => t.openDocument("notes.note", "5", "Note 5")),
      EffectCase.of("readSetting", t => t.readSetting("notes.size"), (_, u) => u.publishEvent("desktop.settingsChanged", { name: "notes.size", value: 14, isSet: true })),
      EffectCase.of("onDocumentClosed", t => t.onDocumentClosed("notes.note", () => undefined)),
      EffectCase.of("onDocumentLeaving", t => t.onDocumentLeaving("notes.note", () => Promise.resolve())),
      EffectCase.of("onTabGroupClosing", t => t.onTabGroupClosing("notes.note", () => undefined)),
      EffectCase.of("openTabGroup", t => t.openTabGroup("notes.note", { name: "Trip", color: "Blue", instances: ["1"] })),
      EffectCase.of("onPlaceShown", t => t.onPlaceShown("notes.list", () => undefined)),
      EffectCase.swapping("markWorking and its disposer", t => t.markWorking("notes.note", "1")),
      EffectCase.swapping("markWaiting and its disposer", t => t.markWaiting("notes.note", "1")),
      EffectCase.swapping("markNote and its disposer", t => t.markNote("notes.note", "for you, no rush", "1")),
      EffectCase.swapping("growViewDock and its release", t => t.growViewDock("notes.list", 20)),
      EffectCase.swapping("showViewAccentEdge and its end", t => t.showViewAccentEdge("notes.list", [AccentEdgeSide.Top])),
      EffectCase.swapping("requestTranslucentWindow and its release", t => t.requestTranslucentWindow()),
      EffectCase.swapping("showDocumentAccentEdge and its end", t => t.showDocumentAccentEdge("notes.note", "1", [AccentEdgeSide.Top])),
      EffectCase.swapping("showMomentaryNotification and its close", t => t.showMomentaryNotification(saved)),
      EffectCase.swapping("provideUndo and its withdraw", t => t.provideUndo({ canUndo: () => true, undoAsync: () => Promise.resolve() })),
      EffectCase.swapping("registerCloseCheck and its withdraw", t => t.registerCloseCheck("notes.note", () => Promise.resolve(true))),
      EffectCase.swapping("registerPathOpener and its withdraw", t => t.registerPathOpener(() => undefined)),
      EffectCase.swapping("registerInAppBrowser and its unregister", t => t.registerInAppBrowser({ placeFor: () => LinkPlace.InApp, openAsync: () => Promise.resolve() })),
      new EffectCase("a top bar action's update", (_, compose) => Promise.resolve(() => compose.update(new TopBarActionState("note_add", "New note", "notes.newNote")))),
      new EffectCase("a notification's dismiss", async t => {
        const handle = await t.postNotificationAsync(saved);
        return () => handle.dismiss();
      })
    ];
  }
}

describe("WindowPartHostService", () => {
  const load = (): Promise<Type<unknown>> => Promise.resolve(ContentComponent);
  const status = (id: string, state: ModuleState = ModuleState.Active, cause: string | null = null, dependencies: readonly string[] = []): object => ({
    id, version: "0.0.1", displayName: `${id[0]?.toUpperCase()}${id.slice(1)}`, description: "Used by the tests.", dependencies, contributes: {}, state, ...(Object.isNull(cause) ? {} : { cause })
  });
  const source = (
    moduleId: string,
    part: IWindowPart | Error,
    dependencies: readonly string[] = [],
    views: readonly string[] = [`${moduleId}.list`],
    commands: readonly string[] = [],
    statusBarItems: readonly string[] = [],
    topBarActions: readonly string[] = [],
    notifications: readonly string[] = [],
    documents: readonly string[] = [`${moduleId}.note`]): WindowPartSource =>
    new WindowPartSource(moduleId, dependencies, views, documents, commands, statusBarItems, topBarActions, notifications,
      () => part instanceof Error ? Promise.reject(part) : Promise.resolve(part));
  const notesPart = (log: string[]): WindowPartFixture => new WindowPartFixture("notes", log, t => {
    t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
    t.registerDocument(new DocumentContribution("notes.note", load, undefined, { tabRowPlace: "notes.tabRow" }));
    t.openDocument("notes.note", "1", "Note 1");
  });
  const placeholderPart = (padding?: ContentPadding): WindowPartFixture => new WindowPartFixture("notes", log, t => {
    t.registerPlaceholder(new PlaceholderContribution("notes.start", load, padding));
    t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
  });
  const placeholderSource = (part: IWindowPart): WindowPartSource =>
    new WindowPartSource("notes", [], ["notes.list"], [], [], [], [], [], () => Promise.resolve(part), ["notes.start"]);
  const pagesSource = (moduleId: string, part: IWindowPart | Error, pages: readonly string[]): WindowPartSource =>
    new WindowPartSource(moduleId, [], [`${moduleId}.list`], [], [], [], [], [], () => part instanceof Error ? Promise.reject(part) : Promise.resolve(part), [], [],
      pages.map(t => ({ name: `${moduleId}.${t}`, title: `${t[0]?.toUpperCase()}${t.slice(1)}` })));
  const listedPages = (): readonly (readonly (string | null)[])[] =>
    TestBed.inject(WindowPartHostService).settingsPages().map(t => [t.name, t.title, t.moduleId, t.page?.name ?? null, t.context?.moduleId ?? null, t.failure?.cause ?? null]);
  const clockPart = (log: string[]): WindowPartFixture =>
    new WindowPartFixture("clock", log, t => t.registerView(new ViewContribution("clock.list", "Clock", "schedule", DockSide.Right, true, load)));
  let bridge: PreloadBridgeFixture;
  let errors: unknown[];
  let log: string[];

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    errors = [];
    log = [];
  });

  afterEach(() => PreloadBridgeFixture.remove());

  function start(sources: readonly WindowPartSource[], modules: readonly object[], hostLayout: IProductLayout = BuildTokens.noLayout):
    { host: WindowPartHostService; layout: LayoutService; loads: string[] } {
    bridge.responses.set("desktop.modules", { payload: { modules } });
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } },
        { provide: BuildTokens.sources, useValue: sources },
        { provide: BuildTokens.layout, useValue: hostLayout }
      ]
    });
    const layout = TestBed.inject(LayoutService);
    const loads: string[] = [];
    const loadAsync = layout.loadAsync.bind(layout);
    vi.spyOn(layout, "loadAsync").mockImplementation(async () => {
      loads.push(layout.registry().views.map(t => t.name).join(","));
      return loadAsync();
    });
    return { host: TestBed.inject(WindowPartHostService), layout, loads };
  }

  async function startWithPalette(): Promise<{ context: WindowPartContext; row: HTMLElement; button: HTMLButtonElement }> {
    const row = document.body.appendChild(document.createElement("nol-window-row"));
    Object.assign(row.style, { position: "fixed", top: "0", left: "0", right: "0", height: "2rem", display: "block" });
    onTestFinished(() => row.remove());
    const button = addButton();
    return { context: await startContextAsync(), row, button };
  }

  function addButton(): HTMLButtonElement {
    const button = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => button.remove());
    return button;
  }

  async function startContextAsync(): Promise<WindowPartContext> {
    const { host } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;
    if (Object.isNullOrUndefined(context))
      throw new Error("The notes part has no context.");
    return context;
  }

  function holdRead(): { read: ReturnType<typeof vi.spyOn>; release: (outcome: JsonValue | null | Error) => void } {
    let settle: (outcome: JsonValue | null | Error) => void = () => undefined;
    const held = new Promise<JsonValue | null>((resolve, reject) => {
      settle = t => t instanceof Error ? reject(t) : resolve(t);
    });
    const read = vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValueOnce(held);
    return { read, release: settle };
  }

  it("asks the runtime for its modules once it is ready and loads the layout even with none", async () => {
    const { host, layout, loads } = start([], []);

    await vi.waitFor(() => expect(loads).toEqual([String.empty]));

    expect(bridge.requests).toEqual([["desktop.settings", {}], ["desktop.modules", null], ["desktop.commands", null]]);
    expect([TestBed.inject(ModuleStatusService).modules(), host.failures()]).toEqual([[], []]);
    expect(host.generation()).toBe(1);
    expect(layout.layout().documents.tabs).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("tells the main process when its startup reaches each phase, with the page's time, and stops once the layout is restored", async () => {
    bridge.isTimingStartup = true;
    const { host } = start([source("tasks", new WindowPartFixture("tasks", log)), source("notes", notesPart(log), ["tasks"])],
      [status("tasks"), status("notes", ModuleState.Active, null, ["tasks"])]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    await vi.waitFor(() => expect(bridge.startupPhases.map(t => t.phase)).toContain("layout restored"));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    const times = bridge.startupPhases.map(t => t.at);
    expect(bridge.startupPhases.map(t => t.phase)).toEqual(["runtime ready", "settings loaded", "module report read", "commands read", "part tasks loaded", "part tasks activated",
      "part notes loaded", "part notes activated", "parts activated", "layout restored"]);
    expect(times).toEqual(times.toSorted((first, second) => first - second));
    expect(times.every(t => t > 0)).toBe(true);
    expect(errors).toEqual([]);
  });

  it("tells the main process nothing of its startup's phases when its timings are off", async () => {
    start([source("tasks", new WindowPartFixture("tasks", log))], [status("tasks")]);

    await vi.waitFor(() => expect(bridge.openPathTakes).toEqual([false]));

    expect(bridge.startupPhases).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("keeps the newer result when two focus reads finish in reverse order", async () => {
    const states: (boolean | null)[][] = [];
    let finish = (): void => undefined;
    const first = new Promise<unknown>(resolve => {
      finish = () => resolve([false, false]);
    });
    const read = vi.spyOn(bridge, "browserDefaults").mockReturnValueOnce(first);
    const browser = Object.assign(new WindowPartFixture("browser", log), {
      defaultBrowserChanged(http: boolean | null, https: boolean | null): void {
        states.push([http, https]);
      }
    });
    start([source("browser", browser)], [status("browser")]);
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    for (const listener of bridge.browserListeners)
      listener();
    await vi.waitFor(() => expect(states).toEqual([[true, false]]));
    finish();
    await first;
    await Promise.resolve();
    expect(states).toEqual([[true, false]]);
  });

  it("reads the two associations without requesting a change until the browser asks", async () => {
    const states: (boolean | null)[][] = [];
    let ask = (): Promise<void> => Promise.resolve();
    const browser = Object.assign(new WindowPartFixture("browser", log), {
      defaultBrowserChanged(http: boolean | null, https: boolean | null, request: () => Promise<void>): void {
        states.push([http, https]);
        ask = request;
      }
    });
    start([source("browser", browser)], [status("browser")]);
    await vi.waitFor(() => expect(states).toEqual([[true, false]]));
    await ask();
    for (const listener of bridge.browserListeners)
      listener();
    await vi.waitFor(() => expect(states).toEqual([[true, false], [true, null], [true, false]]));
    expect(bridge.browserRequests).toEqual([false, true, false]);
  });

  it("reports failures without losing the next address or blocking a later delivery", async () => {
    const opened: string[] = [];
    const choice = new Error("Cannot read associations");
    const failed = new Error("Cannot open the first link");
    const delivery = new Error("Cannot receive the next link");
    vi.spyOn(bridge, "browserDefaults").mockRejectedValueOnce(choice);
    const browser = Object.assign(new WindowPartFixture("browser", log), {
      defaultBrowserChanged: () => undefined,
      openBrowserLink(address: string): void {
        if (address === "https://example.test/first")
          throw failed;
        opened.push(address);
      }
    });
    bridge.browserLinks.push({ address: "https://example.test/first", isStartup: true }, { address: "https://example.test/second", isStartup: false });
    start([source("browser", browser)], [status("browser")]);
    await vi.waitFor(() => expect(opened).toEqual(["https://example.test/second"]));
    expect(errors).toContain(choice);
    expect(errors).toContain(failed);
    vi.spyOn(bridge, "takeBrowserLinks").mockRejectedValueOnce(delivery);
    bridge.browserLinks.push({ address: "https://example.test/third", isStartup: false });
    for (const listener of bridge.browserListeners) {
      listener();
      listener();
    }
    await vi.waitFor(() => expect(opened).toEqual(["https://example.test/second", "https://example.test/third"]));
    expect(errors).toContain(delivery);
  });

  it("ignores a browser choice callback after its module stops", async () => {
    const requests: (() => Promise<void>)[] = [];
    const browser = Object.assign(new WindowPartFixture("browser", log), {
      defaultBrowserChanged(_http: boolean | null, _https: boolean | null, request: () => Promise<void>): void {
        requests.push(request);
      }
    });
    const { host } = start([source("browser", browser)], [status("browser")]);
    await vi.waitFor(() => expect(requests.length).toBe(1));
    bridge.responses.set("desktop.modules", { payload: { modules: [status("browser", ModuleState.Failed, "Stopped")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    for (const request of requests)
      await request();
    expect(bridge.browserRequests).toEqual([false]);
  });

  it("keeps a link pending until the window has connected and loaded the layout", async () => {
    let ready = (): void => undefined;
    const startup = new Promise<unknown>(resolve => {
      ready = () => resolve({ kind: "Ready", details: [] });
    });
    vi.spyOn(bridge, "readStartup").mockReturnValueOnce(startup);
    const opened: string[] = [];
    const browser = Object.assign(new WindowPartFixture("browser", log), { openBrowserLink: (address: string) => opened.push(address) });
    const { loads } = start([source("browser", browser)], [status("browser")]);
    bridge.browserLinks.push({ address: "https://example.test/", isStartup: false });
    for (const listener of bridge.browserListeners)
      listener();
    await Promise.resolve();
    expect(loads).toEqual([]);
    expect(bridge.browserLinks).toEqual([{ address: "https://example.test/", isStartup: false }]);
    ready();
    await vi.waitFor(() => expect(opened).toEqual(["https://example.test/"]));
    expect(loads.length).toBe(1);
  });

  it("delivers each system link once to the browser part after startup and on later launches", async () => {
    const opened: string[] = [];
    const url = "https://example.test/";
    const flags: (boolean | undefined)[] = [];
    const instances: (string | undefined)[] = [];
    const instance = crypto.randomUUID();
    const browser = Object.assign(new WindowPartFixture("browser", log), {
      openBrowserLink(address: string, isStartup?: boolean, instance?: string): void {
        instances.push(instance);
        opened.push(address);
        flags.push(isStartup);
      }
    });
    const other = Object.assign(new WindowPartFixture("other", log), { openBrowserLink: () => opened.push("wrong") });
    bridge.browserLinks.push({ address: url, isStartup: true });
    start([source("other", other), source("browser", browser)], [status("other"), status("browser")]);
    await vi.waitFor(() => expect(opened).toEqual([url]));

    bridge.browserLinks.push({ address: url, isStartup: false }, { address: "http://localhost/", isStartup: false },
      { address: "file:///page.html", isStartup: false, instance });
    for (const listener of bridge.browserListeners) {
      listener();
      listener();
    }
    await vi.waitFor(() => expect(opened).toEqual([url, url, "http://localhost/", "file:///page.html"]));
    expect(flags).toEqual([true, false, false, false]);
    expect(instances).toEqual([undefined, undefined, undefined, instance]);
    expect(errors).toEqual([]);
  });

  it("gives the path the window was opened with to the part that registered for it, once its parts have activated and the layout loaded", async () => {
    bridge.openPath = "/home/person/notes";
    const opened: string[] = [];
    let loaded: readonly string[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
      t.registerPathOpener(u => opened.push(`${u} after ${loaded.join(",")}`));
    });
    const { loads } = start([source("notes", part)], [status("notes")]);
    loaded = loads;

    await vi.waitFor(() => expect(opened).toEqual(["/home/person/notes after notes.list"]));

    expect(bridge.openPathTakes).toEqual([true]);
    expect(errors).toEqual([]);
  });

  it("tells the main process no part opens the path when none registered for it", async () => {
    bridge.openPath = "/home/person/notes";

    start([], []);

    await vi.waitFor(() => expect(bridge.openPathTakes).toEqual([false]));
    expect(errors).toEqual([]);
  });

  it("registers the shell's Settings and Modules documents before any module's, finds them without a part's context and labels them", async () => {
    const { host, layout, loads } = start([], []);
    await vi.waitFor(() => expect(loads).toEqual([String.empty]));
    const labels = TestBed.inject(TabLabelService);

    const settings = host.findContribution(new DocumentTab("desktop.settings"));
    const modules = host.findContribution(new DocumentTab("desktop.modules"));

    expect(["desktop.settings", "desktop.modules"].map(t => layout.registry().hasDocument(t))).toEqual([true, true]);
    expect([settings?.context, await settings?.loadComponent(), modules?.context, await modules?.loadComponent()]).toEqual([null, SettingsComponent, null, ModulesComponent]);
    expect(["desktop.settings", "desktop.modules"].map(t => labels.of(new DocumentTab(t))).map(t => [t.title, t.icon])).toEqual([["Settings", "settings"], ["Modules", "extension"]]);
  });

  it("reports a failed notification of unsaved text to the window error handler", async () => {
    const failure = new Error("The page lost its connection");
    vi.spyOn(bridge, "setUnsavedText").mockRejectedValueOnce(failure);
    const notes = new WindowPartFixture("notes", log, t => t.registerUnsavedText());
    start([source("notes", notes)], [status("notes")]);

    await vi.waitFor(() => expect(errors).toEqual([failure]));
  });

  it("reports each unsaved edit and the last release across parts", async () => {
    const releases: (() => void)[] = [];
    const notes = new WindowPartFixture("notes", log, t => releases.push(t.registerUnsavedText()));
    const clock = new WindowPartFixture("clock", log, t => releases.push(t.registerUnsavedText()));
    start([source("notes", notes), source("clock", clock)], [status("notes"), status("clock")]);

    await vi.waitFor(() => expect(releases).toHaveLength(2));
    releases[0]?.();
    releases[0]?.();
    expect(bridge.drafts).toEqual(["1 0", "1 0,2 0", "2 0"]);
    releases[1]?.();
    expect(bridge.unsavedText).toEqual([true, true, true, false]);
  });

  it("reads and forgets the texts the device keeps for a part's module", async () => {
    const kept = new KeptText("plan", "Your note “Plan”", "Ship it.");
    bridge.keptTexts = [kept.toJson()];
    const { host } = start([], []);

    expect(await host.readKeptTextsAsync("notes")).toEqual([kept]);
    await host.forgetKeptTextAsync("notes", "plan");
    expect(bridge.textCalls).toEqual(["read notes", "forget notes plan"]);
  });

  it("lists the save steps of the active parts that registered any, by module", async () => {
    const save = (): Promise<void> => Promise.resolve();
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerSave(save);
    });
    const { host } = start([source("notes", notes), source("clock", clockPart(log))], [status("notes"), status("clock")]);

    await vi.waitFor(() => expect(log).toEqual(["activate notes", "activate clock"]));

    await vi.waitFor(() => expect([...host.listSaves()]).toEqual([["notes", [save]]]));
  });

  it("names the active parts that own any of the tabs it is given, by their views and documents", async () => {
    const { host } = start([source("notes", notesPart(log)), source("clock", clockPart(log))], [status("notes"), status("clock")]);

    await vi.waitFor(() => expect(log).toEqual(["activate notes", "activate clock"]));

    expect([[new ViewTab("clock.list")], [new DocumentTab("notes.note", "1"), new ViewTab("notes.list")], [new ViewTab("gone.view"), new DocumentTab("clock.list")]]
      .map(t => [...host.ownersOf(t)])).toEqual([["clock"], ["notes"], []]);
  });

  it("reads, sets, resets and follows settings through the settings service", async () => {
    bridge.responses.set("desktop.settings", { payload: { definitions: [], entries: [] } });
    const { host, loads } = start([], []);
    const settings = TestBed.inject(SettingsService);
    const heard: string[] = [];
    await vi.waitFor(() => expect(loads).toEqual([String.empty]));
    const stop = host.onSettingChanged(t => heard.push(t.key.name.text));

    bridge.responses.set("desktop.readSetting", { payload: { name: "desktop.mode", value: "Dark", isSet: false } });
    const entry = await host.readSettingAsync("desktop.mode", new SettingScope(QualifiedName.parse("notes.note"), "n1"));
    await host.writeSettingAsync("desktop.mode", "Dark", null);
    await host.resetSettingAsync("desktop.mode", null);
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.mode", value: "Dark", isSet: true });
    stop();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.mode", value: "Light", isSet: true });

    expect([host.readSetting("desktop.mode"), settings.read("desktop.mode")]).toEqual(["Light", "Light"]);
    expect(heard).toEqual(["desktop.mode"]);
    expect([entry.name.text, entry.value, entry.isSet]).toEqual(["desktop.mode", "Dark", false]);
    expect(bridge.requests.slice(-3)).toEqual([
      ["desktop.readSetting", { name: "desktop.mode", scope: { name: "notes.note", id: "n1" } }],
      ["desktop.setSetting", { name: "desktop.mode", value: "Dark" }],
      ["desktop.resetSetting", { name: "desktop.mode" }]
    ]);
  });

  it("activates the active modules' window parts before loading the layout and finds their contributions", async () => {

    const { host, layout, loads } = start([source("notes", notesPart(log), ["tasks"])], [status("tasks"), status("notes", ModuleState.Active, null, ["tasks"])]);
    const labels = TestBed.inject(TabLabelService);

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1")]));

    expect(log).toEqual(["activate notes"]);
    expect(loads).toEqual(["notes.list"]);
    expect(layout.registry().view("notes.list")).toEqual(new ViewType("notes.list", DockSide.Left, true));
    expect(layout.registry().hasDocument("notes.note")).toBe(true);
    expect(layout.registry().documentTabRowPlace("notes.note")).toBe("notes.tabRow");
    expect(labels.of(new ViewTab("notes.list")).title).toBe("Notes");
    expect(labels.of(new DocumentTab("notes.note", "1")).title).toBe("Note 1");
    expect(host.findContribution(new ViewTab("notes.list"))?.context?.moduleId).toBe("notes");
    expect(await host.findContribution(new DocumentTab("notes.note", "2"))?.loadComponent()).toBe(ContentComponent);
    expect(host.findContribution(new ViewTab("notes.outline"))).toBeNull();
    expect(host.findFailure(new ViewTab("notes.list"))).toBeNull();
    expect(errors).toEqual([]);
  });

  it("keeps the look a part gives a document's tab as it opens, and merges the part's updates into it", async () => {
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1", { imageGlyph: "share", image: "data:image/png;base64,AA==" });
      t.updateDocument("notes.note", "1", { status: { glyph: "error", description: "Gone" }, image: null });
    });
    const { layout } = start([source("notes", notes)], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1")]));

    const look = labels.lookOf(new DocumentTab("notes.note", "1"));
    expect([look.imageGlyph, look.status?.description, look.image]).toEqual(["share", "Gone", null]);
  });

  it("keeps an open document's look when the part opens it again, changing only the look the options give", async () => {
    const parts: IWindowPartContext[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1", { imageGlyph: "share" });
      t.updateDocument("notes.note", "1", { status: { glyph: "error", description: "Gone" }, marker: { glyph: "lock", label: "Locked" } });
      parts.push(t);
    });
    const { layout } = start([source("notes", notes)], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    const tab = new DocumentTab("notes.note", "1");
    const read = (): readonly (string | null)[] => [labels.lookOf(tab).imageGlyph, labels.lookOf(tab).status?.description ?? null, labels.lookOf(tab).marker?.label ?? null];
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([tab]));
    const opened = read();

    parts.forEach(t => t.openDocument("notes.note", "1", "Note 1"));
    const reopened = read();
    parts.forEach(t => t.openDocument("notes.note", "1", "Note 1", { imageGlyph: "draft", breadcrumb: ["Notes"] }));

    expect([opened, reopened, read()]).toEqual([["share", "Gone", "Locked"], ["share", "Gone", "Locked"], ["draft", "Gone", "Locked"]]);
  });

  it("keeps the look of a document the part opens again while it first activates", async () => {
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1", { marker: { glyph: "link", label: "From a link" } });
      t.updateDocument("notes.note", "1", { imageGlyph: "share" });
      t.openDocument("notes.note", "1", "Note 1");
    });
    const { layout } = start([source("notes", notes)], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    const tab = new DocumentTab("notes.note", "1");

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([tab]));

    expect([labels.lookOf(tab).marker?.label ?? null, labels.lookOf(tab).imageGlyph]).toEqual(["From a link", "share"]);
  });

  it("opens a document that a newer preview replaced with only the look its options give", async () => {
    const parts: IWindowPartContext[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1", { preview: true, imageGlyph: "share" });
      parts.push(t);
    });
    const { layout } = start([source("notes", notes)], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    const first = new DocumentTab("notes.note", "1");
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([first]));
    const opened = labels.lookOf(first).imageGlyph;

    parts.forEach(t => t.openDocument("notes.note", "2", "Note 2", { preview: true }));
    const replaced = layout.layout().documents.tabs;
    parts.forEach(t => t.openDocument("notes.note", "1", "Note 1"));

    expect([opened, replaced, labels.lookOf(first).imageGlyph]).toEqual(["share", [new DocumentTab("notes.note", "2")], null]);
  });

  it("drops a document's look when the part closes it and the looks of a module that no longer activates", async () => {
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1", { imageGlyph: "share" });
      if (log.filter(u => u === "activate notes").length === 1)
        t.openDocument("notes.note", "2", "Note 2", { imageGlyph: "draft" });
    });
    const clock = new WindowPartFixture("clock", log, t => {
      t.registerDocument(new DocumentContribution("clock.note", load));
      t.openDocument("clock.note", "1", "Alarm", { imageGlyph: "ring_volume" });
    });
    const { host, layout } = start([source("notes", notes), source("clock", clock)], [status("clock"), status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    const glyphs = (): readonly (string | null)[] => [new DocumentTab("notes.note", "1"), new DocumentTab("notes.note", "2"), new DocumentTab("clock.note", "1")].map(t => labels.lookOf(t).imageGlyph);
    await vi.waitFor(() => expect([host.generation(), layout.layout().documents.tabs.length]).toEqual([1, 3]));
    const opened = glyphs();

    host.closeDocument("notes", "notes.note", "2");
    const closed = glyphs();
    bridge.responses.set("desktop.modules", { payload: { modules: [status("clock", ModuleState.Failed, "It broke."), status("notes")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect([opened, closed, glyphs()]).toEqual([["share", "draft", "ring_volume"], ["share", null, "ring_volume"], ["share", null, null]]);
  });

  it("pads each contribution as it declares, else as its module chose, else as the shell does, and lays out Settings and Modules edge to edge", async () => {
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load, ContentPadding.Default));
      t.registerDocument(new DocumentContribution("notes.note", load));
    });
    notes.padding = ContentPadding.None;
    const { host, loads } = start([source("notes", notes), source("clock", clockPart(log))], [status("notes"), status("clock")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));

    expect([new ViewTab("notes.list"), new DocumentTab("notes.note", "1"), new ViewTab("clock.list"), ShellDocuments.settingsTab, ShellDocuments.modulesTab].map(t => host.findContribution(t)?.padding))
      .toEqual([ContentPadding.Default, ContentPadding.None, ContentPadding.Default, ContentPadding.None, ContentPadding.None]);
  });

  it("finds the placeholder a part registers, padded as its module chose unless it declares a padding, and keeps it across refreshes", async () => {
    const notes = placeholderPart();
    notes.padding = ContentPadding.None;
    const { host, loads } = start([placeholderSource(notes), source("clock", clockPart(log))], [status("notes"), status("clock")]);
    const before = [host.placeholder(), host.findPlaceholderName()];
    await vi.waitFor(() => expect(loads).toHaveLength(1));
    const found = host.placeholder();
    host.refresh();

    expect(before).toEqual([null, null]);
    expect([found?.context?.moduleId, found?.padding, await found?.loadComponent(), host.findPlaceholderName()]).toEqual(["notes", ContentPadding.None, ContentComponent, "notes.start"]);
    expect(host.placeholder()).toBe(found);
  });

  it("pads a placeholder as it declares, over its module's choice", async () => {
    const notes = placeholderPart(ContentPadding.Default);
    notes.padding = ContentPadding.None;
    const { host, loads } = start([placeholderSource(notes)], [status("notes")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));

    expect(host.placeholder()?.padding).toBe(ContentPadding.Default);
  });

  it("shows what a document declares for no open document as the placeholder, with its tab-row place, unless a part registers a placeholder", async () => {
    const nothing = (): Promise<Type<unknown>> => Promise.resolve(PaletteComponent);
    const document = new WindowPartFixture("clock", log, t => t.registerDocument(new DocumentContribution("clock.note", load, ContentPadding.None, { tabRowPlace: "clock.tabRow", loadWhenNone: nothing })));
    const { host, layout, loads } = start([source("clock", document)], [status("clock")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));
    const found = host.placeholder();
    host.refresh();

    expect([found?.context?.moduleId, found?.padding, await found?.loadComponent(), layout.registry().emptyRowPlaces]).toEqual(["clock", ContentPadding.None, PaletteComponent, ["clock.tabRow"]]);
    expect(host.placeholder()).toBe(found);
  });

  it("shows what a document declares for no open document in a row without its place when it declares none", async () => {
    const document = new WindowPartFixture("clock", log, t => t.registerDocument(new DocumentContribution("clock.note", load, undefined, { loadWhenNone: load })));
    const { host, layout, loads } = start([source("clock", document)], [status("clock")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));

    expect([host.placeholder()?.context?.moduleId, layout.registry().emptyRowPlaces]).toEqual(["clock", []]);
  });

  it("prefers a registered placeholder to what a document declares for no open document", async () => {
    const document = new WindowPartFixture("clock", log, t => t.registerDocument(new DocumentContribution("clock.note", load, undefined, { tabRowPlace: "clock.tabRow", loadWhenNone: load })));
    const { host, layout, loads } = start([source("clock", document), placeholderSource(placeholderPart())], [status("clock"), status("notes")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));

    expect([host.placeholder()?.context?.moduleId, layout.registry().emptyRowPlaces]).toEqual(["notes", []]);
  });

  it("shows only the first document's component and tab-row place for no open document, in the modules' order", async () => {
    const part = (id: string): WindowPartFixture =>
      new WindowPartFixture(id, log, t => t.registerDocument(new DocumentContribution(`${id}.note`, load, undefined, { tabRowPlace: `${id}.tabRow`, loadWhenNone: load })));
    const { host, layout, loads } = start([source("notes", part("notes")), source("clock", part("clock"))], [status("clock"), status("notes")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));

    expect([host.placeholder()?.context?.moduleId, layout.registry().emptyRowPlaces]).toEqual(["clock", ["clock.tabRow"]]);
  });

  it("counts no view left in the middle as an open document, in the documents' group or beside it, and counts the Settings and the Modules", async () => {
    const { host, layout, loads } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));
    const note = new DocumentTab("notes.note", "1");
    const list = new ViewTab("notes.list");
    const settingsTab = new DocumentTab(ShellDocuments.settings.name);
    layout.openDocument(note);
    layout.openView(list);
    layout.moveTab(list, layout.layout().documents.id, 0, true);
    const both = host.hasDocuments();
    layout.close(note);
    const alone = [layout.layout().documents.tabs.map(t => t.name), host.hasDocuments()];
    layout.openDocument(settingsTab);
    const settings = host.hasDocuments();
    layout.openDocument(note);
    layout.place(note, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    layout.place(list, new TabDropTarget(layout.layout().groupOf(note)?.id ?? expect.unreachable("The note has no group."), 0));
    layout.close(settingsTab);
    layout.close(note);
    const beside = [layout.layout().documentGroups.flatMap(t => t.tabs.map(u => u.name)), host.hasDocuments()];
    layout.openDocument(new DocumentTab(ShellDocuments.modules.name));

    expect([both, alone, settings, beside, host.hasDocuments()]).toEqual([true, [["notes.list"], false], true, [["notes.list"], false], true]);
  });

  it("knows whether a document is open, and asks the main process to close the window", async () => {
    const { host, layout, loads } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));
    await vi.waitFor(() => expect(host.hasDocuments()).toBe(true));
    layout.close(new DocumentTab("notes.note", "1"));

    await host.closeWindowAsync();

    expect([host.hasDocuments(), bridge.windowActions]).toEqual([false, ["Close"]]);
  });

  it("misses its content while a part failed, and not while every part works", async () => {
    const { host } = start([source("notes", new Error("The notes broke.")), source("clock", clockPart(log))], [status("notes"), status("clock")]);
    const before = host.isContentMissing();
    await vi.waitFor(() => expect(host.failures()).toHaveLength(1));

    expect([before, host.isContentMissing()]).toEqual([false, true]);
    expect(errors).toHaveLength(1);
  });

  it("drops the placeholder of a part that fails to activate", async () => {
    const failing = new WindowPartFixture("notes", log, t => {
      t.registerPlaceholder(new PlaceholderContribution("notes.start", load));
      throw new Error("The start page broke.");
    });
    const { host } = start([placeholderSource(failing)], [status("notes")]);
    await vi.waitFor(() => expect(host.failures()).toHaveLength(1));

    expect([host.placeholder(), host.findPlaceholderName()]).toEqual([null, null]);
  });

  it("lists the parts' search sources in module order, each module's in the order it registered them", async () => {
    const searchSource = (name: string): SearchSourceContribution =>
      new SearchSourceContribution(name, "Items", "items", "Items", null, "search", () => Promise.resolve([]), () => Promise.resolve(new SearchAnswer([])));
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerSearchSource(searchSource("notes.notes"));
      t.registerSearchSource(searchSource("notes.tags"));
    });
    const clock = new WindowPartFixture("clock", log, t => t.registerSearchSource(searchSource("clock.alarms")));
    const { host } = start([source("clock", clock), source("notes", notes)], [status("notes"), status("clock")]);
    await vi.waitFor(() => expect(host.searchSources()).toHaveLength(3));

    expect(host.searchSources().map(t => t.name)).toEqual(["notes.notes", "notes.tags", "clock.alarms"]);
  });

  it("lists the settings pages the modules declare in module order, each loading until its part registers it, leaves out one an active part never registered, and keeps the entries across refreshes", async () => {
    const seen: (readonly (readonly (string | null)[])[])[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
      seen.push(listedPages());
      t.registerSettingsPage(new SettingsPageContribution("notes.sync", load));
      seen.push(listedPages());
    });
    const clock = new WindowPartFixture("clock", log, t => t.registerSettingsPage(new SettingsPageContribution("clock.alarms", load)));
    const { host } = start([pagesSource("notes", notes, ["sync", "sharing"]), pagesSource("clock", clock, ["alarms"])], [status("notes"), status("clock")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const entries = host.settingsPages();
    host.refresh();

    expect(seen).toEqual([
      [["notes.sync", "Sync", "notes", null, "notes", null], ["notes.sharing", "Sharing", "notes", null, "notes", null], ["clock.alarms", "Alarms", "clock", null, null, null]],
      [["notes.sync", "Sync", "notes", "notes.sync", "notes", null], ["notes.sharing", "Sharing", "notes", null, "notes", null], ["clock.alarms", "Alarms", "clock", null, null, null]]
    ]);
    expect(listedPages()).toEqual([["notes.sync", "Sync", "notes", "notes.sync", "notes", null], ["clock.alarms", "Alarms", "clock", "clock.alarms", "clock", null]]);
    expect([host.settingsPages(), await host.settingsPages()[0]?.page?.loadComponent()]).toEqual([entries, ContentComponent]);
    expect(host.settingsPages()[0]).toBe(entries[0]);
  });

  it("lists a failed module's settings pages with its failure, and leaves out those of a module turned off, unavailable or blocked by one", async () => {
    const failing = new WindowPartFixture("notes", log, t => {
      t.registerSettingsPage(new SettingsPageContribution("notes.sync", load));
      throw new Error("The sync page broke.");
    });
    const { host } = start([
      pagesSource("notes", failing, ["sync"]),
      pagesSource("radio", new WindowPartFixture("radio", log), ["tuning"]),
      pagesSource("clock", new WindowPartFixture("clock", log), ["alarms"]),
      pagesSource("shade", new WindowPartFixture("shade", log), ["blinds"]),
      pagesSource("bell", new WindowPartFixture("bell", log), ["chimes"])
    ], [
      status("notes"),
      status("radio", ModuleState.Failed, "Its runtime part failed to activate."),
      { ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" },
      status("shade", ModuleState.Unavailable, "It doesn't run on Linux."),
      { ...status("bell", ModuleState.Blocked, "It depends on clock, which is off.", ["clock"]), blockedBy: "clock" }
    ]);
    await vi.waitFor(() => expect(host.failures()).toHaveLength(2));

    expect(listedPages()).toEqual([
      ["notes.sync", "Sync", "notes", null, null, "Its window part failed to activate."],
      ["radio.tuning", "Tuning", "radio", null, null, "Its runtime part failed to activate."]
    ]);
  });

  it("names the reported modules while their window parts activate and lists them for the Modules document once activation ends", async () => {
    let during: readonly unknown[] = [];
    const part = new WindowPartFixture("notes", log, () => {
      const statuses = TestBed.inject(ModuleStatusService);
      during = [statuses.nameOf("tasks"), statuses.nameOf("notes"), statuses.modules()];
    });
    const { loads } = start([source("notes", part)], [status("tasks"), status("notes")]);

    await vi.waitFor(() => expect(loads).toHaveLength(1));

    expect(log).toEqual(["activate notes"]);
    expect(during).toEqual(["Tasks", "Notes", []]);
    expect(TestBed.inject(ModuleStatusService).modules().map(t => t.id)).toEqual(["tasks", "notes"]);
  });

  it("keeps a failed module's views in their saved places with its name and an error icon, and finds its failure", async () => {

    const { host, layout } = start(
      [source("clock", new Error("unused"), [], ["clock.face"])],
      [status("clock", ModuleState.Failed, "Its runtime part failed to activate."), status("weather", ModuleState.Failed, "Its runtime part failed to activate.")]);
    void TestBed.inject(LayoutStoreService).writeAsync(Layout.createDefault(new ViewRegistry([new ViewType("clock.face", DockSide.Right, true)], [])).toJson());
    const labels = TestBed.inject(TabLabelService);
    const face = new ViewTab("clock.face");

    await vi.waitFor(() => expect(host.failures().length).toBe(2));
    await vi.waitFor(() => expect(layout.layout().groupOf(face)).not.toBeNull());

    expect(host.failures().map(t => [t.moduleId, t.displayName, t.state, t.cause, t.viewNames])).toEqual([
      ["clock", "Clock", ModuleState.Failed, "Its runtime part failed to activate.", ["clock.face"]],
      ["weather", "Weather", ModuleState.Failed, "Its runtime part failed to activate.", []]
    ]);
    expect(layout.layout().sideOf(layout.layout().groupOf(face)?.id ?? -1)).toBe(DockSide.Right);
    expect(layout.registry().view("clock.face")).toEqual(new ViewType("clock.face", DockSide.Left, false));
    expect(layout.registry().canShowView("clock.face")).toBe(false);
    expect([labels.of(face).title, labels.of(face).icon]).toEqual(["Clock", "error"]);
    expect(host.findFailure(face)?.moduleId).toBe("clock");
    expect(host.findFailure(new DocumentTab("clock.page", "1"))).toBeNull();
    expect(host.findContribution(face)).toBeNull();
    expect(log).toEqual([]);
  });

  it("keeps the documents of a module that is off or unavailable among the shown tabs with its name and glyph, and their own once it is on", async () => {
    const part = new WindowPartFixture("clock", log, t => t.registerDocument(new DocumentContribution("clock.note", load)));
    const { host, layout } = start([source("clock", part, [], []), source("shade", new Error("unused"), [], []), source("radio", new Error("unused"), [], [])], [
      { ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" },
      status("shade", ModuleState.Unavailable, "It doesn't run on Linux."),
      status("radio", ModuleState.Failed, "Its runtime part failed to activate.")
    ]);
    const [clock, shade, radio] = [new DocumentTab("clock.note", "1"), new DocumentTab("shade.note", "1"), new DocumentTab("radio.note", "1")];
    void TestBed.inject(LayoutStoreService).writeAsync(Layout.createDefault(ViewRegistry.createEmpty()).openDocument(clock).openDocument(shade).openDocument(radio).toJson());
    const labels = TestBed.inject(TabLabelService);
    const look = (tab: DocumentTab): readonly string[] => [labels.of(tab).title, labels.of(tab).icon];
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(3));

    const off = [layout.available().documents.tabs, look(clock), look(shade), host.findFailure(clock)?.moduleId];
    bridge.publishEvent("desktop.modulesChanged", { modules: [status("clock")] });
    await vi.waitFor(() => expect(host.findContribution(clock)).not.toBeNull());

    expect(off).toEqual([[clock, shade], ["Clock", "toggle_off"], ["Shade", "block"], "clock"]);
    expect([layout.available().documents.has(clock), look(clock)]).toEqual([true, ["1", "description"]]);
  });

  it("reports a window part that cannot load or activate as failed, withdraws what it registered and blocks its dependents", async () => {
    const failing = new WindowPartFixture("clock", log, t => {
      t.registerView(new ViewContribution("clock.face", "Clock", "schedule", DockSide.Right, true, load));
      throw new Error("The clock broke.");
    });
    const { host, layout } = start(
      [source("tasks", new Error("No chunk.")), source("clock", failing, [], ["clock.face"]), source("notes", notesPart(log), ["clock"]), source("weather", notesPart(log), ["tasks"])],
      [status("tasks"), status("clock"), status("notes", ModuleState.Active, null, ["clock"]), status("weather", ModuleState.Active, null, ["tasks"]), status("alarm")]);

    await vi.waitFor(() => expect(host.failures().length).toBe(4));

    expect(TestBed.inject(ModuleStatusService).modules().map(t => [t.id, t.state, t.blockedBy, t.description])).toEqual([
      ["tasks", ModuleState.Failed, null, "Used by the tests."],
      ["clock", ModuleState.Failed, null, "Used by the tests."],
      ["notes", ModuleState.Blocked, "clock", "Used by the tests."],
      ["weather", ModuleState.Blocked, "tasks", "Used by the tests."],
      ["alarm", ModuleState.Active, null, "Used by the tests."]
    ]);
    expect(host.failures().map(t => [t.moduleId, t.state, t.cause])).toEqual([
      ["tasks", ModuleState.Failed, "Its window part could not be loaded."],
      ["clock", ModuleState.Failed, "Its window part failed to activate."],
      ["notes", ModuleState.Blocked, "It depends on clock, which is not active."],
      ["weather", ModuleState.Blocked, "It depends on tasks, which is not active."]
    ]);
    expect(log).toEqual(["activate clock"]);
    expect(host.findContribution(new ViewTab("clock.face"))).toBeNull();
    expect(layout.registry().view("clock.face").isShownByDefault).toBe(false);
    expect(errors.map(t => [(t instanceof WindowPartFailureException ? t.moduleId : null), FailureFixture.of(t, Error).message, FailureFixture.of(FailureFixture.of(t, Error).cause, Error).message])).toEqual([
      ["tasks", "Its window part could not be loaded.", "No chunk."],
      ["clock", "Its window part failed to activate.", "The clock broke."]
    ]);
  });

  it("posts and dismisses notifications through the runtime and reports a dismissal that fails", async () => {
    const post = new NotificationPost(QualifiedName.parse("notes.saved"), null, "Saved", null, NotificationSeverity.Success, null, [], null);
    bridge.responses.set("desktop.postNotification", { payload: { id: "n4", sequence: 7 } });
    bridge.responses.set("desktop.dismissNotification", { failure: { code: "Unavailable", message: "The runtime did not answer desktop.dismissNotification in time." } });
    const { host } = start([], []);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    const posted = await host.postNotificationAsync(post);
    host.dismissNotification(posted);
    await vi.waitFor(() => expect(errors.length).toBe(1));

    expect([posted.id, posted.sequence]).toEqual(["n4", 7]);
    expect(bridge.requests.slice(-2).map(t => [t[0], JSON.stringify(t[1])])).toEqual([
      ["desktop.postNotification", JSON.stringify(post.toJson())],
      ["desktop.dismissNotification", JSON.stringify({ id: "n4", sequence: 7 })]
    ]);
    expect(FailureFixture.of(errors[0], Error).message).toContain("did not answer");
  });

  it("shows a notification for the moment in its window alone, telling the runtime nothing", async () => {
    const post = new NotificationPost(QualifiedName.parse("notes.saved"), null, "Saved", null, NotificationSeverity.Success, null, [], null);
    const { host } = start([], []);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const momentary = TestBed.inject(MomentaryNotificationService);

    const close = host.showMomentaryNotification(post);
    const shown = momentary.notifications().map(t => t.post);
    close();

    expect([shown, momentary.notifications()]).toEqual([[post], []]);
    expect(bridge.requests.filter(t => t[0].includes("Notification"))).toEqual([]);
  });

  it("advances its generation only once every post its parts made while activating is answered, even one not awaited or refused", async () => {
    let answer: (value: unknown) => void = () => undefined;
    bridge.responses.set("desktop.postNotification", new Promise(resolve => {
      answer = resolve;
    }));
    const refusals: unknown[] = [];
    const post = new NotificationPost(QualifiedName.parse("notes.saved"), null, "Saved", null, NotificationSeverity.Success, null, [], null);
    const notes = new WindowPartFixture("notes", log, t => {
      t.postNotificationAsync(post).catch((error: unknown) => refusals.push(error));
    });
    const { host, loads } = start([source("notes", notes, [], [], [], [], [], ["notes.saved"])], [status("notes")]);
    await vi.waitFor(() => expect(bridge.requests.some(t => t[0] === "desktop.postNotification")).toBe(true));
    await Promise.resolve();
    const waiting = [host.generation(), loads.length];

    answer({ failure: { code: "Refused", message: "The kind is not declared." } });
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(waiting).toEqual([0, 0]);
    expect(FailureFixture.of(refusals[0], Error).message).toContain("The kind is not declared.");
    expect(errors).toEqual([]);
  });

  it("lists Noldova Desktop's runtime commands first, then the runtime's and the window parts' commands in module order, and runs both", async () => {
    const runs: string[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerCommand(new CommandContribution("notes.newNote", "New note", "note_add", "Mod+Alt+N", async u => {
        runs.push(`notes.newNote ${JSON.stringify(u)}`);
        return "opened";
      }));
    });
    bridge.responses.set("desktop.commands", { payload: { commands: [
      { name: "notes.sync", title: "Sync" }, { name: "clock.tick", title: "Tick", icon: "timer", defaultKey: "Mod+Alt+T" },
      { name: "desktop.stopAgentControl", title: "Stop agents", icon: "stop_circle", defaultKey: "Mod+Shift+Period" }
    ], sequence: 2 } });
    bridge.responses.set("desktop.runCommand", { payload: 3 });
    const { host } = start([source("notes", notes, [], [], ["notes.newNote"])], [status("clock"), status("notes")]);
    const commands = TestBed.inject(CommandService);

    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(commands.commands().filter(t => !t.name.startsWith("desktop.") || t.name === "desktop.stopAgentControl").map(t => [t.name, t.title, t.icon, t.defaultKey?.text ?? null])).toEqual([
      ["desktop.stopAgentControl", "Stop agents", "stop_circle", "Mod+Shift+Period"],
      ["clock.tick", "Tick", "timer", "Mod+Alt+T"],
      ["notes.sync", "Sync", null, null],
      ["notes.newNote", "New note", "note_add", "Mod+Alt+N"]
    ]);
    expect([commands.isEnabled("desktop.stopAgentControl"), commands.shortcuts().find(new KeyboardEvent("keydown", { key: ">", code: "Period", ctrlKey: true, shiftKey: true }))])
      .toEqual([true, "desktop.stopAgentControl"]);
    expect(await commands.runAsync("clock.tick", { by: 2 })).toBe(3);
    expect(await host.runCommandAsync("notes", "notes.newNote", { folder: "inbox" })).toBe("opened");
    expect(bridge.requests.at(-1)).toEqual(["desktop.runCommand", { name: "clock.tick", arguments: { by: 2 } }]);
    expect(runs).toEqual(["notes.newNote {\"folder\":\"inbox\"}"]);
    expect([host.isCommandRegistered("clock.tick"), host.isCommandRegistered("notes.newNote"), host.isCommandRegistered("notes.open")]).toEqual([true, true, false]);
    expect(host.findWindowCommands(new KeyboardEvent("keydown", { key: "n", ctrlKey: true, altKey: true }))).toEqual([]);
    expect(["N", "M"].map(t => host.findWindowCommand(new KeyboardEvent("keydown", { key: t.toLowerCase(), code: `Key${t}`, ctrlKey: true, altKey: true })))).toEqual(["notes.newNote", null]);
  });

  it("refuses a part's run of a command that is not enabled for its arguments, without running it", async () => {
    const runs: string[] = [];
    let archiveAsync = (commandArguments: JsonValue): Promise<JsonValue> => Promise.reject(new Error(`notes isn't active for ${JSON.stringify(commandArguments)}.`));
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerCommand(new CommandContribution("notes.archive", "Archive", null, null, u => {
        runs.push(`notes.archive ${JSON.stringify(u)}`);
        return Promise.resolve("archived");
      }, u => !Object.isNull(u)));
      archiveAsync = u => t.runCommandAsync("notes.archive", u);
    });
    const { host } = start([source("notes", notes, [], [], ["notes.archive"])], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    const refused = await archiveAsync(null).catch((error: unknown) => error);
    const ran = await archiveAsync({ note: 1 });

    expect(refused).toBeInstanceOf(CommandNotEnabledException);
    expect(ran).toBe("archived");
    expect(runs).toEqual(["notes.archive {\"note\":1}"]);
  });

  it("keeps a part that runs a runtime command while it continues after the runtime starts again", async () => {
    const synced: JsonValue[] = [];
    let syncAsync = (): Promise<JsonValue> => Promise.reject(new Error("notes isn't active."));
    const notes = new WindowPartFixture("notes", log, t => {
      syncAsync = () => t.runCommandAsync("notes.sync", { by: 1 });
    });
    notes.onReconnect = async () => {
      synced.push(await syncAsync());
      return true;
    };
    bridge.responses.set("desktop.commands", { payload: { commands: [{ name: "notes.sync", title: "Sync" }], sequence: 2 } });
    bridge.responses.set("desktop.runCommand", { payload: 3 });
    const { host } = start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(errors).toEqual([]);
    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect(synced).toEqual([3]);
  });

  it("gives a part a command's key that follows the person's bindings", () => {
    const { host } = start([], []);
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.newNote", "New note", null, "Mod+Alt+N", () => Promise.resolve(null)),
      new CommandContribution("notes.sync", "Sync", null, null, () => Promise.resolve(null))]);
    const key = host.keyOf("notes.newNote");
    const gone = host.keyOf("notes.gone");
    const before = [key(), gone()][0];
    const bind = (value: JsonValue): void => bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value, isSet: true });
    bind({ "notes.newNote": "F6" });
    const rebound = key();
    bind({ "notes.newNote": "F6", "notes.sync": "F7" });

    expect([before, rebound]).toEqual([{ label: "Ctrl+Alt+N", ariaKeyShortcuts: "Control+Alt+N" }, { label: "F6", ariaKeyShortcuts: "F6" }]);
    expect(key()).toBe(rebound);
    expect([host.keyOf("notes.sync")(), gone()]).toEqual([{ label: "F7", ariaKeyShortcuts: "F7" }, null]);
    bind({ "notes.newNote": null });
    const unbound = key();
    bind({});

    expect([unbound, key()]).toEqual([null, before]);
    const later = host.keyOf("notes.later");
    const unregistered = later();
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.later", "Later", null, "Mod+Alt+L", () => Promise.resolve(null))]);

    expect([unregistered, later(), key()]).toEqual([null, { label: "Ctrl+Alt+L", ariaKeyShortcuts: "Control+Alt+L" }, null]);
  });

  it("follows the runtime commands' enabled and checked state from the first answer and each newer change", async () => {
    const tick = (isEnabled: boolean): object => ({ name: "clock.tick", title: "Tick", ...isEnabled ? {} : { isEnabled } });
    const pause = (isChecked: boolean): object => ({ name: "clock.pause", title: "Pause", isChecked });
    bridge.responses.set("desktop.commands", { payload: { commands: [tick(false), pause(false)], sequence: 2 } });
    const { host } = start([], [status("clock")]);
    const commands = TestBed.inject(CommandService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const state = (): readonly unknown[] => ["clock.tick", "clock.pause"].map(t => [commands.isEnabled(t), commands.commands().find(u => u.name === t)?.isChecked?.(null) ?? null]);
    const first = state();

    bridge.publishEvent("desktop.commandsChanged", { commands: [tick(true), pause(true)], sequence: 3 });
    const changed = state();
    bridge.publishEvent("desktop.commandsChanged", { commands: [tick(false), pause(false)], sequence: 1 });
    bridge.publishEvent("notes.changed", { commands: [], sequence: 9 });
    bridge.publishEvent("desktop.commandsChanged", { commands: [tick(false)] });
    const afterOlder = state();
    bridge.publishEvent("desktop.commandsChanged", { commands: [pause(true)], sequence: 4 });

    expect(first).toEqual([[false, null], [true, false]]);
    expect(changed).toEqual([[true, null], [true, true]]);
    expect(afterOlder).toEqual(changed);
    expect(state()).toEqual([[false, null], [true, true]]);
    expect(errors.map(t => FailureFixture.of(t, Error).name)).toEqual(["JsonException"]);
  });

  it("keeps a change that arrives before the first answer over the older answer", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    const answer = new Promise<unknown>(t => {
      resolve = t;
    });
    bridge.responses.set("desktop.commands", answer);
    const { host } = start([], [status("clock")]);
    const commands = TestBed.inject(CommandService);
    await vi.waitFor(() => expect(bridge.requests.map(t => t[0])).toContain("desktop.commands"));

    bridge.publishEvent("desktop.commandsChanged", { commands: [{ name: "clock.tick", title: "Tick", isEnabled: false }], sequence: 5 });
    resolve({ payload: { commands: [{ name: "clock.tick", title: "Tick" }], sequence: 4 } });
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(commands.isEnabled("clock.tick")).toBe(false);
    expect(errors).toEqual([]);
  });

  it("takes no command states from an answer that arrives after its connection ended", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    bridge.responses.set("desktop.commands", new Promise<unknown>(t => {
      resolve = t;
    }));
    const { host } = start([], [status("clock")]);
    const commands = TestBed.inject(CommandService);
    await vi.waitFor(() => expect(bridge.requests.map(t => t[0])).toContain("desktop.commands"));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    resolve({ payload: { commands: [{ name: "clock.tick", title: "Tick", isEnabled: false }], sequence: 9 } });
    bridge.responses.set("desktop.commands", { payload: { commands: [{ name: "clock.tick", title: "Tick" }], sequence: 1 } });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(commands.isEnabled("clock.tick")).toBe(true);
    expect(errors).toEqual([]);
  });

  it("disables the runtime commands while the runtime is away and takes a new runtime's first answer whatever its sequence", async () => {
    bridge.responses.set("desktop.commands", { payload: { commands: [{ name: "clock.tick", title: "Tick" }], sequence: 7 } });
    const { host } = start([], [status("clock")]);
    const commands = TestBed.inject(CommandService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const before = commands.isEnabled("clock.tick");

    bridge.responses.set("desktop.commands", { payload: { commands: [{ name: "clock.tick", title: "Tick" }, { name: "clock.reset", title: "Reset" }], sequence: 1 } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    const away = commands.isEnabled("clock.tick");
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect([before, away]).toEqual([true, false]);
    expect([commands.isEnabled("clock.tick"), commands.isEnabled("clock.reset")]).toEqual([true, true]);
  });

  it("shows the window parts' bar items in module order and withdraws a module's items when it no longer activates", async () => {
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerStatusBarItem(new StatusBarItemContribution("notes.count", StatusBarSide.Left, new StatusBarItemState("2 notes")));
      t.registerTopBarAction(new TopBarActionContribution("notes.compose", new TopBarActionState("note_add", "New note", "notes.newNote")));
    });
    const clock = new WindowPartFixture("clock", log, t => {
      t.registerStatusBarItem(new StatusBarItemContribution("clock.ticks", StatusBarSide.Right, new StatusBarItemState("No ticks")));
      t.registerStatusBarItem(new StatusBarItemContribution("clock.zone", StatusBarSide.Left, new StatusBarItemState("UTC")));
      t.registerTopBarAction(new TopBarActionContribution("clock.reset", new TopBarActionState("restart_alt", "Reset", "clock.tick")));
    });
    const { host } = start([
      source("notes", notes, [], [], [], ["notes.count"], ["notes.compose"]),
      source("clock", clock, [], [], [], ["clock.ticks", "clock.zone"], ["clock.reset"])
    ], [status("clock"), status("notes")]);
    const bars = TestBed.inject(BarItemsService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const shown = [bars.leftItems().map(t => t.name), bars.rightItems().map(t => t.name), bars.endActions().map(t => t.name)];

    bridge.responses.set("desktop.modules", { payload: { modules: [status("clock", ModuleState.Failed, "It broke."), status("notes")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(shown).toEqual([["clock.zone", "notes.count"], ["clock.ticks"], ["clock.reset", "notes.compose"]]);
    expect([bars.leftItems().map(t => t.name), bars.rightItems(), bars.endActions().map(t => t.name)]).toEqual([["notes.count"], [], ["notes.compose"]]);
    expect(errors).toEqual([]);
  });

  it("fails a window part that registers a command the runtime part registered, and replaces the commands when the runtime returns", async () => {
    const notes = new WindowPartFixture("notes", log, t => t.registerCommand(new CommandContribution("notes.sync", "Sync", null, null, () => Promise.resolve(null))));
    bridge.responses.set("desktop.commands", { payload: { commands: [{ name: "notes.sync", title: "Sync" }], sequence: 1 } });
    const { host } = start([source("notes", notes, [], [], ["notes.sync"])], [status("notes")]);
    const commands = TestBed.inject(CommandService);
    await vi.waitFor(() => expect(host.failures().length).toBe(1));

    bridge.responses.set("desktop.commands", { payload: { commands: [], sequence: 0 } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(errors.map(t => [(t instanceof WindowPartFailureException ? t.moduleId : null), FailureFixture.of(FailureFixture.of(t, Error).cause, Error).message])).toEqual([["notes", "The command notes.sync is already registered."]]);
    expect(commands.commands().filter(t => !t.name.startsWith("desktop.")).map(t => t.title)).toEqual(["Sync"]);
    expect(host.isCommandRegistered("notes.sync")).toBe(true);
    expect(host.failures().length).toBe(0);
  });

  it("still loads the layout when the runtime does not answer with its modules", async () => {
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
    bridge.responses.set("desktop.modules", { failure: { code: "Unavailable", message: "The runtime did not answer desktop.modules in time." } });
    const layout = TestBed.inject(LayoutService);
    const loaded = vi.spyOn(layout, "loadAsync");
    const host = TestBed.inject(WindowPartHostService);

    await vi.waitFor(() => expect(loaded).toHaveBeenCalledTimes(1));

    expect([host.generation(), host.failures()]).toEqual([1, []]);
    expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["The runtime did not answer desktop.modules in time."]);
  });

  it("opens documents asked for during activation after the layout loads, reports refused ones, and opens later ones at once", async () => {
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      t.openDocument("notes.page", "2", "Page");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);

    await vi.waitFor(() => expect(errors.length).toBe(1));
    host.openDocument("notes", "notes.note", "3", new DocumentHeading("Note 3"), false);

    expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1"), new DocumentTab("notes.note", "3")]);
  });

  it("opens a document right after the instance it names, whether asked for during activation or later", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      t.openDocument("notes.note", "2", "Note 2");
      t.openDocument("notes.note", "3", "Note 3", { after: "1" });
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(3));
    const started = layout.layout().documents.tabs;

    host.openDocument("notes", "notes.note", "4", new DocumentHeading("Note 4"), false, "1");

    expect(started).toEqual([note("1"), note("3"), note("2")]);
    expect(layout.layout().documents.tabs).toEqual([note("1"), note("4"), note("3"), note("2")]);
  });

  it("opens a document without activating it when asked, whether asked for during activation or later", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      t.openDocument("notes.note", "2", "Note 2", { activate: false });
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(2));
    const started = [layout.layout().documents.tabs, layout.layout().documents.active];

    host.openDocument("notes", "notes.note", "3", new DocumentHeading("Note 3"), false, "1", false);

    expect(started).toEqual([[note("1"), note("2")], note("1")]);
    expect([layout.layout().documents.tabs, layout.layout().documents.active]).toEqual([[note("1"), note("3"), note("2")], note("1")]);
  });

  it("changes the heading of a document opened during activation once it opens, and of an open one at once", async () => {
    const note = new DocumentTab("notes.note", "1");
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      t.updateDocument("notes.note", "1", { breadcrumb: ["Notes"] });
      t.updateDocument("notes.note", "2", { title: "Note 2" });
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note]));
    const opened = labels.headingOf(note).text;

    host.updateDocument("notes", "notes.note", "1", "Plan", null);

    expect([opened, labels.headingOf(note).text]).toEqual(["Notes / Note 1", "Notes / Plan"]);
    expect(errors).toEqual([]);
  });

  it("keeps the saved instance tabs a part reopens before its activation ends where they are, closes the rest quietly, and opens one reopened just after as new", async () => {
    const shell = (instance: string): ViewTab => new ViewTab("terminal.shell", instance);
    const registry = new ViewRegistry([new ViewType("terminal.shell", DockSide.Bottom, false, true)], []);
    const base = Layout.createDefault(registry).openView(shell("2"), registry).openView(shell("3"), registry).activate(shell("3"));
    const saved = new TabDropTarget(base.documents.id, 0).place(base, shell("1"));
    const heard: string[] = [];
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.onViewClosed("terminal.shell", u => heard.push(u));
      t.openView("terminal.shell", "1", "pwsh", { breadcrumb: ["Work"] });
    });
    const clock = new WindowPartFixture("clock", log, () => TestBed.inject(WindowPartHostService).openView("terminal", "terminal.shell", "2", new DocumentHeading("bash"), null, null, true));
    const { layout } = start([source("terminal", terminal, [], ["terminal.shell"]), source("clock", clock)], [status("terminal"), status("clock")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockResolvedValue(saved.toJson());

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([shell("1"), shell("2")]));
    TestBed.tick();
    expect([layout.layout().documents.active, layout.layout().isOpen(shell("3"))]).toEqual([shell("2"), false]);
    expect(TestBed.inject(TabLabelService).headingOf(shell("1")).text).toBe("Work / pwsh");
    expect([heard, errors]).toEqual([[], []]);
  });

  it("opens a document that a part asks for after its activation, while a later part still activates at the first start, though the saved layout lacks it", async () => {
    const notes = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    const clock = new WindowPartFixture("clock", log, () => TestBed.inject(WindowPartHostService).openDocument("notes", "notes.note", "2", new DocumentHeading("Note 2"), false));
    const { layout } = start([source("notes", notes), source("clock", clock)], [status("notes"), status("clock")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockResolvedValue(Layout.createDefault(new ViewRegistry([], [])).toJson());

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "2")]));
    expect([log, errors]).toEqual([["activate notes", "activate clock"], []]);
  });

  it("applies the instance changes a part makes while activating once the layout loads, in order, and later ones at once, a front given back among them", async () => {
    const shell = (instance: string): ViewTab => new ViewTab("terminal.shell", instance);
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.openView("terminal.shell", "1", "pwsh");
      t.openView("terminal.shell", "2", "bash");
      t.updateView("terminal.shell", "1", { title: "Build", breadcrumb: ["Work"] });
      t.closeView("terminal.shell", "2");
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.shell"])], [status("terminal")]);
    const labels = TestBed.inject(TabLabelService);
    await vi.waitFor(() => expect(layout.layout().isOpen(shell("1"))).toBe(true));
    const started = [layout.layout().isOpen(shell("2")), labels.headingOf(shell("1")).text];

    host.openView("terminal", "terminal.shell", "3", new DocumentHeading("zsh", ["Home"]), "code", null, true);
    const opened = labels.headingOf(shell("3")).text;
    host.returnView("terminal", "terminal.shell", "3");
    const front = layout.layout().groupOf(shell("3"))?.active;
    host.updateView("terminal", "terminal.shell", "3", "fish", null, ["Projects"]);
    host.closeView("terminal", "terminal.shell", "1");

    expect([started, opened, front]).toEqual([[false, "Work / Build"], "Home / zsh", shell("1")]);
    expect([layout.layout().isOpen(shell("1")), layout.layout().isOpen(shell("3")), labels.of(shell("3")), labels.headingOf(shell("3")).text])
      .toEqual([false, true, new TabLabel("fish", "code"), "Projects / fish"]);
  });

  it("opens a part's instances without expanding a collapsed dock when the part asks not to reveal it, while activating and afterwards", async () => {
    const shell = (instance: string): ViewTab => new ViewTab("terminal.shell", instance);
    const registry = new ViewRegistry([new ViewType("terminal.shell", DockSide.Bottom, false, true)], []);
    const saved = Layout.createDefault(registry).openView(shell("1"), registry).toggleDock(DockSide.Bottom);
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.openView("terminal.shell", "1", "pwsh");
      t.openView("terminal.shell", "2", "zsh", { revealDock: false });
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.shell"])], [status("terminal")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockResolvedValue(saved.toJson());
    await vi.waitFor(() => expect(layout.layout().isOpen(shell("2"))).toBe(true));
    TestBed.tick();
    const early = [layout.layout().dock(DockSide.Bottom).isCollapsed, layout.layout().groupOf(shell("2"))?.active];

    host.openView("terminal", "terminal.shell", "3", new DocumentHeading("bash"), null, null, false);
    const later = [layout.layout().dock(DockSide.Bottom).isCollapsed, layout.layout().groupOf(shell("3"))?.active];
    host.openView("terminal", "terminal.shell", "3", new DocumentHeading("bash"), null, null, true);

    expect([saved.dock(DockSide.Bottom).isCollapsed, early, later]).toEqual([true, [true, shell("2")], [true, shell("3")]]);
    expect([layout.layout().dock(DockSide.Bottom).isCollapsed, errors]).toEqual([false, []]);
  });

  it("shows a part's view without instances asked for while activating once the layout loads, and shows it or hides the dock of its view tabs at once afterwards", async () => {
    const panel = new ViewTab("terminal.panel");
    const shell = new ViewTab("terminal.shell", "1");
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.panel", "Terminal", "terminal", DockSide.Bottom, false, load));
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.showView("terminal.panel");
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.panel", "terminal.shell"])], [status("terminal")]);
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.layout().isOpen(panel)).toBe(true));
    const shown = [layout.layout().groupOf(panel)?.active, layout.layout().dock(DockSide.Bottom).isExpanded];

    host.hideViewDock("terminal", "terminal.panel", null);
    const hidden = layout.layout().dock(DockSide.Bottom).isExpanded;
    const asked = vi.spyOn(TestBed.inject(TabFocusService), "focusContentForModule");
    host.showView("terminal", "terminal.panel");
    const again = layout.layout().dock(DockSide.Bottom).isExpanded;
    host.openView("terminal", "terminal.shell", "1", new DocumentHeading("pwsh"), null, null, true);
    host.hideViewDock("terminal", "terminal.shell", "1");

    expect([shown, hidden, again, asked.mock.calls]).toEqual([[panel, true], false, true, [[panel]]]);
    expect([layout.layout().dock(DockSide.Bottom).isExpanded, layout.layout().isOpen(panel), layout.layout().isOpen(shell), errors]).toEqual([false, true, true, []]);
  });

  for (const [command, isBeside] of [["desktop.splitTabRight", true], ["desktop.splitTabDown", false]] as const)
    it(`runs ${command} for a part's tab, which opens next to the group it was in with the keyboard in its page, also when the part names another tab in the same arguments meanwhile, and refuses it for a tab that closed meanwhile`, async () => {
      const shell = (instance: string): ViewTab => new ViewTab("terminal.shell", instance);
      let splitAsync = (tab: ViewTab): Promise<JsonValue> => Promise.reject(new Error(`terminal isn't active for ${tab.key}.`));
      const terminal = new WindowPartFixture("terminal", log, t => {
        t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
        for (const instance of ["1", "2", "3"])
          t.openView("terminal.shell", instance, `pwsh ${instance}`);
        splitAsync = u => {
          const commandArguments = { tab: u.key };
          const running = t.runCommandAsync(command, commandArguments);
          commandArguments.tab = shell("3").key;
          return running;
        };
      });
      const { host, layout } = start([source("terminal", terminal, [], ["terminal.shell"])], [status("terminal")]);
      layout.setMetrics(LayoutMetricsFixture.standard);
      layout.setViewport(120, 60);
      await vi.waitFor(() => expect(layout.layout().isOpen(shell("3"))).toBe(true));
      const asked = vi.spyOn(TestBed.inject(TabFocusService), "focusContentForModule");
      const boundsOf = (tab: ViewTab): Bounds | undefined => layout.geometry().frames.find(t => t.group.tabs.some(u => u.equals(tab)))?.bounds;

      const result = await splitAsync(shell("2"));
      const [kept, split] = [boundsOf(shell("1")), boundsOf(shell("2"))];
      const placed = [layout.layout().groupOf(shell("1"))?.tabs, layout.layout().groupOf(shell("2"))?.tabs, layout.layout().groupOf(shell("2"))?.active];
      host.closeView("terminal", "terminal.shell", "3");
      const before = layout.layout();
      const refused = await splitAsync(shell("3")).catch((error: unknown) => error);

      expect([result, placed, asked.mock.calls]).toEqual([null, [[shell("1"), shell("3")], [shell("2")], shell("2")], [[shell("2")]]]);
      expect(isBeside ? [split?.y, Number(split?.x) >= Number(kept?.x) + Number(kept?.width)] : [split?.x, Number(split?.y) >= Number(kept?.y) + Number(kept?.height)])
        .toEqual([isBeside ? kept?.y : kept?.x, true]);
      expect(refused).toBeInstanceOf(CommandNotEnabledException);
      expect([layout.layout() === before, errors]).toEqual([true, []]);
    });

  it("reads the dock that holds a part's view tab, with its instance or without, as the person moves it", async () => {
    const panel = new ViewTab("terminal.panel");
    const shell = new ViewTab("terminal.shell", "1");
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.panel", "Terminal", "terminal", DockSide.Bottom, false, load));
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.showView("terminal.panel");
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.panel", "terminal.shell"])], [status("terminal")]);
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.layout().isOpen(panel)).toBe(true));
    const panelDock = host.viewDockOf("terminal.panel", null);
    const shellDock = host.viewDockOf("terminal.shell", "1");
    const before = [panelDock(), shellDock()];

    host.openView("terminal", "terminal.shell", "1", new DocumentHeading("pwsh"), null, null, true);
    const opened = shellDock();
    layout.place(panel, new SideDropTarget(DockSide.Right));
    layout.place(shell, new TabDropTarget(layout.layout().documents.id, 0));

    expect([before, opened, panelDock(), shellDock(), errors]).toEqual([[DockSide.Bottom, null], DockSide.Bottom, DockSide.Right, null, []]);
  });

  it("reads the group that holds a part's view tab, with its instance or without, as it moves, splits off and closes", async () => {
    const panel = new ViewTab("terminal.panel");
    const shell = new ViewTab("terminal.shell", "1");
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.panel", "Terminal", "terminal", DockSide.Bottom, false, load));
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.showView("terminal.panel");
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.panel", "terminal.shell"])], [status("terminal")]);
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.layout().isOpen(panel)).toBe(true));
    const panelGroup = host.viewGroupOf("terminal.panel", null);
    const shellGroup = host.viewGroupOf("terminal.shell", "1");
    const documents = layout.layout().documents.id;
    const before = [panelGroup() === layout.layout().groupOf(panel)?.id.toString(), shellGroup()];

    host.openView("terminal", "terminal.shell", "1", new DocumentHeading("pwsh"), null, null, true);
    const opened = shellGroup();
    const shared = opened === panelGroup();
    const openedGroup = layout.layout().groupOf(shell)?.id ?? expect.unreachable("The shell tab has no group.");
    layout.place(shell, new SplitDropTarget(openedGroup, PanelEdge.Right));
    const split = [shellGroup() === layout.layout().groupOf(shell)?.id.toString(), shellGroup() === opened, panelGroup() === opened];
    layout.place(shell, new TabDropTarget(documents, 0));
    const moved = shellGroup();
    host.closeView("terminal", "terminal.shell", "1");

    expect([before, shared, split, moved, shellGroup(), errors]).toEqual([[true, null], true, [true, false, true], documents.toString(), null, []]);
  });

  it("reads the group that holds each instance of a part's document as it opens, splits off, moves to another group and closes", async () => {
    const firstNote = new DocumentTab("notes.note", "1");
    const secondNote = new DocumentTab("notes.note", "2");
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.layout().isOpen(firstNote)).toBe(true));
    const first = host.documentGroupOf("notes.note", "1");
    const second = host.documentGroupOf("notes.note", "2");
    const documents = layout.layout().documents.id.toString();
    const before = [first(), second()];

    host.openDocument("notes", "notes.note", "2", new DocumentHeading("Note 2"), false);
    const opened = [first(), second()];
    layout.place(secondNote, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));
    const split = second();
    const splitGroup = layout.layout().groupOf(secondNote)?.id ?? expect.unreachable("The second note has no group.");
    const apart = [first(), split === splitGroup.toString(), split === documents];
    layout.place(firstNote, new TabDropTarget(splitGroup, 0));
    const moved = first() === split;
    host.closeDocument("notes", "notes.note", "2");

    expect([before, opened, apart, moved, second(), first() === layout.layout().groupOf(firstNote)?.id.toString(), errors])
      .toEqual([[documents, null], [documents, documents], [documents, true, false], true, null, true, []]);
  });

  it("asks the accent edge for each instance of a part's document while it is open, and drops the ask when the part ends it or the document moves", async () => {
    const firstNote = new DocumentTab("notes.note", "1");
    const secondNote = new DocumentTab("notes.note", "2");
    const thirdNote = new DocumentTab("notes.note", "3");
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      t.openDocument("notes.note", "2", "Note 2");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    const accents = new AccentEdgeFixture(layout, TestBed.inject(AccentEdgeService));
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.layout().isOpen(secondNote)).toBe(true));

    const endFirst = host.showDocumentAccentEdge("notes.note", "1", [AccentEdgeSide.Top], AccentEdgeReach.Card);
    host.showDocumentAccentEdge("notes.note", "2", [AccentEdgeSide.Start, AccentEdgeSide.End], AccentEdgeReach.Content);
    host.showDocumentAccentEdge("notes.note", "3", [AccentEdgeSide.Bottom], AccentEdgeReach.Card);
    const asked = [accents.readActive(firstNote), accents.readActive(secondNote), accents.readActive(thirdNote)];
    endFirst();
    layout.place(secondNote, new SplitDropTarget(layout.layout().documents.id, PanelEdge.Right));

    expect([asked, accents.readActive(firstNote), accents.readActive(secondNote), errors]).toEqual([
      [new AccentEdgeReadingFixture([AccentEdgeSide.Top], AccentEdgeReach.Card), new AccentEdgeReadingFixture([AccentEdgeSide.Start, AccentEdgeSide.End], AccentEdgeReach.Content), null],
      new AccentEdgeReadingFixture([], AccentEdgeReach.Card), new AccentEdgeReadingFixture([], AccentEdgeReach.Card), []
    ]);
  });

  it("asks the dock growth for a part's view tab, with its instance or without, until the part releases it", () => {
    const { host } = start([], []);
    const growth = TestBed.inject(DockGrowthService);

    const releasePanel = host.growViewDock("terminal.panel", null, 12);
    const releaseShell = host.growViewDock("terminal.shell", "1", 20);
    const asked = [growth.minimumOf(new ViewTab("terminal.panel")), growth.minimumOf(new ViewTab("terminal.shell", "1"))];
    releasePanel();
    releaseShell();

    expect([asked, growth.minimumOf(new ViewTab("terminal.panel")), growth.minimumOf(new ViewTab("terminal.shell", "1"))]).toEqual([[12, 20], null, null]);
  });

  it("keeps the window translucent while any part's request holds, and reads the same answer for every part", () => {
    const { host } = start([], []);

    const translucency = TestBed.inject(WindowTranslucencyService);
    const notes = host.requestTranslucentWindow("notes");
    const clock = host.requestTranslucentWindow("clock");
    notes();
    const held = [host.isWindowTranslucent(), translucency.isSeeThrough(new ViewTab("notes.list")), translucency.isSeeThrough(new ViewTab("clock.face"))];
    clock();

    expect([held, host.isWindowTranslucent(), translucency.isTranslucent()]).toEqual([[true, false, true], false, false]);
  });

  it("asks the accent edge for a part's view tab, with its instance or without, until the part ends the ask", async () => {
    const panel = new ViewTab("terminal.panel");
    const shell = new ViewTab("terminal.shell", "1");
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.panel", "Terminal", "terminal", DockSide.Bottom, false, load));
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.showView("terminal.panel");
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.panel", "terminal.shell"])], [status("terminal")]);
    const accents = new AccentEdgeFixture(layout, TestBed.inject(AccentEdgeService));
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.layout().isOpen(panel)).toBe(true));
    host.openView("terminal", "terminal.shell", "1", new DocumentHeading("pwsh"), null, null, true);
    layout.place(shell, new TabDropTarget(layout.layout().documents.id, 0));

    const endPanel = host.showViewAccentEdge("terminal.panel", null, [AccentEdgeSide.Top], AccentEdgeReach.Card);
    const endShell = host.showViewAccentEdge("terminal.shell", "1", [AccentEdgeSide.Start, AccentEdgeSide.End], AccentEdgeReach.Content);
    const asked = [accents.read(panel), accents.read(shell)];
    endPanel();
    endShell();

    expect([asked, accents.read(panel), accents.read(shell), errors]).toEqual([
      [new AccentEdgeReadingFixture([AccentEdgeSide.Top], AccentEdgeReach.Card), new AccentEdgeReadingFixture([AccentEdgeSide.Start, AccentEdgeSide.End], AccentEdgeReach.Content)],
      new AccentEdgeReadingFixture([], AccentEdgeReach.Card), new AccentEdgeReadingFixture([], AccentEdgeReach.Card), []
    ]);
  });

  it("drops the instance changes of a part whose activation fails", async () => {
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.openView("terminal.shell", "1", "pwsh");
      throw new Error("It did not start.");
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.shell"])], [status("terminal")]);

    await vi.waitFor(() => expect(host.generation()).toBe(1));
    await vi.waitFor(() => expect(errors.length).toBe(1));
    expect(layout.layout().isOpen(new ViewTab("terminal.shell", "1"))).toBe(false);
  });

  it("opens no document that a part whose activation fails asked for during it", async () => {
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      throw new Error("It did not start.");
    });
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerDocument(new DocumentContribution("tasks.note", load));
      t.openDocument("tasks.note", "1", "Task 1");
    });
    const { layout } = start([source("notes", notes), source("tasks", tasks)], [status("notes"), status("tasks")]);

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("tasks.note", "1")]));
    expect(errors.length).toBe(1);
  });

  it("opens no document that a part asked for during a failed activation once it activates on reconnect, when the connection ended before the layout loaded", async () => {
    let attempts = 0;
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      attempts += 1;
      if (attempts === 1) {
        t.openDocument("notes.note", "1", "Note 1");
        throw new Error("It did not start.");
      }
    });
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerDocument(new DocumentContribution("tasks.note", load));
      t.openDocument("tasks.note", "1", "Task 1");
    });
    tasks.onReconnect = () => true;
    const { host, layout } = start([source("notes", notes), source("tasks", tasks)], [status("notes"), status("tasks")]);
    const { read, release } = holdRead();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    read.mockResolvedValueOnce(null);
    release(new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime."));
    await vi.waitFor(() => expect(errors.length).toBe(2));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("tasks.note", "1")]));
    expect([attempts, errors.length]).toEqual([2, 2]);
  });

  it("updates and closes no document that a part whose activation fails asked for before the layout loaded", async () => {
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.updateDocument("notes.note", "1", { title: "Note 1" });
      t.closeDocument("notes.note", "2");
      throw new Error("It did not start.");
    });
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerDocument(new DocumentContribution("tasks.note", load));
      t.openDocument("tasks.note", "1", "Task 1");
    });
    const { layout } = start([source("notes", notes), source("tasks", tasks)], [status("notes"), status("tasks")]);
    const opener = TestBed.inject(DocumentOpenerService);
    const updated = vi.spyOn(opener, "update");
    const closed = vi.spyOn(opener, "close");

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("tasks.note", "1")]));
    expect([updated.mock.calls, closed.mock.calls, errors.length]).toEqual([[], [], 1]);
  });

  it("updates and closes no document that a part asked for before the layout loaded once it deactivates, when the connection ended first and it activates again on reconnect", async () => {
    let attempts = 0;
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      attempts += 1;
      if (attempts === 1) {
        t.updateDocument("notes.note", "1", { title: "Note 1" });
        t.closeDocument("notes.note", "2");
      }
    });
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerDocument(new DocumentContribution("tasks.note", load));
      t.openDocument("tasks.note", "1", "Task 1");
    });
    tasks.onReconnect = () => true;
    const { host, layout } = start([source("notes", notes), source("tasks", tasks)], [status("notes"), status("tasks")]);
    const opener = TestBed.inject(DocumentOpenerService);
    const updated = vi.spyOn(opener, "update");
    const closed = vi.spyOn(opener, "close");
    const { read, release } = holdRead();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    read.mockResolvedValueOnce(null);
    release(new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime."));
    await vi.waitFor(() => expect(errors.length).toBe(1));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("tasks.note", "1")]));
    expect([attempts, updated.mock.calls, closed.mock.calls, errors.length]).toEqual([2, [], [], 1]);
  });

  it("opens no view that a part asked for during a failed activation once it activates on reconnect, when the connection ended before the layout loaded", async () => {
    let attempts = 0;
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      attempts += 1;
      if (attempts === 1) {
        t.openView("terminal.shell", "1", "pwsh");
        throw new Error("It did not start.");
      }
    });
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerDocument(new DocumentContribution("tasks.note", load));
      t.openDocument("tasks.note", "1", "Task 1");
    });
    tasks.onReconnect = () => true;
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.shell"]), source("tasks", tasks)], [status("terminal"), status("tasks")]);
    const { read, release } = holdRead();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    read.mockResolvedValueOnce(null);
    release(new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime."));
    await vi.waitFor(() => expect(errors.length).toBe(2));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("tasks.note", "1")]));
    expect([attempts, layout.layout().isOpen(new ViewTab("terminal.shell", "1")), errors.length]).toEqual([2, false, 2]);
  });

  it("tells a part when the person closes one of its instance tabs, and never once the part deactivates or the window goes away", async () => {
    const shell = (instance: string): ViewTab => new ViewTab("terminal.shell", instance);
    const heard: string[] = [];
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.onViewClosed("terminal.shell", u => heard.push(u));
      ["1", "2", "3"].forEach(u => t.openView("terminal.shell", u, `Shell ${u}`));
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.shell"])], [status("terminal")]);
    await vi.waitFor(() => expect(layout.layout().isOpen(shell("3"))).toBe(true));
    TestBed.tick();
    layout.close(shell("1"));
    TestBed.tick();

    bridge.responses.set("desktop.modules", { payload: { modules: [status("terminal", ModuleState.Failed, "It broke.")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    TestBed.tick();
    layout.close(shell("2"));
    TestBed.tick();
    TestBed.resetTestingModule();

    expect(heard).toEqual(["1"]);
    expect(log).toEqual(["activate terminal", "deactivate terminal"]);
  });

  it("tells a reactivated part of the instance tabs the person closed while it was inactive, and leaves them closed when it reopens them", async () => {
    const shell = (instance: string): ViewTab => new ViewTab("terminal.shell", instance);
    const heard: string[] = [];
    const terminal = new WindowPartFixture("terminal", log, t => {
      t.registerView(new ViewContribution("terminal.shell", "Terminal", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.onViewClosed("terminal.shell", u => heard.push(u));
      ["1", "2"].forEach(u => t.openView("terminal.shell", u, `Shell ${u}`));
    });
    const { host, layout } = start([source("terminal", terminal, [], ["terminal.shell"])], [status("terminal")]);
    await vi.waitFor(() => expect(layout.layout().isOpen(shell("2"))).toBe(true));
    TestBed.tick();
    bridge.responses.set("desktop.modules", { payload: { modules: [status("terminal", ModuleState.Failed, "It broke.")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    TestBed.tick();
    layout.close(shell("2"));
    TestBed.tick();
    const inactive = [...heard];

    bridge.responses.set("desktop.modules", { payload: { modules: [status("terminal")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(3));
    TestBed.tick();

    expect(inactive).toEqual([]);
    expect([layout.layout().isOpen(shell("1")), layout.layout().isOpen(shell("2"))]).toEqual([true, false]);
    expect(heard).toEqual(["2"]);
    expect(log).toEqual(["activate terminal", "deactivate terminal", "activate terminal"]);
  });

  it("gives the registry each view's default group and order, so a new layout orders one group's tabs across modules", async () => {
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerView(new ViewContribution("tasks.list", "Tasks", "task", DockSide.Right, true, load, undefined, { defaultOrder: 10 }));
      t.registerView(new ViewContribution("tasks.pages", "Pages", "article", DockSide.Right, true, load, undefined, { defaultOrder: 30 }));
      t.registerView(new ViewContribution("tasks.plans", "Plans", "list", DockSide.Right, true, load, undefined, { defaultGroup: 1, defaultOrder: 10 }));
    });
    const git = new WindowPartFixture("git", log, t => {
      t.registerView(new ViewContribution("git.branches", "Git", "branch", DockSide.Right, true, load, undefined, { defaultGroup: 0, defaultOrder: 20 }));
    });
    const { layout } = start([source("tasks", tasks, [], ["tasks.list", "tasks.pages", "tasks.plans"], [], [], [], [], []), source("git", git, [], ["git.branches"], [], [], [], [], [])],
      [status("tasks"), status("git")]);

    await vi.waitFor(() => expect(layout.registry().hasView("git.branches")).toBe(true));

    expect([layout.registry().view("git.branches"), layout.registry().view("tasks.plans")])
      .toEqual([new ViewType("git.branches", DockSide.Right, true, false, null, false, 0, 20), new ViewType("tasks.plans", DockSide.Right, true, false, null, false, 1, 10)]);
    expect(Layout.createDefault(layout.registry()).dock(DockSide.Right).root?.groups.map(t => t.tabs.map(u => u.name)))
      .toEqual([["tasks.list", "git.branches", "tasks.pages"], ["tasks.plans"]]);
  });

  it("places the views and collapses the docks as the app's layout says, over the modules' places, so a fresh start and Reset the layout open it", async () => {
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerView(new ViewContribution("tasks.explorer", "Explorer", "folder", DockSide.Left, true, load, undefined, { defaultOrder: 10 }));
      t.registerView(new ViewContribution("tasks.list", "Tasks", "task", DockSide.Right, true, load, undefined, { defaultOrder: 10 }));
      t.registerView(new ViewContribution("tasks.activity", "Activity", "list", DockSide.Bottom, true, load));
    });
    const git = new WindowPartFixture("git", log, t => {
      t.registerView(new ViewContribution("git.branches", "Git", "branch", DockSide.Right, true, load, undefined, { defaultGroup: 0, defaultOrder: 20 }));
    });
    const { layout } = start([source("tasks", tasks, [], ["tasks.explorer", "tasks.list", "tasks.activity"], [], [], [], [], []), source("git", git, [], ["git.branches"], [], [], [], [], [])],
      [status("tasks"), status("git")], { views: { "git.branches": { side: "Left", group: 0, order: 20 } }, collapsedDocks: ["Bottom"] });
    const groups = (): readonly string[] => Object.values(DockSide).flatMap(side => (layout.layout().dock(side).root?.groups ?? [])
      .map(t => `${side}: ${t.tabs.map(u => u.name).join(", ")}, showing ${t.active?.name ?? "none"}${layout.layout().dock(side).isCollapsed ? ", collapsed" : String.empty}`));
    const fresh = ["Left: tasks.explorer, git.branches, showing tasks.explorer", "Right: tasks.list, showing tasks.list", "Bottom: tasks.activity, showing tasks.activity, collapsed"];

    await vi.waitFor(() => expect(groups()).toEqual(fresh));
    expect(layout.registry().view("git.branches")).toEqual(new ViewType("git.branches", DockSide.Left, true, false, null, false, 0, 20));
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(160, 80);
    layout.toggleDock(DockSide.Bottom);
    layout.close(new ViewTab("git.branches"));
    expect(groups()).toEqual(["Left: tasks.explorer, showing tasks.explorer", "Right: tasks.list, showing tasks.list", "Bottom: tasks.activity, showing tasks.activity"]);
    layout.reset();

    expect(groups()).toEqual(fresh);
  });

  it("opens a saved layout as it was saved over the app's layout, with the views in their saved places and the bottom dock open, until Reset the layout", async () => {
    const tasks = new WindowPartFixture("tasks", log, t => {
      t.registerView(new ViewContribution("tasks.explorer", "Explorer", "folder", DockSide.Left, true, load, undefined, { defaultOrder: 10 }));
      t.registerView(new ViewContribution("tasks.list", "Tasks", "task", DockSide.Right, true, load, undefined, { defaultOrder: 10 }));
      t.registerView(new ViewContribution("tasks.activity", "Activity", "list", DockSide.Bottom, true, load));
    });
    const git = new WindowPartFixture("git", log, t => {
      t.registerView(new ViewContribution("git.branches", "Git", "branch", DockSide.Right, true, load, undefined, { defaultGroup: 0, defaultOrder: 20 }));
    });
    const { layout } = start([source("tasks", tasks, [], ["tasks.explorer", "tasks.list", "tasks.activity"], [], [], [], [], []), source("git", git, [], ["git.branches"], [], [], [], [], [])],
      [status("tasks"), status("git")], { views: { "git.branches": { side: "Left", group: 0, order: 20 } }, collapsedDocks: ["Bottom"] });
    void TestBed.inject(LayoutStoreService).writeAsync(Layout.createDefault(new ViewRegistry([new ViewType("tasks.explorer", DockSide.Left, true, false, null, false, 0, 10),
      new ViewType("tasks.list", DockSide.Right, true, false, null, false, 0, 10), new ViewType("git.branches", DockSide.Right, true, false, null, false, 0, 20),
      new ViewType("tasks.activity", DockSide.Bottom, true)], [])).toJson());
    const groups = (): readonly string[] => Object.values(DockSide).flatMap(side => (layout.layout().dock(side).root?.groups ?? [])
      .map(t => `${side}: ${t.tabs.map(u => u.name).join(", ")}, showing ${t.active?.name ?? "none"}${layout.layout().dock(side).isCollapsed ? ", collapsed" : String.empty}`));

    await vi.waitFor(() => expect(groups()).toEqual(["Left: tasks.explorer, showing tasks.explorer", "Right: tasks.list, git.branches, showing tasks.list",
      "Bottom: tasks.activity, showing tasks.activity"]));
    layout.reset();

    expect(groups()).toEqual(["Left: tasks.explorer, git.branches, showing tasks.explorer", "Right: tasks.list, showing tasks.list",
      "Bottom: tasks.activity, showing tasks.activity, collapsed"]);
  });

  it("lists the views in module order after an earlier module turns on later, so Reset the layout orders them as a fresh start does", async () => {
    const tasks = new WindowPartFixture("tasks", log, t => t.registerView(new ViewContribution("tasks.list", "Tasks", "task", DockSide.Right, true, load)));
    const git = new WindowPartFixture("git", log, t => t.registerView(new ViewContribution("git.branches", "Git", "branch", DockSide.Right, true, load)));
    const { host, layout } = start([source("tasks", tasks, [], ["tasks.list"], [], [], [], [], []), source("git", git, [], ["git.branches"], [], [], [], [], [])],
      [{ ...status("tasks", ModuleState.Off), switchSetting: "tasks.enabled" }, status("git")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.publishEvent("desktop.modulesChanged", { modules: [status("tasks"), status("git")] });
    await vi.waitFor(() => expect(layout.registry().view("tasks.list").isShownByDefault).toBe(true));
    layout.reset();

    expect(layout.registry().views.map(t => t.name)).toEqual(["tasks.list", "git.branches"]);
    expect(layout.layout().dock(DockSide.Right).root?.groups.map(t => [t.tabs.map(u => u.name), t.active?.name])).toEqual([[["tasks.list", "git.branches"], "tasks.list"]]);
  });

  it.each(EffectCase.all())("lets a part call $name from an effect without the effect depending on the window's state", async row => {
    bridge.responses.set("desktop.postNotification", { payload: { id: "n1" } });
    bridge.responses.set("desktop.dismissNotification", { payload: null });
    let compose: TopBarAction | null = null;
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
      t.registerView(new ViewContribution("notes.shell", "Shell", "terminal", DockSide.Bottom, false, load, undefined, { hasInstances: true }));
      t.registerDocument(new DocumentContribution("notes.note", load, undefined, { tabRowPlace: "notes.tabRow" }));
      compose = t.registerTopBarAction(new TopBarActionContribution("notes.compose", new TopBarActionState("note_add", "New note", "notes.newNote")));
      t.openDocument("notes.note", "1", "Note 1");
      t.openView("notes.shell", "1", "Shell 1");
    });
    const { host } = start([source("notes", notes, [], ["notes.list", "notes.shell"], [], [], ["notes.compose"], ["notes.saved"])], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;
    if (Object.isNullOrUndefined(context) || Object.isNull(compose))
      throw new Error("The notes part has no context or top bar action.");
    const call = await row.prepareAsync(context, compose);
    const rerun = signal(0);
    let runs = 0;
    const settleAsync = async (): Promise<void> => {
      for (let tick = 0; tick < 3; tick++) {
        TestBed.tick();
        await Promise.resolve();
      }
    };

    const watch = effect(() => {
      runs += 1;
      rerun();
      call(context);
    }, { injector: TestBed.inject(EnvironmentInjector) });
    await settleAsync();
    rerun.set(1);
    await settleAsync();
    row.change(context, bridge);
    await settleAsync();
    watch.destroy();

    expect([runs, errors]).toEqual([2, []]);
  });

  it("marks a part's renamable views and documents in the registry, and tells it each title a person keeps", async () => {
    const heard: string[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, false, load, undefined, { hasInstances: true, isRenamable: true }));
      t.registerDocument(new DocumentContribution("notes.note", load, undefined, { isRenamable: true }));
      t.registerDocument(new DocumentContribution("notes.page", load));
      t.onTabRenamed("notes.list", (u, v) => heard.push(`list ${u} ${v}`));
      t.onTabRenamed("notes.note", (u, v) => heard.push(`note ${u} ${v}`));
    });
    const { layout } = start([source("notes", part, [], ["notes.list"], [], [], [], [], ["notes.note", "notes.page"])], [status("notes")]);
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.registry().hasDocument("notes.page")).toBe(true));
    const [list, note] = [new ViewTab("notes.list", "1"), new DocumentTab("notes.note", "2")];
    layout.openView(list);
    layout.openDocument(note);
    const renames = TestBed.inject(TabRenameService);
    renames.begin(list);
    renames.keep("Inbox");
    renames.begin(note);
    renames.keep("Plans");

    expect([layout.registry().isRenamableView("notes.list"), layout.registry().isRenamableDocument("notes.note"), layout.registry().isRenamableDocument("notes.page")])
      .toEqual([true, true, false]);
    expect(heard).toEqual(["list 1 Inbox", "note 2 Plans"]);
  });

  it("marks a part's work-dot documents in the registry", async () => {
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load, undefined, { showsWorkDot: true }));
      t.registerDocument(new DocumentContribution("notes.page", load));
    });
    const { layout } = start([source("notes", part, [], [], [], [], [], [], ["notes.note", "notes.page"])], [status("notes")]);
    await vi.waitFor(() => expect(layout.registry().hasDocument("notes.page")).toBe(true));

    expect([layout.registry().showsWorkDot("notes.note"), layout.registry().showsWorkDot("notes.page")]).toEqual([true, false]);
  });

  it("asks a part's close check before the person closes its document's tab, and stops asking once the part is withdrawn", async () => {
    const asked: string[] = [];
    let withdraw: () => void = () => undefined;
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      withdraw = t.registerCloseCheck("notes.note", u => Promise.resolve(asked.push(u) < 0));
    });
    const { layout } = start([source("notes", part, [], [], [], [], [], [], ["notes.note"])], [status("notes")]);
    layout.setMetrics(LayoutMetricsFixture.standard);
    layout.setViewport(120, 60);
    await vi.waitFor(() => expect(layout.registry().hasDocument("notes.note")).toBe(true));
    const note = new DocumentTab("notes.note", "2");
    layout.openDocument(note);
    const checks = TestBed.inject(CloseCheckService);
    let closes = 0;
    const done = (): void => {
      closes += 1;
    };

    checks.close([note], done);
    await vi.waitFor(() => expect(closes).toBe(1));
    const kept = layout.layout().isOpen(note);
    withdraw();
    checks.close([note], done);

    expect([kept, layout.layout().isOpen(note), asked]).toEqual([true, false, ["2"]]);
  });

  it("gives the registry the preferred width of each of a part's views and documents that declares one", async () => {
    const part = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, false, load, undefined, { preferredWidth: 60 }));
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.registerDocument(new DocumentContribution("notes.page", load, undefined, { preferredWidth: 55.5 }));
    });
    const { layout } = start([source("notes", part, [], ["notes.list"], [], [], [], [], ["notes.note", "notes.page"])], [status("notes")]);
    await vi.waitFor(() => expect(layout.registry().hasDocument("notes.page")).toBe(true));

    expect(["notes.list", "notes.note", "notes.page"].map(t => layout.registry().preferredWidth(t))).toEqual([60, null, 55.5]);
  });

  it("tells a part when the person closes one of its document tabs, and never of one it closed itself, once it deactivates or when the window goes away", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const heard: string[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.onDocumentClosed("notes.note", u => heard.push(u));
      ["1", "2", "3", "4"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(layout.layout().isOpen(note("4"))).toBe(true));
    TestBed.tick();
    layout.close(note("1"));
    host.closeDocument("notes", "notes.note", "2");
    TestBed.tick();

    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes", ModuleState.Failed, "It broke.")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    TestBed.tick();
    const open = layout.layout().documents.tabs;
    layout.close(note("3"));
    TestBed.tick();
    TestBed.resetTestingModule();

    expect(open).toEqual([note("3"), note("4")]);
    expect(heard).toEqual(["1"]);
    expect(log).toEqual(["activate notes", "deactivate notes"]);
  });

  it("groups documents a part opens while it starts, and ones asked for before the saved layout is read, after the ones opened before the request and without one opened after it", async () => {
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["1", "2", "3"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
      t.openTabGroup("notes.note", { name: "Trip", color: "Red", instances: ["1", "3"] });
    });
    let read: (value: JsonValue | null) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    host.openDocument("notes", "notes.note", "4", new DocumentHeading("Note 4"), false);
    host.openTabGroup("notes", "notes.note", { name: "Home", color: "Blue", instances: ["2", "4", "5"] });
    host.openTabGroup("notes", "notes.note", { name: "Early", color: "Teal", instances: ["5"] });
    host.openDocument("notes", "notes.note", "5", new DocumentHeading("Note 5"), false);
    read(null);
    await vi.waitFor(() => expect(layout.layout().isOpen(new DocumentTab("notes.note", "5"))).toBe(true));
    const started = layout.tabSets().sets.map(t => [t.name, t.keys]);
    host.openTabGroup("notes", "notes.note", { name: "Work", color: "Green", instances: ["4"] });

    expect(layout.tabSets().sets.map(t => [t.name, t.color, t.keys])).toEqual([
      ["Trip", "Red", [new DocumentTab("notes.note", "1").key, new DocumentTab("notes.note", "3").key]],
      ["Home", "Blue", [new DocumentTab("notes.note", "2").key]],
      ["Work", "Green", [new DocumentTab("notes.note", "4").key]]
    ]);
    expect(started).toEqual([
      ["Trip", [new DocumentTab("notes.note", "1").key, new DocumentTab("notes.note", "3").key]],
      ["Home", [new DocumentTab("notes.note", "2").key, new DocumentTab("notes.note", "4").key]]
    ]);
    expect(errors).toEqual([]);
  });

  it("keeps the saved groups when a part groups its documents again as it starts, and when it fails to start again", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = ["1", "2", "3"].reduce((current, t) => current.openDocument(note(t)), Layout.createDefault(new ViewRegistry([], [])));
    let activations = 0;
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["1", "2", "3", "4"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
      t.openTabGroup("notes.note", { name: "Trip", color: "Red", instances: ["1", "2"] });
      t.openTabGroup("notes.note", { name: "Gone", color: "Red", instances: ["4"] });
      activations++;
      if (activations > 1)
        throw new Error("It did not start.");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockResolvedValue(
      { ...saved.toJson(), tabSets: [{ id: "mine", name: "Mine", color: "Blue", folded: false, tabs: [note("2").key, note("3").key] }] });
    const sets = (): readonly (readonly [string, readonly string[]])[] => layout.tabSets().sets.map(t => [t.name, t.keys]);
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(3));
    const started = sets();
    for (const state of [status("notes", ModuleState.Failed, "It broke."), status("notes")]) {
      const generation = host.generation();
      bridge.responses.set("desktop.modules", { payload: { modules: [state] } });
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
      await vi.waitFor(() => expect(host.generation()).toBe(generation + 1));
    }

    expect([activations, started, sets()]).toEqual([2, [["Mine", [note("2").key, note("3").key]]], [["Mine", [note("2").key, note("3").key]]]]);
  });

  it("tells a reactivated part of the document tabs the person closed while it was inactive, and leaves them closed when it reopens them", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const heard: string[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.onDocumentClosed("notes.note", u => heard.push(u));
      ["1", "2"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(layout.layout().isOpen(note("2"))).toBe(true));
    TestBed.tick();
    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes", ModuleState.Failed, "It broke.")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    TestBed.tick();
    layout.close(note("2"));
    TestBed.tick();
    const inactive = [...heard];

    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(3));
    TestBed.tick();

    expect(inactive).toEqual([]);
    expect(layout.layout().documents.tabs).toEqual([note("1")]);
    expect(heard).toEqual(["2"]);
    expect(log).toEqual(["activate notes", "deactivate notes", "activate notes"]);
  });

  it("forgets a close no listener heard once the part opens that document again, so its next activation hears nothing of it", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const heard: string[] = [];
    let activations = 0;
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      activations += 1;
      if (activations > 1)
        t.onDocumentClosed("notes.note", u => heard.push(u));
      t.openDocument("notes.note", "1", "Note 1");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(layout.layout().isOpen(note("1"))).toBe(true));
    TestBed.tick();
    layout.close(note("1"));
    TestBed.tick();
    host.openDocument("notes", "notes.note", "1", new DocumentHeading("Note 1"), false);
    TestBed.tick();

    for (const [generation, state] of [[2, ModuleState.Failed], [3, ModuleState.Active]] as const) {
      bridge.responses.set("desktop.modules", { payload: { modules: [status("notes", state, state === ModuleState.Failed ? "It broke." : null)] } });
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
      await vi.waitFor(() => expect(host.generation()).toBe(generation));
      TestBed.tick();
    }

    expect(layout.layout().documents.tabs).toEqual([note("1")]);
    expect(heard).toEqual([]);
    expect(log).toEqual(["activate notes", "deactivate notes", "activate notes"]);
  });

  it("lists a part's open document instances once its activation ends, the saved ones among them, at once after it, and nothing for a part whose activation fails", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("1")).openDocument(note("3"));
    const lists: (readonly string[] | null)[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["1", "2"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
      void t.listOpenDocumentsAsync("notes.note").then(u => lists.push(u));
    });
    const failing = new WindowPartFixture("clock", log, t => {
      void t.listOpenDocumentsAsync("clock.note").then(u => lists.push(u));
      throw new Error("It broke.");
    });
    const { host } = start([source("notes", part), source("clock", failing)], [status("notes"), status("clock")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockResolvedValue(saved.toJson());
    await vi.waitFor(() => expect(lists).toHaveLength(2));
    const later = await host.listOpenDocumentsAsync("notes", "notes.note");

    expect(lists).toEqual([null, ["1", "3"]]);
    expect(later).toEqual(["1", "3"]);
  });

  it("lists a continuing part's open documents at once after the runtime starts again, then takes back the parts after it", async () => {
    const lists: (readonly string[] | null)[] = [];
    let listAsync = (): Promise<readonly string[] | null> => Promise.resolve(null);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      listAsync = () => {
        ["1", "2"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
        return t.listOpenDocumentsAsync("notes.note");
      };
    });
    part.onReconnect = async () => {
      lists.push(await listAsync());
      return true;
    };
    const messages: JsonValue[] = [];
    let readAsync = (): Promise<JsonValue> => Promise.reject(new Error("chats isn't active."));
    const chats = new WindowPartFixture("chats", log, t => {
      readAsync = () => t.requestAsync("chats.read", null);
    });
    chats.onReconnect = async () => {
      messages.push(await readAsync());
      return true;
    };
    const { host, layout } = start([source("notes", part), source("chats", chats), source("clock", new WindowPartFixture("clock", log))],
      [status("notes"), status("chats"), status("clock", ModuleState.Failed, "It broke.")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes"), status("chats"), status("clock")] } });
    bridge.responses.set("chats.read", { payload: ["Sent meanwhile"] });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(lists).toEqual([["1", "2"]]);
    expect(messages).toEqual([["Sent meanwhile"]]);
    expect(log).toEqual(["activate notes", "activate chats", "reconnect notes", "reconnect chats", "activate clock"]);
    expect(host.failures()).toEqual([]);
    expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1"), new DocumentTab("notes.note", "2")]);
  });

  it("lists no open documents for a continuing part while the saved layout isn't read, and answers what it asked at its activation once it is", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("1")).openDocument(note("3"));
    const lists: (readonly string[] | null)[] = [];
    let listAsync = (): Promise<readonly string[] | null> => Promise.resolve(null);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      listAsync = () => t.listOpenDocumentsAsync("notes.note");
      void listAsync().then(u => lists.push(u));
    });
    part.onReconnect = async () => {
      lists.push(await listAsync());
      return true;
    };
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    const read = vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync")
      .mockRejectedValueOnce(new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime."))
      .mockResolvedValue(saved.toJson());
    await vi.waitFor(() => expect(errors.map(t => RuntimeDisconnectedException.isIn(t))).toEqual([true]));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(lists).toHaveLength(2));

    expect(lists).toEqual([null, ["1", "3"]]);
    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect(layout.layout().documents.tabs).toEqual([note("1"), note("3")]);
    expect(host.generation()).toBe(2);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("lists a part's open documents only once its activation ends when it is built again, one it opened after asking among them", async () => {
    const lists: (readonly string[] | null)[] = [];
    let activations = 0;
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      activations += 1;
      if (activations > 1)
        void t.listOpenDocumentsAsync("notes.note").then(u => lists.push(u));
      t.openDocument("notes.note", String(activations), `Note ${activations}`);
    });
    const { host } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(lists).toHaveLength(1));

    expect(lists).toEqual([["1", "2"]]);
    expect(log).toEqual(["activate notes", "reconnect notes", "deactivate notes", "activate notes"]);
  });

  it("lists at once the documents of a continuing part whose activation was the last thing before the runtime went away again", async () => {
    const lists: (readonly string[] | null)[] = [];
    let listAsync = (): Promise<readonly string[] | null> => Promise.resolve(null);
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      listAsync = () => t.listOpenDocumentsAsync("notes.note");
    });
    notes.onReconnect = async () => {
      lists.push(await listAsync());
      return true;
    };
    const clock = new WindowPartFixture("clock", log, () => {
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
    });
    clock.onReconnect = () => true;
    const { host, layout } = start([source("notes", notes), source("clock", clock)],
      [status("notes", ModuleState.Failed, "It broke."), status("clock", ModuleState.Failed, "It broke.")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes"), status("clock")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(lists).toEqual([["1"]]);
    expect(log).toEqual(["activate notes", "activate clock", "reconnect notes", "reconnect clock"]);
    expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1")]);
  });

  it("restores the saved documents a part opens during activation with the saved active one, leaves out one the layout lacks, and opens it when asked later", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("1")).openDocument(note("2")).openDocument(note("3")).activate(note("1"));
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["1", "2", "3", "4"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockResolvedValue(saved.toJson());
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(3));
    const restored = [layout.layout().documents.tabs, layout.layout().documents.active];

    host.openDocument("notes", "notes.note", "4", new DocumentHeading("Note 4"), false);

    expect(restored).toEqual([[note("1"), note("2"), note("3")], note("1")]);
    expect(TestBed.inject(TabLabelService).of(note("3")).title).toBe("Note 3");
    expect([layout.layout().documents.tabs, layout.layout().documents.active]).toEqual([[note("1"), note("2"), note("3"), note("4")], note("4")]);
  });

  it("opens a document asked for after activation but before the saved layout is read, right after the instance it names, and still leaves out a start open the layout lacks", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("1")).openDocument(note("2"));
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["1", "3"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
    });
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    host.openDocument("notes", "notes.note", "4", new DocumentHeading("Note 4"), false, "1");
    host.keepDocument("notes", "notes.note", "1");
    host.updateDocument("notes", "notes.note", "1", "First note", ["Notes"]);
    read(saved.toJson());

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note("1"), note("4"), note("2")]));
    expect(layout.layout().documents.active).toEqual(note("4"));
    expect(TestBed.inject(TabLabelService).headingOf(note("1")).text).toBe("Notes / First note");
  });

  async function openedWhileLoadingAsync(asks: readonly ("settings" | "page")[], saved: Layout): Promise<readonly [readonly Tab[], Tab | null]> {
    const part = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    for (const ask of asks)
      if (ask === "settings")
        layout.openDocument(ShellDocuments.settingsTab);
      else
        host.openDocument("notes", "notes.note", "1", new DocumentHeading("Note 1"), false);
    read(saved.toJson());
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(2));
    return [layout.layout().documents.tabs, layout.layout().documents.active];
  }

  it("brings to the front a module's document asked for while the saved layout loads, after the shell opened Settings, both in the layout", async () => {
    const note = new DocumentTab("notes.note", "1");
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(ShellDocuments.settingsTab).openDocument(note);

    expect(await openedWhileLoadingAsync(["settings", "page"], saved)).toEqual([[ShellDocuments.settingsTab, note], note]);
  });

  it("brings Settings to the front when the shell opens it while the saved layout loads, after a module asked for its document, both in the layout", async () => {
    const note = new DocumentTab("notes.note", "1");
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(ShellDocuments.settingsTab).openDocument(note);

    expect(await openedWhileLoadingAsync(["page", "settings"], saved)).toEqual([[ShellDocuments.settingsTab, note], ShellDocuments.settingsTab]);
  });

  it("opens Settings, then a module's document, asked for while the saved layout loads, in that order with the document in front, when the layout holds neither", async () => {
    const note = new DocumentTab("notes.note", "1");

    expect(await openedWhileLoadingAsync(["settings", "page"], Layout.createDefault(new ViewRegistry([], [])))).toEqual([[ShellDocuments.settingsTab, note], note]);
  });

  it("opens a module's document, then Settings, asked for while the saved layout loads, in that order with Settings in front, when the layout holds neither", async () => {
    const note = new DocumentTab("notes.note", "1");

    expect(await openedWhileLoadingAsync(["page", "settings"], Layout.createDefault(new ViewRegistry([], [])))).toEqual([[note, ShellDocuments.settingsTab], ShellDocuments.settingsTab]);
  });

  it("keeps the active document when the runtime is ready again, and adds a document the parts open while reactivating that is not open", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["1", "2"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    expect(layout.layout().documents.active).toEqual(note("2"));
    layout.close(note("2"));
    layout.activate(note("1"));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(layout.layout().documents.tabs).toEqual([note("1"), note("2")]);
    expect(layout.layout().documents.active).toEqual(note("1"));
  });

  it("brings to the front a document a part that keeps running opens while the window reconnects, whether its tab is open behind the active one or new", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["1", "2"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const reconnectOpeningAsync = async (instance: string, generation: number): Promise<readonly [readonly DocumentTab[], DocumentTab | null]> => {
      layout.activate(note("1"));
      part.onReconnect = () => {
        host.openDocument("notes", "notes.note", instance, new DocumentHeading(`Note ${instance}`), false);
        return true;
      };
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
      await vi.waitFor(() => expect(host.generation()).toBe(generation));
      return [layout.layout().documents.tabs, layout.layout().documents.active];
    };

    const reopened = await reconnectOpeningAsync("2", 2);
    const added = await reconnectOpeningAsync("3", 3);

    expect(log).toEqual(["activate notes", "reconnect notes", "reconnect notes"]);
    expect(reopened).toEqual([[note("1"), note("2")], note("2")]);
    expect(added).toEqual([[note("1"), note("2"), note("3")], note("3")]);
  });

  it("leaves out a document closed while its part activates, closes one the saved layout holds once it loads, and closes one at once afterwards", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("0")).openDocument(note("3")).openDocument(note("4"));
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      ["0", "1", "2"].forEach(u => t.openDocument("notes.note", u, `Note ${u}`));
      ["1", "3"].forEach(u => t.closeDocument("notes.note", u));
    });
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    host.closeDocument("notes", "notes.note", "4");
    host.closeDocument("notes", "notes.note", "5");
    host.openDocument("notes", "notes.note", "5", new DocumentHeading("Note 5"), false);
    read(saved.toJson());
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note("0"), note("5")]));

    host.closeDocument("notes", "notes.note", "5");

    expect(layout.layout().documents.tabs).toEqual([note("0")]);
  });

  it("asks for the page of an open document of a part to be made while another is in front, and of none that isn't open", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    host.openDocument("notes", "notes.note", "1", new DocumentHeading("Note 1"), false);
    await vi.waitFor(() => expect(layout.layout().documents.active).toEqual(note("1")));
    host.openDocument("notes", "notes.note", "2", new DocumentHeading("Note 2"), false, null, false);

    host.prepareDocument("notes", "notes.note", "2");
    host.prepareDocument("notes", "notes.note", "3");

    expect([layout.layout().documents.active, TestBed.inject(LiveViewService).requestedTabs()]).toEqual([note("1"), [note("2")]]);
  });

  it("asks for the page of a document a part opens behind another while it activates or the window reconnects once it opens, and not after its close", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      for (const instance of ["2", "3"]) {
        t.openDocument("notes.note", instance, `Note ${instance}`, { activate: false });
        t.prepareDocument("notes.note", instance);
      }
      t.closeDocument("notes.note", "3");
      t.openDocument("notes.note", "3", "Note 3", { activate: false });
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    const views = TestBed.inject(LiveViewService);
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(3));
    const started = [layout.layout().documents.active, views.requestedTabs()];
    part.onReconnect = () => {
      host.openDocument("notes", "notes.note", "4", new DocumentHeading("Note 4"), false, null, false);
      host.prepareDocument("notes", "notes.note", "4");
      return true;
    };
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(layout.layout().isOpen(note("4"))).toBe(true));

    expect(started).toEqual([note("1"), [note("2")]]);
    expect([layout.layout().documents.active, views.requestedTabs()]).toEqual([note("1"), [note("2"), note("4")]]);
  });

  it("asks for the page of a document a part opened behind another while it activated once the layout has loaded, when the part asks for it before that", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "1", "Note 1");
      t.openDocument("notes.note", "2", "Note 2", { activate: false });
    });
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    const views = TestBed.inject(LiveViewService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    host.prepareDocument("notes", "notes.note", "2");
    const early = views.requestedTabs();
    read(null);
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toHaveLength(2));

    expect([early, layout.layout().documents.active, views.requestedTabs()]).toEqual([[], note("1"), [note("2")]]);
  });

  it("asks for no page once a part closes a document whose open still waits for its tab to arrive", async () => {
    const note = new DocumentTab("notes.note", "2");
    const part = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    const views = TestBed.inject(LiveViewService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const release = layout.holdOpens([note]);
    host.openDocument("notes", "notes.note", "2", new DocumentHeading("Note 2"), false, null, false);
    host.prepareDocument("notes", "notes.note", "2");
    const asked = views.requestedTabs();

    host.closeDocument("notes", "notes.note", "2");
    const closed = views.requestedTabs();
    release();

    expect([asked, closed, layout.layout().isOpen(note)]).toEqual([[note], [], false]);
  });

  it("forgets a part's document, closing it and taking it out of Back and Forward so they go to the document before it", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const part = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const history = TestBed.inject(DocumentHistoryService);
    for (const instance of ["1", "2", "3"]) {
      host.openDocument("notes", "notes.note", instance, new DocumentHeading(`Note ${instance}`), false);
      await vi.waitFor(() => expect(layout.layout().documents.active).toEqual(note(instance)));
      TestBed.tick();
    }

    host.forgetDocument("notes", "notes.note", "2");
    TestBed.tick();
    const isOpen = layout.layout().isOpen(note("2"));
    history.go(-1);

    expect([isOpen, layout.layout().documents.active]).toEqual([false, note("1")]);
  });

  it("drops a part's places from Back and Forward as it starts to deactivate and those it records while deactivating, so neither it nor its next activation can reach them", async () => {
    const heard: string[] = [];
    const contexts: IWindowPartContext[] = [];
    let activations = 0;
    const part = new WindowPartFixture("notes", log, t => {
      contexts.push(t);
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.onPlaceShown("notes.list", u => heard.push(u));
      activations += 1;
      if (activations > 1)
        return;
      t.recordPlace("notes.list", "note-0");
      t.forgetPlace("notes.list", "note-0");
      t.recordPlace("notes.list", "note-1");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const history = TestBed.inject(DocumentHistoryService);
    host.openDocument("notes", "notes.note", "1", new DocumentHeading("Note 1"), false);
    await vi.waitFor(() => expect(layout.layout().documents.active).toEqual(new DocumentTab("notes.note", "1")));
    TestBed.tick();
    const before = history.canGoBack();
    const during: boolean[] = [];
    vi.spyOn(part, "deactivateAsync").mockImplementation(() => {
      during.push(history.canGoBack());
      contexts[0]?.recordPlace("notes.list", "note-2");
      TestBed.tick();
      return Promise.resolve();
    });

    bridge.publishStartup({ kind: "Ready", details: [] });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    TestBed.tick();
    history.go(-1);

    expect([before, during, history.canGoBack(), activations, heard]).toEqual([true, [false], false, 2, []]);
  });

  it("keeps only the tabs of a part's documents' places once it deactivates, so its next activation is asked for none of the earlier ones", async () => {
    const asked: string[] = [];
    const contexts: IWindowPartContext[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      contexts.push(t);
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.onPlaceShown("notes.note", (place, instance) => asked.push(`${instance ?? "-"} ${place}`));
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const history = TestBed.inject(DocumentHistoryService);
    for (const instance of ["1", "2"]) {
      contexts[0]?.openDocument("notes.note", instance, `Note ${instance}`);
      contexts[0]?.recordPlace("notes.note", "12", instance);
      TestBed.tick();
    }
    history.go(-1);
    history.go(1);
    const before = [...asked];

    bridge.publishStartup({ kind: "Ready", details: [] });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    TestBed.tick();
    history.go(-1);

    expect([before, asked, layout.layout().documents.active]).toEqual([["1 12", "2 12"], ["1 12", "2 12"], new DocumentTab("notes.note", "1")]);
  });

  it("ignores a place recorded for a document whose open waits for the activation, also when that open is taken back, and keeps one recorded once it is open", async () => {
    const asked: string[] = [];
    const contexts: IWindowPartContext[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      contexts.push(t);
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.onPlaceShown("notes.note", (place, instance) => asked.push(`${instance ?? "-"} ${place}`));
      for (const instance of ["1", "2"]) {
        t.openDocument("notes.note", instance, `Note ${instance}`);
        t.recordPlace("notes.note", "12", instance);
      }
      t.closeDocument("notes.note", "2");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1")]));
    TestBed.tick();
    const history = TestBed.inject(DocumentHistoryService);
    const visitAsync = async (): Promise<void> => {
      contexts[0]?.openDocument("notes.note", "3", "Note 3");
      TestBed.tick();
      history.go(-1);
      await vi.waitFor(() => expect(layout.layout().documents.active).toEqual(new DocumentTab("notes.note", "1")));
      TestBed.tick();
    };

    const first = history.canGoBack();
    await visitAsync();
    const waiting = [...asked];
    contexts[0]?.recordPlace("notes.note", "12", "1");
    TestBed.tick();
    await visitAsync();

    expect([first, waiting, asked, errors]).toEqual([false, [], ["1 12"], []]);
  });

  it("keeps a place recorded for a closed document of the history whose open still waits", async () => {
    const asked: string[] = [];
    const contexts: IWindowPartContext[] = [];
    const part = new WindowPartFixture("notes", log, t => {
      contexts.push(t);
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.onPlaceShown("notes.note", (place, instance) => asked.push(`${instance ?? "-"} ${place}`));
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const note = new DocumentTab("notes.note", "2");
    const open = (instance: string): void => {
      contexts[0]?.openDocument("notes.note", instance, `Note ${instance}`);
      TestBed.tick();
    };
    open("1");
    open("2");
    layout.close(note);
    TestBed.tick();

    const release = layout.holdOpens([note]);
    open("2");
    contexts[0]?.recordPlace("notes.note", "12", "2");
    const isHeld = !layout.layout().isOpen(note);
    release();
    TestBed.tick();
    open("3");
    TestBed.inject(DocumentHistoryService).go(-1);

    expect([isHeld, asked, layout.layout().documents.active, errors]).toEqual([true, ["2 12"], note, []]);
  });

  it("drops the places a part records before its activation fails, so its next activation can't reach them", async () => {
    const heard: string[] = [];
    let activations = 0;
    const part = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.onPlaceShown("notes.list", u => heard.push(u));
      activations += 1;
      if (activations > 1)
        return;
      t.recordPlace("notes.list", "note-1");
      throw new Error("It did not start.");
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    await vi.waitFor(() => expect(errors.length).toBe(1));

    bridge.publishStartup({ kind: "Ready", details: [] });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    const history = TestBed.inject(DocumentHistoryService);
    host.openDocument("notes", "notes.note", "1", new DocumentHeading("Note 1"), false);
    await vi.waitFor(() => expect(layout.layout().documents.active).toEqual(new DocumentTab("notes.note", "1")));
    TestBed.tick();
    history.go(-1);

    expect([history.canGoBack(), activations, heard]).toEqual([false, 2, []]);
  });

  it("forgets a document a part forgets before the layout loads, so Back and Forward can't reach it though the saved layout showed it", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("0")).openDocument(note("1"));
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.forgetDocument("notes.note", "1");
    });
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    const opener = TestBed.inject(DocumentOpenerService);
    const close = opener.close.bind(opener);
    vi.spyOn(opener, "close").mockImplementation((...t) => {
      TestBed.tick();
      close(...t);
    });
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    read(saved.toJson());
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note("0")]));
    TestBed.tick();
    const history = TestBed.inject(DocumentHistoryService);

    expect([layout.layout().documents.active, history.canGoBack(), history.canGoForward()]).toEqual([note("0"), false, false]);
  });

  it("reports a close asked before the layout loads that fails once it has, and still closes the others", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("0")).openDocument(note("1"));
    const part = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    host.closeDocument("notes", "notes.missing", "1");
    host.closeDocument("notes", "notes.note", "1");

    read(saved.toJson());
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note("0")]));

    expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual([new ArgumentException(`No document named "notes.missing" is registered.`, "name").message]);
  });

  it("keeps the titles a part gives before the layout loads, background tabs included, applies them over the saved ones once it loads, and titles at once afterwards", async () => {
    const note = (instance: string): DocumentTab => new DocumentTab("notes.note", instance);
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note("0")).openDocument(note("1")).openDocument(note("2")).openDocument(note("3"));
    const part = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    host.updateDocument("notes", "notes.note", "0", "Background", null);
    host.updateDocument("notes", "notes.note", "1", "First", ["Drafts"], "folder");
    host.updateDocument("notes", "notes.note", "1", "Second", null);
    host.updateDocument("notes", "notes.note", "2", "Closed", null);
    host.updateDocument("notes", "notes.missing", "1", "Missing", null);
    host.closeDocument("notes", "notes.note", "2");
    read({ ...saved.toJson(), titles: { [note("0").key]: "Saved 0", [note("3").key]: "Saved 3" } });
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note("0"), note("1"), note("3")]));
    const labels = TestBed.inject(TabLabelService);
    const loaded = ["0", "1", "2", "3"].map(t => labels.titleOf(note(t)));

    host.updateDocument("notes", "notes.note", "3", "Later", null);

    expect(loaded).toEqual(["Background", "Second", null, "Saved 3"]);
    expect(labels.headingOf(note("1"))).toEqual(new DocumentHeading("Second", ["Drafts"], "folder"));
    expect(labels.titleOf(note("3"))).toBe("Later");
    expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual([new ArgumentException(`No document named "notes.missing" is registered.`, "name").message]);
  });

  it("lets a document opened before the layout loads keep its own title over an update made before the open", async () => {
    const note = new DocumentTab("notes.note", "1");
    const part = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    let read: (value: JsonValue) => void = () => undefined;
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockReturnValue(new Promise(resolve => read = resolve));
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    host.updateDocument("notes", "notes.note", "1", "Old", ["Drafts"]);
    host.openDocument("notes", "notes.note", "1", new DocumentHeading("New"), false);
    read(Layout.createDefault(new ViewRegistry([], [])).toJson());
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note]));

    expect(TestBed.inject(TabLabelService).headingOf(note)).toEqual(new DocumentHeading("New"));
    expect(errors).toEqual([]);
  });

  it("keeps a preview asked to be kept before the layout loads, and keeps one at once afterwards", async () => {
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load));
      t.openDocument("notes.note", "0", "Note 0");
      t.openDocument("notes.note", "1", "Note 1", { preview: true });
      t.keepDocument("notes.note", "1");
      t.openDocument("notes.note", "2", "Note 2", { preview: true });
    });
    const { host, layout } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(layout.layout().documents.tabs.length).toBe(3));
    const preview = layout.layout().documents.preview;

    host.keepDocument("notes", "notes.note", "2");

    expect(preview).toEqual(new DocumentTab("notes.note", "2"));
    expect(layout.layout().documents.preview).toBeNull();
  });

  it("opens a window part's palette under the window row in its own pane, giving it the part's context, a padding of its own, shown and never the active document", async () => {
    const row = document.body.appendChild(document.createElement("nol-window-row"));
    Object.assign(row.style, { position: "fixed", top: "0", left: "0", right: "0", height: "2rem", display: "block" });
    const { host } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;
    if (Object.isNullOrUndefined(context))
      throw new Error("The notes part has no context.");

    const palette = host.openBelowWindowRow(context, PaletteComponent);
    const opened = palette?.componentRef.instance;
    const pane = document.querySelector(".cdk-overlay-container .nol-window-palette-pane > *");
    palette?.close();
    row.remove();

    expect([opened?.context, opened?.padding.value(), opened?.shown(), opened?.activeDocument(), Object.isNull(pane)]).toEqual([context, null, true, false, false]);
  });

  it("gives a window part's context and its components the window's own time format service, from the package's public entry", async () => {
    const row = document.body.appendChild(document.createElement("nol-window-row"));
    const { host } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;
    if (Object.isNullOrUndefined(context))
      throw new Error("The notes part has no context.");

    const saved = host.openBelowWindowRow(context, SavedComponent);
    const times = saved?.componentRef.instance.times;
    saved?.close();
    row.remove();

    expect([times === TestBed.inject(TimeFormatService), context.timeFormats === TestBed.inject(TimeFormatService)]).toEqual([true, true]);
  });

  it("returns focus to where it was when the part's withdrawal closes the palette that took it", async () => {
    const { context, row, button } = await startWithPalette();
    button.focus();
    await context.openBelowWindowRowAsync(() => Promise.resolve(FocusingPaletteComponent));
    await vi.waitFor(() => expect(document.activeElement?.classList.contains("palette-field")).toBe(true));
    context.withdraw();
    const focused = document.activeElement;
    row.remove();
    button.remove();

    expect([focused === button, document.querySelector(".nol-window-palette-pane")]).toEqual([true, null]);
  });

  it("gives focus to nothing that has gone when the part's withdrawal closes its palette", async () => {
    const { context, row, button } = await startWithPalette();
    button.focus();
    await context.openBelowWindowRowAsync(() => Promise.resolve(FocusingPaletteComponent));
    await vi.waitFor(() => expect(document.activeElement?.classList.contains("palette-field")).toBe(true));
    button.remove();
    context.withdraw();
    const focused = document.activeElement;
    row.remove();

    expect([focused === document.body, document.querySelector(".nol-window-palette-pane")]).toEqual([true, null]);
  });

  it("opens a window part's own dialog with the focus on the part's choice, and closes it and gives the focus back once the part is withdrawn", async () => {
    const button = addButton();
    const context = await startContextAsync();
    button.focus();

    const dialog = await context.openDialogAsync(() => Promise.resolve(ChoicesDialogComponent), ".choices-cancel");
    onTestFinished(() => dialog?.close());
    await vi.waitFor(() => expect(document.activeElement?.className).toBe("choices-cancel"));
    const opened = dialog?.componentRef?.instance;
    context.withdraw();
    await dialog?.closed;
    const focused = document.activeElement;

    expect([opened instanceof ChoicesDialogComponent, focused === button, document.querySelector(".choices-cancel")]).toEqual([true, true, null]);
  });

  it("shows a registered document or else a view by name in a dialog, with its instance and title", async () => {
    const { host } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const shown = vi.spyOn(TestBed.inject(ViewDialogService), "showAsync").mockResolvedValue();

    await host.showInDialogAsync("notes.note", "2", "Note 2");
    await host.showInDialogAsync("notes.list", null, null);
    await host.showInDialogAsync("notes.list", "3", null);
    await host.showInDialogAsync("desktop.settings", null, null);

    await expect(host.showInDialogAsync("Notes", null, null)).rejects.toThrowError(ArgumentException);
    expect(shown.mock.calls).toEqual([[new DocumentTab("notes.note", "2"), "Note 2"], [new ViewTab("notes.list"), null], [new ViewTab("notes.list", "3"), null], [new DocumentTab("desktop.settings"), null]]);
  });

  it("closes the dialog showing a window part's view or document through the dialog service, by name or by name and instance", () => {
    const { host } = start([], []);
    const closing = vi.spyOn(TestBed.inject(ViewDialogService), "closeShowing").mockReturnValue();

    host.closeDialog("notes.list", null);
    host.closeDialog("notes.note", "2");

    expect(closing.mock.calls).toEqual([["notes.list", null], ["notes.note", "2"]]);
  });

  it("logs once under its module each icon name the kit doesn't know, from a window part or the runtime, and labels such a view with the view glyph", async () => {
    const notes = new WindowPartFixture("notes", log, t => t.registerView(new ViewContribution("notes.list", "Notes", "unknown_view", DockSide.Left, true, load)));
    bridge.responses.set("desktop.commands", { payload: { commands: [{ name: "clock.tick", title: "Tick", icon: "unknown_tick" }, { name: "clock.stop", title: "Stop", icon: "unknown_tick" },
      { name: "clock.reset", title: "Reset", icon: "restart_alt" }], sequence: 2 } });
    const { host } = start([source("notes", notes)], [status("clock"), status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect([...bridge.logged].sort()).toEqual(["clock: The icon unknown_tick isn't one of the kit's icon names, so it shows as if no icon were given.",
      "notes: The icon unknown_view isn't one of the kit's icon names, so it shows as if no icon were given."]);
    expect(TestBed.inject(TabLabelService).of(new ViewTab("notes.list")).icon).toBe("web_asset");
  });

  it("writes a window part's log lines through the main process under its module's id", async () => {
    const part = new WindowPartFixture("notes", log, t => t.log("Opened the list"));
    const { host } = start([source("notes", part)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(bridge.logged).toEqual(["notes: Opened the list"]);
  });

  it("opens a window part's web link in the in-app browser a part registered, and shows a link's menu", async () => {
    const { host } = start([], []);
    const opened: string[] = [];
    const logged: string[] = [];
    const stop = host.registerInAppBrowser({ placeFor: () => LinkPlace.InApp, openAsync: t => Promise.resolve(void opened.push(t)) }, t => logged.push(t));
    await host.openLinkAsync("https://example.com/help", { gesture: LinkGesture.Plain });
    host.showLinkMenu("https://example.com/docs", new MouseEvent("contextmenu", { cancelable: true }));
    stop();
    await host.openLinkAsync("https://example.com/help", {});

    expect([opened, bridge.links, logged, TestBed.inject(LinkService).menu()?.url]).toEqual([["https://example.com/help"], ["https://example.com/help"], [], "https://example.com/docs"]);
  });

  it("opens a window part's link through the main process, and rejects when the main process does not open it", async () => {
    const { host } = start([], []);

    await host.openLinkAsync("https://example.com/help", {});
    bridge.isLinkOpened = false;
    const refusal = await host.openLinkAsync("file:///etc/passwd", {}).catch((error: unknown) => error);

    expect(bridge.links).toEqual(["https://example.com/help", "file:///etc/passwd"]);
    expect([refusal instanceof LinkNotOpenedException, FailureFixture.of(refusal, Error).message])
      .toEqual([true, "Noldova Desktop Sample did not open the link: it opens only well-formed http, https and mailto links, in the system's own application."]);
  });

  it("shows a window part's file in its folder through the main process, and rejects with the main process's reason when it refuses", async () => {
    const { host } = start([], []);

    await host.showInFolderAsync("/home/ada/report.pdf");
    bridge.showRefusal = "no file can be read at the path.";
    const refusal = await host.showInFolderAsync("/home/ada/missing.pdf").catch((error: unknown) => error);

    expect(bridge.shownFiles).toEqual(["/home/ada/report.pdf", "/home/ada/missing.pdf"]);
    expect([refusal instanceof FileNotShownException, refusal instanceof ExportedFileNotShownException && refusal.reason, FailureFixture.of(refusal, Error).message])
      .toEqual([true, bridge.showRefusal, "Noldova Desktop Sample didn't show the file in its folder: no file can be read at the path."]);
  });

  it("opens a window part's file in its default app through the main process, and rejects with the main process's reason when it refuses", async () => {
    const { host } = start([], []);

    await host.openFileAsync("/home/ada/notes.md");
    bridge.openRefusal = "only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens.";
    const refusal = await host.openFileAsync("/home/ada/run.sh").catch((error: unknown) => error);

    expect(bridge.openedFiles).toEqual(["/home/ada/notes.md", "/home/ada/run.sh"]);
    expect([refusal instanceof FileNotOpenedException, refusal instanceof ExportedFileNotOpenedException && refusal.reason, FailureFixture.of(refusal, Error).message])
      .toEqual([true, bridge.openRefusal, "Noldova Desktop Sample didn't open the file: only documents and text files open, such as .pdf, .docx, .txt or .md; any other file, a program or a script included, never opens."]);
  });

  describe("a part's paste", () => {
    const paste = "desktop.paste";
    const buttonOf = (owner: string): HTMLButtonElement => DomFixture.oneOf(document.body, `[data-part-owner="${owner}"] button`, HTMLButtonElement);
    let context: WindowPartContext;
    let field: HTMLInputElement;

    beforeEach(async () => {
      context = await startContextAsync();
      for (const owner of ["notes", "tasks"]) {
        const element = document.body.appendChild(document.createElement("div"));
        element.dataset["partOwner"] = owner;
        element.append(document.createElement("button"), document.createElement("input"));
      }
      field = DomFixture.oneOf(document.body, "[data-part-owner=\"notes\"] input", HTMLInputElement);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      document.querySelectorAll("body > [data-part-owner]").forEach(t => t.remove());
    });

    async function pasteAsync(): Promise<unknown> {
      const answer = await context.runCommandAsync(paste).catch((error: unknown) => error instanceof CommandNotEnabledException ? error.commandName : error);
      return [answer, bridge.edits.splice(0)];
    }

    it("goes into its focused field once after a click on it", async () => {
      await userEvent.click(buttonOf("notes"));
      field.focus();

      expect([await pasteAsync(), await pasteAsync()]).toEqual([[null, ["Paste"]], [paste, []]]);
    });

    it("goes into its focused field once after a key on its button, and after its shortcut", async () => {
      buttonOf("notes").focus();
      await userEvent.keyboard("{Enter}");
      field.focus();
      const byKey = [await pasteAsync(), await pasteAsync()];
      await userEvent.keyboard("{Control>}{Shift>}y{/Shift}{/Control}");

      expect([byKey, await pasteAsync(), await pasteAsync()]).toEqual([[[null, ["Paste"]], [paste, []]], [null, ["Paste"]], [paste, []]]);
    });

    it("is refused without a press, after a typed letter, after a press in another module and more than 5 seconds after its own", async () => {
      field.focus();
      const unpressed = await pasteAsync();
      await userEvent.keyboard("a");
      const typed = await pasteAsync();
      await userEvent.click(buttonOf("tasks"));
      field.focus();
      const elsewhere = await pasteAsync();
      await userEvent.click(buttonOf("notes"));
      field.focus();
      const now = performance.now();
      vi.spyOn(performance, "now").mockReturnValue(now + 5001);
      const late = await pasteAsync();

      expect([unpressed, typed, elsewhere, late]).toEqual([[paste, []], [paste, []], [paste, []], [paste, []]]);
    });

    it("is refused while no field of its own has the focus, and the press stays for its field", async () => {
      await userEvent.click(buttonOf("notes"));
      const onButton = await pasteAsync();
      DomFixture.oneOf(document.body, "[data-part-owner=\"tasks\"] input", HTMLInputElement).focus();
      const inOther = await pasteAsync();
      field.focus();

      expect([onButton, inOther, await pasteAsync()]).toEqual([[paste, []], [paste, []], [null, ["Paste"]]]);
    });

    it("goes into the field that had the focus as it asked, though a closing menu gives the focus to its button at once, and is refused when that field is gone", async () => {
      const answers: unknown[] = [];
      for (const leave of [() => buttonOf("notes").focus(), () => field.remove()]) {
        await userEvent.click(buttonOf("notes"));
        field.focus();
        const pasted = pasteAsync();
        leave();
        answers.push(await pasted, document.activeElement === field);
      }

      expect(answers).toEqual([[null, ["Paste"]], true, [paste, []], false]);
    });

    it("reaches the bridge only with its own field focused and writable, though a change of either was queued as it asked", async () => {
      const other = DomFixture.present(field.parentElement).appendChild(document.createElement("input"));
      const seen: (Element | null)[] = [];
      vi.spyOn(bridge, "edit").mockImplementation(() => {
        seen.push(document.activeElement);
        return Promise.resolve(true);
      });
      const answers: unknown[] = [];
      for (const change of [() => other.focus(), () => field.readOnly = true]) {
        await userEvent.click(buttonOf("notes"));
        field.focus();
        const pasted = pasteAsync();
        queueMicrotask(change);
        answers.push(await pasted, document.activeElement === field);
      }

      expect([answers, seen]).toEqual([[[null, []], true, [paste, []], true], [field]]);
    });

    it("leaves the focus in the field the person moved to when its own was locked meanwhile, or is locked as it takes the focus", async () => {
      const other = DomFixture.present(field.parentElement).appendChild(document.createElement("input"));
      const rich = DomFixture.present(field.parentElement).appendChild(document.createElement("div"));
      rich.contentEditable = "true";
      rich.tabIndex = 0;
      const answers: unknown[] = [];
      for (const [element, lock] of [[field, () => field.readOnly = true], [rich, () => rich.contentEditable = "false"]] as const) {
        await userEvent.click(buttonOf("notes"));
        element.focus();
        const pasted = pasteAsync();
        other.focus();
        lock();
        answers.push([await pasted, document.activeElement === other]);
      }
      field.readOnly = false;
      rich.contentEditable = "true";
      for (const [element, lock] of [[field, () => field.readOnly = true], [rich, () => rich.contentEditable = "false"]] as const) {
        await userEvent.click(buttonOf("notes"));
        element.focus();
        const pasted = pasteAsync();
        other.focus();
        element.addEventListener("focus", lock);
        answers.push([await pasted, document.activeElement === other]);
      }

      expect(answers).toEqual(Array.from({ length: 4 }, () => [[paste, []], true]));
    });

    it("is refused while its focused field is locked, and the press stays for the moment the field can be written to", async () => {
      await userEvent.click(buttonOf("notes"));
      field.focus();
      field.readOnly = true;
      const locked = await pasteAsync();
      field.readOnly = false;

      expect([locked, await pasteAsync()]).toEqual([[paste, []], [null, ["Paste"]]]);
    });

    it("goes where the caret or the selection is as it asks, moved since the field got the focus, in a field and in editable rich text", async () => {
      const rich = DomFixture.present(buttonOf("notes").parentElement).appendChild(document.createElement("div"));
      rich.contentEditable = "true";
      rich.textContent = "abc";
      const places: (readonly (number | null | undefined)[])[] = [];
      vi.spyOn(bridge, "edit").mockImplementation(() => {
        const selection = document.getSelection();
        places.push(document.activeElement === field ? [field.selectionStart, field.selectionEnd] : [selection?.anchorOffset, selection?.focusOffset]);
        return Promise.resolve(true);
      });
      const askAsync = async (): Promise<void> => {
        await userEvent.keyboard("{Control>}{Shift>}y{/Shift}{/Control}");
        await pasteAsync();
      };

      field.focus();
      field.value = "abc";
      field.setSelectionRange(3, 3);
      await askAsync();
      field.setSelectionRange(1, 3);
      await askAsync();
      rich.focus();
      const text = DomFixture.present(rich.firstChild);
      document.getSelection()?.collapse(text, 2);
      await askAsync();
      document.getSelection()?.setBaseAndExtent(text, 1, text, 3);
      await askAsync();

      expect(places).toEqual([[3, 3], [1, 3], [2, 2], [1, 3]]);
    });

    it("is refused, and leaves the caret where it went, when its field is still there but can't take the focus or the text any more", async () => {
      const other = DomFixture.present(field.parentElement).appendChild(document.createElement("input"));
      const cases: readonly ((element: HTMLInputElement) => void)[] = [
        t => t.style.setProperty("display", "none"),
        t => t.toggleAttribute("inert", true),
        t => t.toggleAttribute("disabled", true),
        t => t.addEventListener("focus", () => other.focus())
      ];
      const answers: unknown[] = [];
      for (const spoil of cases) {
        const asked = DomFixture.present(field.parentElement).appendChild(document.createElement("input"));
        await userEvent.click(buttonOf("notes"));
        asked.focus();
        const pasted = pasteAsync();
        other.focus();
        spoil(asked);
        answers.push([await pasted, document.activeElement === other]);
      }
      const rich = DomFixture.present(field.parentElement).appendChild(document.createElement("div"));
      rich.contentEditable = "true";
      rich.tabIndex = 0;
      for (const [element, lock] of [[field, () => field.readOnly = true], [rich, () => rich.contentEditable = "false"]] as const) {
        await userEvent.click(buttonOf("notes"));
        element.focus();
        const pasted = pasteAsync();
        lock();
        answers.push([await pasted, document.activeElement === element]);
      }

      expect(answers).toEqual(Array.from({ length: 6 }, () => [[paste, []], true]));
    });

    it("goes into its focused web view through the main process, and is refused when that refuses, as while an agent controls the view", async () => {
      const guest = buttonOf("notes").parentElement?.appendChild(document.createElement("webview"));
      guest?.setAttribute("tabindex", "0");
      const into = vi.spyOn(TestBed.inject(WebViewService), "pasteAsync").mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      const answers: unknown[] = [];
      for (let turn = 0; turn < 2; turn++) {
        await userEvent.click(buttonOf("notes"));
        guest?.focus();
        answers.push(await pasteAsync());
      }

      expect([answers, into.mock.calls]).toEqual([[[null, []], [paste, []]], [[guest], [guest]]]);
    });
  });

  it("opens a window part's web view through the window's web views, which refuse a pane that isn't open", async () => {
    const { host } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;
    if (Object.isNullOrUndefined(context))
      throw new Error("The notes part has no context.");

    const refusal = await host.openWebViewAsync(context, "notes", new WebViewPane(QualifiedName.parse("notes.note"), "plan"),
      new DocumentTab("notes.note", "plan"), "workspace-1", null, new WebViewDownloadRules(), new WebViewHistoryRules())
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(WebViewNotOpenedException);
    expect(bridge.webViewCalls).toEqual([]);
  });

  it("hands a window part its module's downloads and their events through the window's web views and the main process", async () => {
    const { host } = start([], []);
    const heard: string[] = [];
    const stop = host.onWebViewDownload("notes", t => heard.push(t.id));
    const download = {
      id: "1", view: "1", address: "https://example.com/a", name: "a", type: "text/plain", received: 0, total: 0, canResume: false, state: "Progressing"
    };
    bridge.webViewDownloads = [download];

    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Download", details: { download } });
    stop();
    bridge.publishWebViewEvent({ module: "notes", view: "1", kind: "Download", details: { download } });
    const listed = await host.readWebViewDownloadsAsync("notes");
    const isCancelled = await host.actOnWebViewDownloadAsync("notes", "1", WebViewDownloadAction.Cancel);

    expect([heard, listed.map(t => t.name), isCancelled]).toEqual([["1"], ["a"], true]);
    expect(bridge.webViewCalls).toEqual(["downloads notes", "download notes 1 Cancel"]);
  });

  it("hands a window part what the person chose for its sites through the main process", async () => {
    const { host } = start([], []);
    const choice = new WebViewSitePermission("https://example.com", WebViewPermission.Microphone, WebViewPermissionSetting.Allow);
    bridge.webViewPermissions = [choice.toJson()];

    const listed = await host.readWebViewPermissionsAsync("notes", "one");
    const done = [await host.setWebViewPermissionAsync("notes", "one", choice), await host.clearWebViewPermissionsAsync("notes", "one", "https://example.com")];

    expect([listed, done]).toEqual([[choice], [true, true]]);
    expect(bridge.webViewCalls).toEqual(["permissions notes one", `set-permission notes one ${JSON.stringify(choice.toJson())}`, "clear-permissions notes one https://example.com"]);
  });

  it("gives a window part's web view the part's tokens for its layers, the active document while the view's tab is", async () => {
    const { host, layout } = start([source("notes", notesPart(log))], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;
    if (Object.isNullOrUndefined(context))
      throw new Error("The notes part has no context.");
    const injectors: Injector[] = [];
    vi.spyOn(TestBed.inject(WebViewService), "openAsync").mockImplementation((_moduleId, _pane, _tab, _profileKey, _name, _downloads, _history, injector) => {
      injectors.push(injector);
      return Promise.reject(new WebViewNotOpenedException());
    });
    const [plan, todo] = [new DocumentTab("notes.note", "plan"), new DocumentTab("notes.note", "todo")];

    await host.openWebViewAsync(context, "notes", new WebViewPane(QualifiedName.parse("notes.note"), "plan"), plan, "workspace-1", null,
      new WebViewDownloadRules(), new WebViewHistoryRules()).catch(() => undefined);
    const [injector] = injectors;
    if (Object.isNullOrUndefined(injector))
      throw new Error("The web view got no injector.");
    const activeDocument = injector.get(WindowPartTokens.activeDocument);
    const states = [activeDocument()];
    layout.openDocument(plan);
    states.push(activeDocument());
    layout.openDocument(todo);
    states.push(activeDocument());

    expect([injector.get(WindowPartTokens.context), injector.get(WindowPartTokens.shown)(), states]).toEqual([context, true, [false, true, false]]);
  });

  it("asks the main process for a window part's folder and passes on the answer", async () => {
    const { host } = start([], []);
    bridge.folder = "/home/person/project";

    const chosen = await host.chooseFolderAsync({ folder: "/home/person" });
    bridge.folder = null;
    const cancelled = await host.chooseFolderAsync({});

    expect([chosen, cancelled, bridge.folderChoices]).toEqual(["/home/person/project", null, 2]);
    expect(bridge.folderOptions).toEqual([{ folder: "/home/person" }, {}]);
  });

  it("asks the main process for a window part's file path and passes on the answer", async () => {
    const { host } = start([], []);
    bridge.filePath = "/opt/tools/agent";

    const chosen = await host.chooseFilePathAsync({ folder: "/opt/tools" });
    bridge.filePath = null;
    const cancelled = await host.chooseFilePathAsync({});

    expect([chosen, cancelled, bridge.filePathChoices]).toEqual(["/opt/tools/agent", null, [{ folder: "/opt/tools" }, {}]]);
  });

  it("tells a window part's context the window's platform", () => {
    const { host } = start([], []);
    bridge.platform = "win32";

    expect(host.platform).toBe("win32");
  });

  it("tells a window part's context the key of its window", () => {
    const { host } = start([], []);
    bridge.windowKey = "window-5d1f0c2e";

    expect(host.windowKey).toBe("window-5d1f0c2e");
  });

  it("tells a window part's context whether the app runs as administrator", () => {
    const { host } = start([], []);
    const person = host.isElevated;
    bridge.isElevated = true;

    expect([person, host.isElevated]).toEqual([false, true]);
  });

  it("asks the main process for a window part's files, discards its grants through the runtime and reports a discard that fails", async () => {
    const { host } = start([], []);
    bridge.fileGrants = { granted: [{ grant: "a".repeat(32), name: "report.pdf", mediaType: "application/pdf", size: 1204 }], refused: [] };

    const chosen = await host.chooseFilesAsync("notes", { multiple: true });
    const offered = await host.grantFilesAsync("notes", [new File(["notes"], "notes.txt")], { lifetime: 1_000 });
    host.discardFileGrants(["a".repeat(32)]);
    bridge.responses.set("desktop.discardFileGrants", { failure: { code: "Internal", message: "The runtime failed." } });
    host.discardFileGrants(["b".repeat(32)]);

    await vi.waitFor(() => expect(errors.map(t => t instanceof Error ? t.message : t)).toEqual(["The runtime failed."]));
    expect([chosen.files[0]?.name, offered.files[0]?.size]).toEqual(["report.pdf", 1204]);
    expect(bridge.fileRequests).toEqual([["chooseFiles", "notes", { multiple: true }], ["grantFiles", "notes", ["notes.txt"], { lifetime: 1_000 }]]);
    expect(bridge.requests.filter(([method]) => method === "desktop.discardFileGrants").length).toBe(2);
  });

  it("asks the main process to save a window part's file and passes on the outcome", async () => {
    const { host } = start([], []);
    bridge.saveOutcome = "Cancelled";

    const outcome = await host.saveFileAsync("photo.png", new Uint8Array([7]));

    expect([outcome, bridge.saves]).toEqual([FileSaveOutcome.Cancelled, [["photo.png", [7]]]]);
  });

  it("reports a layout that cannot load and still opens the documents asked for", async () => {
    const { layout } = start([source("notes", notesPart(log))], [status("notes")]);
    vi.spyOn(TestBed.inject(LayoutStoreService), "readAsync").mockRejectedValue(new Error("The layout could not be read."));

    await vi.waitFor(() => expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["The layout could not be read."]));

    expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1")]);
  });

  it("opens Settings the person opened before the layout loaded after the documents the parts opened while activating, so Settings is active", async () => {
    const { host, layout } = start([source("notes", notesPart(log))], [status("notes")]);
    const { read, release } = holdRead();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));

    layout.openDocument(ShellDocuments.settingsTab);
    release(null);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1"), ShellDocuments.settingsTab]));
    expect(layout.layout().documents.active).toEqual(ShellDocuments.settingsTab);
  });

  it("stops keeping the person's documents when reading the layout fails, so a document closed after that is not opened again once ready again", async () => {
    const { host, layout } = start([source("notes", notesPart(log))], [status("notes")]);
    const { read, release } = holdRead();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    layout.openDocument(ShellDocuments.settingsTab);
    release(new Error("The layout could not be read."));
    await vi.waitFor(() => expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["The layout could not be read."]));

    layout.close(ShellDocuments.settingsTab);
    layout.openDocument(ShellDocuments.modulesTab);
    layout.close(ShellDocuments.modulesTab);
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1")]);
  });

  it("keeps the person's Settings and the parts' start documents for the next read when the connection ends while reading the layout, so only the saved layout decides the start documents", async () => {
    const note = new DocumentTab("notes.note", "1");
    const saved = Layout.createDefault(new ViewRegistry([], [])).openDocument(note);
    const notes = notesPart(log);
    notes.onReconnect = () => true;
    const { host, layout } = start([source("notes", notes)], [status("notes")]);
    const { read, release } = holdRead();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    layout.openDocument(ShellDocuments.settingsTab);
    read.mockResolvedValueOnce(saved.toJson());
    release(new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime."));
    await vi.waitFor(() => expect(errors.length).toBe(1));
    const before = layout.layout().documents.tabs;

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect(before).toEqual([ShellDocuments.settingsTab]);
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toEqual([note, ShellDocuments.settingsTab]));
    expect(layout.layout().documents.active).toEqual(ShellDocuments.settingsTab);
    expect(TestBed.inject(TabLabelService).of(note).title).toBe("Note 1");
  });

  it("rebuilds the parts that don't continue when the runtime is ready again, deactivating them in reverse, and loads the layout only once", async () => {
    const tasks = new WindowPartFixture("tasks", log);
    const notes = notesPart(log);
    tasks.isDeactivationFailing = true;
    const { host, loads } = start([source("tasks", tasks), source("notes", notes, ["tasks"])], [status("tasks"), status("notes", ModuleState.Active, null, ["tasks"])]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.publishStartup({ kind: "Ready", details: [] });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate tasks", "activate notes", "reconnect tasks", "deactivate notes", "deactivate tasks", "activate tasks", "activate notes"]);
    expect(loads.length).toBe(1);
    expect(errors.map(t => FailureFixture.of(t, Error).message)).toEqual(["tasks did not stop"]);
    expect(host.findContribution(new ViewTab("notes.list"))?.context?.moduleId).toBe("notes");
  });

  it("leaves a text on the device that a view releases as it's destroyed with its part", async () => {
    const releases: (() => void)[] = [];
    const notes = new WindowPartFixture("notes", log, t => releases.push(t.registerUnsavedText(() => new KeptText("plan", "Your plan", "Ship it."))));
    const { host } = start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    await TestBed.inject(UnsavedTextsService).settleAsync();
    vi.spyOn(TestBed.inject(LiveViewService), "destroy").mockImplementation(() => releases[0]?.());

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "reconnect notes", "deactivate notes", "activate notes"]);
    expect(bridge.textCalls.map(t => t.split(" ")[0])).toEqual(["keep"]);
  });

  it("destroys the live views of a part it rebuilds before deactivating the part, and keeps those of a part that continues", async () => {
    const notes = notesPart(log);
    const clock = clockPart(log);
    notes.onReconnect = () => true;
    const { host } = start([source("notes", notes), source("clock", clock)], [status("notes"), status("clock")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const tabs = [new ViewTab("notes.list"), new DocumentTab("notes.note", "1"), new ViewTab("clock.list"), new DocumentTab("clock.note", "1"), ShellDocuments.settingsTab];
    vi.spyOn(TestBed.inject(LiveViewService), "destroy").mockImplementation(owns => log.push(`destroy ${tabs.filter(owns).map(t => t.name).join(",")}`));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "activate clock", "reconnect notes", "reconnect clock", "destroy clock.list", "deactivate clock", "activate clock"]);
  });

  it("keeps a part that continues when the runtime is ready again, with its context and its tabs' revisions, and moves on only the rebuilt module's tabs", async () => {
    const notes = notesPart(log);
    const clock = clockPart(log);
    notes.onReconnect = () => true;
    const { host } = start([source("notes", notes), source("clock", clock)], [status("notes"), status("clock")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const tabs = [new ViewTab("notes.list"), new DocumentTab("notes.note", "1"), new ViewTab("clock.list"), ShellDocuments.settingsTab];
    const context = host.findContribution(new ViewTab("notes.list"))?.context;
    const revisions = tabs.map(t => host.revisionOf(t));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "activate clock", "reconnect notes", "reconnect clock", "deactivate clock", "activate clock"]);
    expect(host.findContribution(new ViewTab("notes.list"))?.context).toBe(context);
    expect(revisions).toEqual([1, 1, 1, 0]);
    expect(tabs.map(t => host.revisionOf(t))).toEqual([1, 1, 2, 0]);
    expect(errors).toEqual([]);
  });

  it("rebuilds a part that asks to be or fails to continue, logging the failure under its module's id, and every part that depends on a rebuilt one", async () => {
    const tasks = new WindowPartFixture("tasks", log);
    const notes = new WindowPartFixture("notes", log);
    const clock = new WindowPartFixture("clock", log);
    tasks.onReconnect = () => {
      throw new Error("tasks lost its state");
    };
    notes.onReconnect = () => true;
    const { host } = start(
      [source("tasks", tasks), source("notes", notes, ["tasks"]), source("clock", clock)],
      [status("tasks"), status("notes", ModuleState.Active, null, ["tasks"]), status("clock")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual([
      "activate tasks", "activate notes", "activate clock",
      "reconnect tasks", "reconnect clock",
      "deactivate clock", "deactivate notes", "deactivate tasks",
      "activate tasks", "activate notes", "activate clock"
    ]);
    expect(errors.map(t => [(t instanceof WindowPartFailureException ? t.moduleId : null), FailureFixture.of(t, Error).message, FailureFixture.of(FailureFixture.of(t, Error).cause, Error).message])).toEqual([
      ["tasks", "Its window part failed to continue after the runtime started again.", "tasks lost its state"]
    ]);
  });

  it("withdraws a kept part whose module is no longer active, showing its views' failure, activates a module that became active, keeps the revision of a module that stays failed and moves on one whose failure changed", async () => {
    const tabs = [new ViewTab("notes.list"), new ViewTab("clock.list"), new ViewTab("tasks.list"), new ViewTab("calendar.list")];
    const during: [number[], (string | null)[]][] = [];
    const notes = new WindowPartFixture("notes", log, t => t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load)));
    const clock = new WindowPartFixture("clock", log, t => {
      t.registerView(new ViewContribution("clock.list", "Clock", "schedule", DockSide.Right, true, load));
      const host = TestBed.inject(WindowPartHostService);
      during.push([tabs.map(u => host.revisionOf(u)), tabs.map(u => host.findFailure(u)?.cause ?? null)]);
    });
    notes.onReconnect = () => true;
    const { host } = start(
      [source("notes", notes), source("clock", clock), source("tasks", new WindowPartFixture("tasks", log)), source("calendar", new WindowPartFixture("calendar", log))],
      [status("notes"), status("clock", ModuleState.Failed, "It broke."), status("tasks", ModuleState.Failed, "It is broken."), status("calendar", ModuleState.Failed, "It did not start.")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const revisions = tabs.map(t => host.revisionOf(t));

    bridge.responses.set("desktop.modules", { payload: { modules: [
      status("notes", ModuleState.Failed, "It broke too."), status("clock"), status("tasks", ModuleState.Failed, "It is broken."), status("calendar", ModuleState.Failed, "It broke.")
    ] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "deactivate notes", "activate clock"]);
    expect(host.findFailure(new ViewTab("notes.list"))?.cause).toBe("It broke too.");
    expect(host.findContribution(new ViewTab("notes.list"))).toBeNull();
    expect(host.findContribution(new ViewTab("clock.list"))?.context?.moduleId).toBe("clock");
    expect(revisions).toEqual([1, 1, 1, 1]);
    expect(during).toEqual([[[0, 1, 1, 1], [null, null, "It is broken.", "It did not start."]]]);
    expect(tabs.map(t => host.revisionOf(t))).toEqual([2, 2, 1, 2]);
    expect(host.findFailure(new ViewTab("calendar.list"))?.cause).toBe("It broke.");
    expect(errors).toEqual([]);
  });

  it("moves on the revision of a module that stays failed when its state changes and its cause stays the same", async () => {
    const chat = (state: ModuleState): object => ({ ...status("chat", state, "It waits.", ["tasks"]), ...state === ModuleState.Blocked ? { blockedBy: "tasks" } : {} });
    const tab = new ViewTab("chat.list");
    const { host } = start([source("chat", new WindowPartFixture("chat", log), ["tasks"])], [status("tasks", ModuleState.Failed, "It broke."), chat(ModuleState.Blocked)]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const before = [host.revisionOf(tab), host.findFailure(tab)?.state];

    bridge.responses.set("desktop.modules", { payload: { modules: [status("tasks", ModuleState.Failed, "It broke."), chat(ModuleState.Failed)] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(before).toEqual([1, ModuleState.Blocked]);
    expect([host.revisionOf(tab), host.findFailure(tab)?.state]).toEqual([2, ModuleState.Failed]);
    expect(log).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("keeps a part whose dependency has no window part, with its context", async () => {
    const notes = notesPart(log);
    notes.onReconnect = () => true;
    const { host } = start([source("notes", notes, ["tasks"])], [status("tasks"), status("notes", ModuleState.Active, null, ["tasks"])]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect(host.findContribution(new ViewTab("notes.list"))?.context).toBe(context);
    expect(errors).toEqual([]);
  });

  it("activates a part without its optional dependencies and tells a part that continues when one turns on or off, as its state reads, reporting a listener that fails", async () => {
    const heard: string[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      heard.push(`start ${String(t.isDependencyActive("clock"))}`);
      t.onDependencyChanged((moduleId, isActive) => heard.push(`${moduleId} ${String(isActive)} ${String(t.isDependencyActive(moduleId))}`));
      t.onDependencyChanged(() => {
        throw new Error("The face is gone.");
      });
    });
    notes.onReconnect = () => true;
    const notesSource = new WindowPartSource("notes", [], ["notes.list"], [], [], [], [], [], () => Promise.resolve(notes), [], ["clock", "theme"]);
    const { host } = start([notesSource], [status("clock", ModuleState.Failed, "It failed."), status("notes")]);
    const reconnectAsync = async (generation: number, ...modules: readonly object[]): Promise<void> => {
      bridge.responses.set("desktop.modules", { payload: { modules } });
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
      await vi.waitFor(() => expect(host.generation()).toBe(generation));
    };
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    const first = TestBed.inject(ModuleStatusService).modules().map(t => `${t.id} ${t.state}`).join(",");
    await reconnectAsync(2, status("clock"), status("notes"));
    await reconnectAsync(3, status("clock"), status("notes"));
    await reconnectAsync(4, status("clock", ModuleState.Failed, "It failed."), status("notes"));

    expect(first).toBe("clock Failed,notes Active");
    expect(log).toEqual(["activate notes", "reconnect notes", "reconnect notes", "reconnect notes"]);
    expect(heard).toEqual(["start false", "clock true true", "clock false false"]);
    expect(errors.map(t => [(t instanceof WindowPartFailureException ? t.moduleId : null), FailureFixture.of(t, Error).message, FailureFixture.of(FailureFixture.of(t, Error).cause, Error).message])).toEqual([
      ["notes", "Its window part failed to follow a change of a module it optionally depends on.", "The face is gone."],
      ["notes", "Its window part failed to follow a change of a module it optionally depends on.", "The face is gone."]
    ]);
  });

  it("tells a part that a pass the runtime's restart cut short gave a dependency's state when that dependency comes back off, by the part's own state", async () => {
    const heard: string[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      heard.push(`start ${String(t.isDependencyActive("clock"))}`);
      t.onDependencyChanged((moduleId, isActive) => heard.push(`${moduleId} ${String(isActive)} ${String(t.isDependencyActive(moduleId))}`));
      bridge.publishStartup({ kind: "Connecting", details: [] });
    });
    notes.onReconnect = () => true;
    const notesSource = new WindowPartSource("notes", [], ["notes.list"], [], [], [], [], [], () => Promise.resolve(notes), [], ["clock"]);
    const { host } = start([notesSource], [status("clock"), status("notes"), status("theme")]);
    await vi.waitFor(() => expect(heard).toEqual(["start true"]));

    bridge.responses.set("desktop.modules", { payload: { modules: [status("clock", ModuleState.Failed, "It failed."), status("notes"), status("theme")] } });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect(heard).toEqual(["start true", "clock false false"]);
    expect(errors).toEqual([]);
  });

  it("tells a part that continues that a dependency built again across a restart of the runtime went off as its part deactivated and came on once every part is active", async () => {
    const heard: string[] = [];
    const theme = new WindowPartFixture("theme", log, t => t.onDependencyChanged((moduleId, isActive) => heard.push(`${moduleId} ${String(isActive)} after ${String(log[log.length - 1])}`)));
    theme.onReconnect = () => true;
    const { host } = start([
      source("clock", new WindowPartFixture("clock", log)),
      new WindowPartSource("theme", [], [], [], [], [], [], [], () => Promise.resolve(theme), [], ["clock"])
    ], [status("clock"), status("theme")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    log.splice(0);

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["reconnect clock", "reconnect theme", "deactivate clock", "activate clock"]);
    expect(heard).toEqual(["clock false after deactivate clock", "clock true after activate clock"]);
    expect(errors).toEqual([]);
  });

  it("gives a part, as it activates, the state of each optional dependency settled before it, and false for a module that isn't one", async () => {
    const read: string[] = [];
    const notes = new WindowPartFixture("notes", log, t => read.push(...["clock", "theme", "tasks", "notes"].map(u => `${u} ${String(t.isDependencyActive(u))}`)));
    const notesSource = new WindowPartSource("notes", ["tasks"], ["notes.list"], [], [], [], [], [], () => Promise.resolve(notes), [], ["clock", "theme"]);
    const { host } = start([notesSource], [status("tasks"), status("clock"), status("theme", ModuleState.Failed, "It failed."), status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(read).toEqual(["clock true", "theme false", "tasks false", "notes false"]);
    expect(errors).toEqual([]);
  });

  it("keeps a part's notification handles across a reconnect, so a dismissal reaches a notification the runtime still holds", async () => {
    const saved = new NotificationPost(QualifiedName.parse("notes.saved"), null, "Saved", null, NotificationSeverity.Success, null, [], null);
    bridge.responses.set("desktop.postNotification", { payload: { id: "n1" } });
    bridge.responses.set("desktop.dismissNotification", { payload: null });
    const handles: NotificationHandle[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      void t.postNotificationAsync(saved).then(u => handles.push(u));
    });
    notes.onReconnect = () => true;
    const { host } = start([source("notes", notes, [], [], [], [], [], ["notes.saved"])], [status("notes")]);
    await vi.waitFor(() => expect(handles.length).toBe(1));
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    handles.forEach(t => t.dismiss());
    await vi.waitFor(() => expect(bridge.requests.map(t => t[0])).toContain("desktop.dismissNotification"));
    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes", ModuleState.Failed, "It broke.")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(3));

    expect(log).toEqual(["activate notes", "reconnect notes", "deactivate notes"]);
    expect(bridge.requests.filter(t => t[0].includes("Notification")).map(t => t[0]))
      .toEqual(["desktop.postNotification", "desktop.dismissNotification"]);
    expect(errors).toEqual([]);
  });

  it("stops activating its parts when the runtime drops while one activates, and activates them for the new runtime", async () => {
    let drops = 1;
    const tasks = new WindowPartFixture("tasks", log, () => {
      if (drops-- === 0)
        return;
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
    });
    const { host } = start([source("tasks", tasks), source("notes", notesPart(log))], [status("tasks"), status("notes")]);

    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(log).toEqual(["activate tasks", "reconnect tasks", "deactivate tasks", "activate tasks", "activate notes"]);
    expect(errors).toEqual([]);
  });

  it("starts over from its parts as they are when the runtime drops while a part is continuing, so no part is rebuilt twice or left half kept", async () => {
    const notes = notesPart(log);
    const clock = clockPart(log);
    let calls = 0;
    notes.onReconnect = () => {
      calls++;
      if (calls > 1)
        return true;
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
      return false;
    };
    const { host } = start([source("notes", notes), source("clock", clock)], [status("notes"), status("clock")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const context = host.findContribution(new ViewTab("notes.list"))?.context;

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "activate clock", "reconnect notes", "reconnect notes", "reconnect clock", "deactivate clock", "activate clock"]);
    expect(host.findContribution(new ViewTab("notes.list"))?.context).toBe(context);
    expect(host.findContribution(new ViewTab("clock.list"))?.context?.moduleId).toBe("clock");
    expect([host.revisionOf(new ViewTab("notes.list")), host.revisionOf(new ViewTab("clock.list"))]).toEqual([1, 2]);
    expect(errors).toEqual([]);
  });

  it("gives a module's tabs its revision only once the reload that changed the module ends", async () => {
    const during: number[] = [];
    const notes = new WindowPartFixture("notes", log, t => {
      t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load));
      during.push(TestBed.inject(WindowPartHostService).revisionOf(new ViewTab("notes.list")));
    });
    const { host } = start([source("notes", notes)], [status("notes")]);

    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(during).toEqual([0]);
    expect(host.revisionOf(new ViewTab("notes.list"))).toBe(1);
  });

  it("reloads once for the newest connection when the runtime is ready again more than once before it reloads", async () => {
    const notes = notesPart(log);
    notes.onReconnect = () => true;
    const { host } = start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    for (let index = 0; index < 2; index++) {
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
    }
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect(errors).toEqual([]);
  });

  it("leaves its parts as they are, reporting nothing, when a request fails because the runtime dropped again", async () => {
    const notes = notesPart(log);
    notes.onReconnect = () => true;
    const { host } = start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const request = bridge.request.bind(bridge);
    let drops = 1;
    vi.spyOn(bridge, "request").mockImplementation((method, payload) => {
      if (method !== "desktop.modules" || drops-- === 0)
        return request(method, payload);
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
      return Promise.resolve({ failure: { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." } });
    });

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect(errors).toEqual([]);
  });

  it("keeps a part whose reconnection failed because the connection ended before the window heard so, reports nothing and asks it again once ready", async () => {
    const notes = notesPart(log);
    const { host } = start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    let isDropping = true;
    notes.onReconnect = () => {
      if (!isDropping)
        return true;
      isDropping = false;
      throw new Error("Its options were not read.", { cause: new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime.") });
    };

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(log).toEqual(["activate notes", "reconnect notes"]));
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "reconnect notes", "reconnect notes"]);
    expect([errors, host.failures()]).toEqual([[], []]);
  });

  it("keeps its parts and reports nothing when the runtime's modules are not read because the connection ended before the window heard so", async () => {
    const notes = notesPart(log);
    notes.onReconnect = () => true;
    const { host } = start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    bridge.responses.set("desktop.modules", { failure: { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." } });

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(bridge.requests.filter(t => t[0] === "desktop.modules").length).toBe(2));
    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(log).toEqual(["activate notes", "reconnect notes"]);
    expect([errors, host.failures()]).toEqual([[], []]);
  });

  it("activates a part again once ready when its activation failed because the connection ended, without counting it failed", async () => {
    let isDropping = true;
    const notes = new WindowPartFixture("notes", log, () => {
      if (!isDropping)
        return;
      isDropping = false;
      throw new RuntimeDisconnectedException("Noldova Desktop Sample is not connected to its runtime.");
    });
    const { host } = start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(log).toEqual(["activate notes"]));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    expect(log).toEqual(["activate notes", "activate notes"]);
    expect([errors, host.failures()]).toEqual([[], []]);
  });

  it("loads the saved layout once ready again when reading it failed because the connection ended", async () => {
    const read = vi.spyOn(bridge, "readLayout").mockResolvedValueOnce({ failure: { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." } });
    const { host, loads } = start([], []);
    await vi.waitFor(() => expect(loads.length).toBe(1));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    await vi.waitFor(() => expect(loads.length).toBe(2));
    expect(read).toHaveBeenCalledTimes(2);
    expect(errors.map(t => RuntimeDisconnectedException.isIn(t))).toEqual([true]);
  });

  it("keeps the modules it reported until the runtime reports them again", async () => {
    const seen: string[][] = [];
    let reported: () => readonly ModuleStatus[] = () => [];
    const tasks = new WindowPartFixture("tasks", log, () => {
      seen.push(reported().map(t => t.id));
    });
    const { host } = start([source("tasks", tasks)], [status("tasks")]);
    reported = () => TestBed.inject(ModuleStatusService).modules();
    await vi.waitFor(() => expect(host.generation()).toBe(1));

    bridge.publishStartup({ kind: "Ready", details: [] });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(seen).toEqual([[], ["tasks"]]);
    expect(TestBed.inject(ModuleStatusService).modules().map(t => t.id)).toEqual(["tasks"]);
  });

  it("shows the tab a window part marks as working until the part is withdrawn", async () => {
    let marks = 0;
    const notes = new WindowPartFixture("notes", log, t => {
      if (marks++ === 0)
        t.markWorking("notes.list");
    });
    const { host } = start([source("notes", notes, [], ["notes.list"])], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const shown = labels.isWorking(new ViewTab("notes.list"));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect([shown, labels.isWorking(new ViewTab("notes.list"))]).toEqual([true, false]);
  });

  it("shows the tab a window part marks as waiting until the part is withdrawn", async () => {
    let marks = 0;
    const notes = new WindowPartFixture("notes", log, t => {
      if (marks++ === 0)
        t.markWaiting("notes.list");
    });
    const { host } = start([source("notes", notes, [], ["notes.list"])], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const shown = [labels.isWaiting(new ViewTab("notes.list")), labels.isWorking(new ViewTab("notes.list"))];

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect([shown, labels.isWaiting(new ViewTab("notes.list"))]).toEqual([[true, false], false]);
  });

  it("shows the note a window part sets on a tab until the part is withdrawn", async () => {
    let notes = 0;
    const part = new WindowPartFixture("notes", log, t => {
      if (notes++ === 0)
        t.markNote("notes.list", "for you, no rush");
    });
    const { host } = start([source("notes", part, [], ["notes.list"])], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const shown = labels.noteOf(new ViewTab("notes.list"));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect([shown, labels.noteOf(new ViewTab("notes.list"))]).toEqual(["for you, no rush", null]);
  });

  it("shows the badge a window part sets on its view, set again when the part reactivates", async () => {
    const badge = new ViewBadge(2, "2 new");
    const notes = new WindowPartFixture("notes", log, t => t.setViewBadge("notes.list", badge));
    const { host } = start([source("notes", notes, [], ["notes.list"])], [status("notes")]);
    const labels = TestBed.inject(TabLabelService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const shown = labels.badgeOf(new ViewTab("notes.list"));

    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(shown).toBe(badge);
    expect(labels.badgeOf(new ViewTab("notes.list"))).toBe(badge);
    expect(log).toContain("deactivate notes");
  });

  it("makes Copy follow the selection source a window part registers", async () => {
    const terminal = document.createElement("div");
    terminal.append(document.createElement("textarea"));
    document.body.append(terminal);
    terminal.querySelector("textarea")?.focus();
    const notes = new WindowPartFixture("notes", log, t => t.registerSelectionSource(terminal, { hasSelection: () => true, readSelection: () => "total 8" }));
    const { host } = start([source("notes", notes)], [status("notes")]);
    const edits = TestBed.inject(EditTargetService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const followed = edits.readSelection();
    terminal.remove();

    expect(followed).toBe("total 8");
  });

  it("gives the window the undo a window part provides, and native Undo back once the part deactivates", async () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    window.dispatchEvent(new FocusEvent("focus"));
    const notes = new WindowPartFixture("notes", log, t => t.provideUndo({ canUndo: () => true, undoAsync: () => Promise.resolve() }));
    const { host } = start([source("notes", notes)], [status("notes")]);
    const undo = TestBed.inject(UndoService);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const provided = undo.takesUndo();

    bridge.responses.set("desktop.modules", { payload: { modules: [status("notes", ModuleState.Failed, "It broke.")] } });
    bridge.publishStartup({ kind: "Connecting", details: [] });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));
    button.remove();

    expect(provided).toBe(true);
    expect(undo.takesUndo()).toBe(false);
  });

  it("passes requests to the runtime, and the runtime's events of the name listened for, until the listener stops", async () => {
    const { host } = start([], []);
    const heard: unknown[] = [];
    bridge.responses.set("notes.read", { payload: { title: "Note 1" } });

    const stop = host.onEvent("notes.changed", payload => heard.push(payload));
    bridge.publishEvent("notes.changed", { id: 1 });
    bridge.publishEvent("tasks.changed", { id: 9 });
    stop();
    bridge.publishEvent("notes.changed", { id: 2 });

    expect(await host.requestAsync("notes.read", { id: 1 })).toEqual({ title: "Note 1" });
    expect(heard).toEqual([{ id: 1 }]);
  });

  it("cancels a request whose signal aborts", async () => {
    const { host } = start([], []);
    const cancellation = new AbortController();
    bridge.responses.set("notes.read", new Promise<unknown>(() => undefined));

    const request = host.requestAsync("notes.read", null, cancellation.signal);
    cancellation.abort();

    await expect(request).rejects.toThrowError("The request was cancelled.");
    expect(bridge.cancelledIds).toHaveLength(1);
  });

  it("asks the menu service whether a module declares a dynamic menu group and passes on the items of a group it supplies", () => {
    const { host } = start([], []);
    const menus = TestBed.inject(MenuService);
    const withdraw = vi.fn();
    const declares = vi.spyOn(menus, "declaresDynamicGroup").mockReturnValue(true);
    const provide = vi.spyOn(menus, "provideGroup").mockReturnValue(withdraw);
    const provider = (): readonly MenuItem[] => [];

    expect(host.declaresDynamicMenuGroup("notes", "notes.recent")).toBe(true);
    expect(host.provideMenuGroup("notes.recent", provider)).toBe(withdraw);
    expect(declares).toHaveBeenCalledWith("notes", "notes.recent");
    expect(provide).toHaveBeenCalledWith("notes.recent", provider);
  });

  it("asks the menu service whether a module declares a menu place and passes on the count of a place it supplies", () => {
    const { host } = start([], []);
    const menus = TestBed.inject(MenuService);
    const withdraw = vi.fn();
    const declares = vi.spyOn(menus, "declaresPlace").mockReturnValue(true);
    const provide = vi.spyOn(menus, "provideCount").mockReturnValue(withdraw);
    const provider = (): string | null => null;

    expect(host.declaresMenuPlace("notes", "notes.recentMenu")).toBe(true);
    expect(host.provideMenuCount("notes.recentMenu", provider)).toBe(withdraw);
    expect(declares).toHaveBeenCalledWith("notes", "notes.recentMenu");
    expect(provide).toHaveBeenCalledWith("notes.recentMenu", provider);
  });

  it("asks the setting options service whether a setting is a dynamic choice and passes on its options and refreshes", () => {
    const { host } = start([], []);
    const options = TestBed.inject(SettingOptionsService);
    const stop = vi.fn();
    const isDynamic = vi.spyOn(options, "isDynamic").mockReturnValue(true);
    const provide = vi.spyOn(options, "provide").mockReturnValue(stop);
    const refresh = vi.spyOn(options, "refresh").mockReturnValue(undefined);
    const provider = (): readonly SettingOption[] => [];

    expect(host.declaresDynamicSetting("notes.model")).toBe(true);
    expect(host.provideSettingOptions("notes.model", provider)).toBe(stop);
    host.refreshSettingOptions("notes.model");
    expect(isDynamic).toHaveBeenCalledWith("notes.model");
    expect(provide).toHaveBeenCalledWith("notes.model", provider);
    expect(refresh).toHaveBeenCalledWith("notes.model");
  });

  it("asks the setting check service whether a setting is a checked text and passes on its check", () => {
    const { host } = start([], []);
    const checks = TestBed.inject(SettingCheckService);
    const stop = vi.fn();
    const isChecked = vi.spyOn(checks, "isChecked").mockReturnValue(true);
    const provide = vi.spyOn(checks, "provide").mockReturnValue(stop);
    const check = (): string | null => null;

    expect(host.declaresCheckedSetting("notes.sites")).toBe(true);
    expect(host.provideSettingCheck("notes.sites", check)).toBe(stop);
    expect(isChecked).toHaveBeenCalledWith("notes.sites");
    expect(provide).toHaveBeenCalledWith("notes.sites", check);
  });

  it("asks the setting note service whether a setting is declared and passes on its line", () => {
    const { host } = start([], []);
    const notes = TestBed.inject(SettingNoteService);
    const isSetting = vi.spyOn(notes, "isSetting").mockReturnValue(true);

    expect(host.declaresSetting("notes.sync")).toBe(true);
    const action = new SettingNoteAction("Sync now", "notes.syncNow");
    host.setSettingNote("notes.sync", "Last synced at noon.", action);
    expect(isSetting).toHaveBeenCalledWith("notes.sync");
    expect(notes.read("notes.sync")).toBe("Last synced at noon.");
    expect(notes.readAction("notes.sync")).toBe(action);
  });

  it("asks the person through the confirmation service", async () => {
    const { host } = start([], []);
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), "confirmAsync").mockResolvedValue(true);
    const question = new Confirmation("Delete this note?", "It is deleted for good.", "Delete the note");
    const signal = new AbortController().signal;

    expect(await host.confirmAsync(question, signal)).toBe(true);
    expect(confirm).toHaveBeenCalledWith(question, signal);
  });

  it("does nothing before the runtime is ready", async () => {
    bridge.startup = { kind: "Connecting", details: [] };
    const { host, loads } = start([], []);
    await Promise.resolve();

    bridge.publishStartup({ kind: "WorkInProgress", details: ["Saving"] });

    expect([host.generation(), loads.length, bridge.requests.length]).toEqual([0, 0, 0]);
  });

  it("marks every module in a chain blocked by a module turned off as turned off, and one blocked by a failed module as failed", async () => {
    const { host } = start([
      source("clock", notesPart(log)),
      source("notes", notesPart(log), ["clock"]),
      source("alarm", notesPart(log), ["notes"]),
      source("radio", notesPart(log)),
      source("bell", notesPart(log), ["radio"])
    ], [
      { ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" },
      { ...status("notes", ModuleState.Blocked, "It depends on clock, which is off.", ["clock"]), blockedBy: "clock" },
      { ...status("alarm", ModuleState.Blocked, "It depends on notes, which is not active.", ["notes"]), blockedBy: "notes" },
      status("radio", ModuleState.Failed, "Its runtime part failed to activate."),
      { ...status("bell", ModuleState.Blocked, "It depends on radio, which is not active.", ["radio"]), blockedBy: "radio" }
    ]);

    await vi.waitFor(() => expect(host.failures()).toHaveLength(2));

    expect(["clock", "notes", "alarm", "radio", "bell"].map(t => host.findFailure(new ViewTab(`${t}.list`))?.isTurnedOff)).toEqual([true, true, true, false, false]);
    expect(["clock", "notes", "alarm", "radio", "bell"].map(t => host.findFailure(new DocumentTab(`${t}.note`, "1"))?.moduleId ?? null)).toEqual(["clock", "notes", "alarm", null, null]);
    expect(host.failures().map(t => t.moduleId)).toEqual(["radio", "bell"]);
    expect(["alarm.list", "bell.list"].map(t => TestBed.inject(TabLabelService).of(new ViewTab(t)).icon)).toEqual(["toggle_off", "error"]);
    expect(log).toEqual([]);
  });

  it("counts a module unavailable on this platform, and the modules it blocks, out of the failures, offers no switch for it and keeps its documents' cards with the block glyph", async () => {
    const { host } = start([
      source("shade", notesPart(log)),
      source("notes", notesPart(log), ["shade"]),
      source("radio", notesPart(log))
    ], [
      status("shade", ModuleState.Unavailable, "It doesn't run on Linux."),
      { ...status("notes", ModuleState.Blocked, "It depends on shade, which doesn't run on Linux.", ["shade"]), blockedBy: "shade" },
      status("radio", ModuleState.Failed, "Its runtime part failed to activate.")
    ]);

    await vi.waitFor(() => expect(host.failures()).toHaveLength(1));

    const shade = host.findFailure(new ViewTab("shade.list"));
    expect(["shade", "notes", "radio"].map(t => host.findFailure(new ViewTab(`${t}.list`))?.isTurnedOff)).toEqual([true, true, false]);
    expect([shade?.state, shade?.cause, shade?.switchSetting, host.failures().map(t => t.moduleId)]).toEqual([ModuleState.Unavailable, "It doesn't run on Linux.", null, ["radio"]]);
    expect(["shade", "notes", "radio"].map(t => host.findFailure(new DocumentTab(`${t}.note`, "1"))?.moduleId ?? null)).toEqual(["shade", "notes", null]);
    expect(["shade", "notes", "radio"].map(t => TestBed.inject(TabLabelService).of(new ViewTab(`${t}.list`)).icon)).toEqual(["block", "toggle_off", "error"]);
    expect(log).toEqual([]);
  });

  it("follows desktop.modulesChanged: saves and stops the parts of modules that stopped, dependents first, starts the ones that started and keeps the others", async () => {
    const heard: string[] = [];
    const clock = new WindowPartFixture("clock", log, t => {
      t.registerView(new ViewContribution("clock.list", "Clock", "schedule", DockSide.Right, true, load));
      t.registerDocument(new DocumentContribution("clock.note", load));
      t.registerSave(() => {
        log.push("save clock");
        return Promise.resolve();
      });
    });
    const notes = new WindowPartFixture("notes", log, t => t.registerView(new ViewContribution("notes.list", "Notes", "sticky_note_2", DockSide.Left, true, load)));
    const theme = new WindowPartFixture("theme", log, t => t.onDependencyChanged((moduleId, isActive) => heard.push(`${moduleId} ${String(isActive)}`)));
    const on = [status("clock"), status("notes", ModuleState.Active, null, ["clock"]), status("theme")];
    const off = [
      { ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" },
      { ...status("notes", ModuleState.Blocked, "It depends on clock, which is off.", ["clock"]), blockedBy: "clock", switchSetting: "notes.enabled" },
      status("theme")
    ];
    const { host } = start([
      source("clock", clock, [], ["clock.list"], [], [], [], [], ["clock.note"]),
      source("notes", notes, ["clock"]),
      new WindowPartSource("theme", [], [], [], [], [], [], [], () => Promise.resolve(theme), [], ["clock"])
    ], on);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    log.splice(0);

    bridge.publishEvent("desktop.modulesChanged", { modules: off });
    await vi.waitFor(() => expect(host.findFailure(new ViewTab("clock.list"))?.state).toBe(ModuleState.Off));
    const offView = host.findFailure(new ViewTab("clock.list"));
    const offDocument = host.findFailure(new DocumentTab("clock.note"));
    const blockedView = host.findFailure(new ViewTab("notes.list"));
    const blockedDocument = host.findFailure(new DocumentTab("notes.note"));
    const icons = ["clock.list", "notes.list"].map(t => TestBed.inject(TabLabelService).of(new ViewTab(t)).icon);
    const failures = host.failures().map(t => t.moduleId);
    const stopped = log.splice(0);
    bridge.publishEvent("desktop.modulesChanged", { modules: on });
    await vi.waitFor(() => expect(host.findFailure(new ViewTab("notes.list"))).toBeNull());

    expect(stopped).toEqual(["save clock", "deactivate notes", "deactivate clock"]);
    expect([offView?.switchSetting, offDocument?.moduleId, blockedView?.state, blockedView?.cause, blockedView?.switchSetting, blockedDocument?.moduleId])
      .toEqual(["clock.enabled", "clock", ModuleState.Blocked, "It depends on clock, which is off.", null, "notes"]);
    expect([failures, offView?.isTurnedOff, blockedView?.isTurnedOff]).toEqual([[], true, true]);
    expect(icons).toEqual(["toggle_off", "toggle_off"]);
    expect(log).toEqual(["activate clock", "activate notes"]);
    expect(heard).toEqual(["clock false", "clock true"]);
    expect(host.findContribution(new ViewTab("clock.list"))?.context?.moduleId).toBe("clock");
    expect(TestBed.inject(ModuleStatusService).modules().map(t => `${t.id} ${t.state}`)).toEqual(["clock Active", "notes Active", "theme Active"]);
    expect([host.generation(), bridge.requests.filter(t => t[0] === "desktop.commands").length]).toEqual([1, 3]);
    expect(errors).toEqual([]);
  });

  for (const [kind, hasPart] of [["with a window part", true], ["only in the runtime", false]] as const)
    it(`tells a kept part that a dependency ${kind} went off as soon as it stops, so a module the same pass starts later reads it off there, reporting a listener that fails`, async () => {
      const heard: string[] = [];
      const contexts: IWindowPartContext[] = [];
      const theme = new WindowPartFixture("theme", log, t => {
        contexts.push(t);
        t.onDependencyChanged((moduleId, isActive) => heard.push(`theme hears ${moduleId} ${String(isActive)}`));
        t.onDependencyChanged(() => {
          throw new Error("The face is gone.");
        });
      });
      const radio = new WindowPartFixture("radio", log, () => heard.push(`radio starts, theme reads clock ${String(contexts[0]?.isDependencyActive("clock"))}`));
      const { host } = start([
        ...(hasPart ? [source("clock", new WindowPartFixture("clock", log))] : []),
        new WindowPartSource("theme", [], [], [], [], [], [], [], () => Promise.resolve(theme), [], ["clock"]),
        source("radio", radio)
      ], [status("clock"), status("theme"), { ...status("radio", ModuleState.Off), switchSetting: "radio.enabled" }]);
      await vi.waitFor(() => expect(host.generation()).toBe(1));
      log.splice(0);

      bridge.publishEvent("desktop.modulesChanged", { modules: [{ ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" }, status("theme"), status("radio")] });
      await vi.waitFor(() => expect(TestBed.inject(ModuleStatusService).modules().map(t => `${t.id} ${t.state}`)).toEqual(["clock Off", "theme Active", "radio Active"]));

      expect(log).toEqual([...(hasPart ? ["deactivate clock"] : []), "activate radio"]);
      expect(heard).toEqual(["theme hears clock false", "radio starts, theme reads clock false"]);
      expect(errors.map(t => t instanceof WindowPartFailureException ? [t.moduleId, t.message, t.cause instanceof Error ? t.cause.message : null] : t)).toEqual([
        ["theme", "Its window part failed to follow a change of a module it optionally depends on.", "The face is gone."]
      ]);
    });

  it("brings a document a running part opens while modules switch to the front once the switch ends, and restores those a part the switch starts opens", async () => {
    const asked: (() => void)[] = [];
    const clock = new WindowPartFixture("clock", log, t => {
      t.registerDocument(new DocumentContribution("clock.note", load));
      t.openDocument("clock.note", "1", "Clock 1");
      asked.forEach(u => u());
    });
    const notes = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    const { host, layout } = start([source("clock", clock, [], []), source("notes", notes, [], [])],
      [{ ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" }, status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    for (const instance of ["1", "2"])
      host.openDocument("notes", "notes.note", instance, new DocumentHeading(`Note ${instance}`), false);
    asked.push(() => host.openDocument("notes", "notes.note", "1", new DocumentHeading("Note 1"), true));
    const before = layout.layout().documents.active;

    bridge.publishEvent("desktop.modulesChanged", { modules: [status("clock"), status("notes")] });
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toContainEqual(new DocumentTab("clock.note", "1")));

    expect(before).toEqual(new DocumentTab("notes.note", "2"));
    expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1"), new DocumentTab("notes.note", "2"), new DocumentTab("clock.note", "1")]);
    expect(layout.layout().documents.active).toEqual(new DocumentTab("notes.note", "1"));
  });

  it("leaves the active tab as it is when the only document opened while modules switch is one a part the switch starts opens while it activates", async () => {
    const clock = new WindowPartFixture("clock", log, t => {
      t.registerDocument(new DocumentContribution("clock.note", load));
      t.openDocument("clock.note", "1", "Clock 1");
    });
    const notes = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    const { host, layout } = start([source("clock", clock, [], []), source("notes", notes, [], [])],
      [{ ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" }, status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    for (const instance of ["1", "2"])
      host.openDocument("notes", "notes.note", instance, new DocumentHeading(`Note ${instance}`), false);

    bridge.publishEvent("desktop.modulesChanged", { modules: [status("clock"), status("notes")] });
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toContainEqual(new DocumentTab("clock.note", "1")));

    expect(layout.layout().documents.active).toEqual(new DocumentTab("notes.note", "2"));
  });

  it("brings a document a part the switch started opens after its activation, while a later part still activates, to the front once the switch ends", async () => {
    let clockContext: IWindowPartContext | null = null;
    const clock = new WindowPartFixture("clock", log, t => {
      t.registerDocument(new DocumentContribution("clock.note", load));
      t.openDocument("clock.note", "1", "Clock 1");
      clockContext = t;
    });
    const radio = new WindowPartFixture("radio", log, () => clockContext?.openDocument("clock.note", "2", "Clock 2"));
    const notes = new WindowPartFixture("notes", log, t => t.registerDocument(new DocumentContribution("notes.note", load)));
    const { host, layout } = start([source("clock", clock, [], []), source("radio", radio, [], [], [], [], [], [], []), source("notes", notes, [], [])],
      [{ ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" }, { ...status("radio", ModuleState.Off), switchSetting: "radio.enabled" }, status("notes")]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    host.openDocument("notes", "notes.note", "1", new DocumentHeading("Note 1"), false);
    log.splice(0);

    bridge.publishEvent("desktop.modulesChanged", { modules: [status("clock"), status("radio"), status("notes")] });
    await vi.waitFor(() => expect(layout.layout().documents.tabs).toContainEqual(new DocumentTab("clock.note", "2")));

    expect(log).toEqual(["activate clock", "activate radio"]);
    expect(layout.layout().documents.tabs).toEqual([new DocumentTab("notes.note", "1"), new DocumentTab("clock.note", "1"), new DocumentTab("clock.note", "2")]);
    expect(layout.layout().documents.active).toEqual(new DocumentTab("clock.note", "2"));
  });

  it("keeps a part that failed for its own reasons as it is on a switch, stops a part whose save fails, reports a malformed modulesChanged and drops one the runtime left", async () => {
    let brokenLoads = 0;
    const broken = new WindowPartSource("broken", [], ["broken.list"], [], [], [], [], [], () => {
      brokenLoads++;
      return Promise.reject(new Error("The part broke."));
    });
    const clock = new WindowPartFixture("clock", log, t => t.registerSave(() => Promise.reject(new Error("The clock would not save."))));
    const clockOff = { ...status("clock", ModuleState.Off), switchSetting: "clock.enabled" };
    const radioOff = { ...status("radio", ModuleState.Off), switchSetting: "radio.enabled" };
    const { host } = start([broken, source("clock", clock)], [status("broken"), status("clock"), radioOff]);
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    errors.splice(0);
    log.splice(0);
    const brokenCause = host.findFailure(new ViewTab("broken.list"))?.cause;
    const request = bridge.request.bind(bridge);
    let releaseCommands: (value: unknown) => void = () => undefined;
    const commands = new Promise<unknown>(resolve => {
      releaseCommands = resolve;
    });

    bridge.publishEvent("desktop.modulesChanged", "not a list");
    bridge.publishEvent("desktop.modulesChanged", { modules: [status("broken"), clockOff, radioOff] });
    await vi.waitFor(() => expect(host.findFailure(new ViewTab("clock.list"))?.state).toBe(ModuleState.Off));
    const switched = [brokenLoads, host.findFailure(new ViewTab("broken.list"))?.cause, log.splice(0)];
    vi.spyOn(bridge, "request").mockImplementation((method, payload) => method === "desktop.commands" ? commands : request(method, payload));
    bridge.publishEvent("desktop.modulesChanged", { modules: [status("broken"), status("clock"), radioOff] });
    await vi.waitFor(() => expect(bridge.request).toHaveBeenCalledWith("desktop.commands", null, expect.any(Number)));
    bridge.publishStartup({ kind: "Connecting", details: [] });
    releaseCommands(await request("desktop.commands", null));
    bridge.responses.set("desktop.modules", { payload: { modules: [status("broken"), clockOff, radioOff] } });
    bridge.publishStartup({ kind: "Ready", details: [] });
    await vi.waitFor(() => expect(host.generation()).toBe(2));

    expect(switched).toEqual([1, brokenCause, ["deactivate clock"]]);
    expect(log).toEqual([]);
    expect(errors[0]).toBeInstanceOf(Error);
    expect(errors.slice(1, 2).map(t => [(t instanceof WindowPartFailureException ? t.moduleId : null), FailureFixture.of(t, Error).message, FailureFixture.of(FailureFixture.of(t, Error).cause, Error).message]))
      .toEqual([["clock", "Its window part failed to save while Noldova Desktop Sample was closing.", "The clock would not save."]]);
    expect(host.findFailure(new ViewTab("broken.list"))?.state).toBe(ModuleState.Failed);
    expect(TestBed.inject(ModuleStatusService).modules().map(t => `${t.id} ${t.state}`)).toEqual(["broken Failed", "clock Off", "radio Off"]);
    expect(host.failures().map(t => t.moduleId)).toEqual(["broken"]);
  });

  for (const [tabStyle, names] of [["browser", ["desktop.tabs", "notes.list"]], ["panel", ["notes.list"]]] as const)
    it(`registers ${names.length > 1 ? "the shell's tabs as a view before the parts' views" : "only the parts' views"} in an app with tabs in the ${tabStyle} style`, async () => {
      TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle } }] });
      const { host, layout } = start([source("notes", notesPart(log))], [status("notes")]);
      await vi.waitFor(() => expect(host.generation()).toBe(1));

      expect(layout.registry().views.map(t => t.name)).toEqual(names);
      expect(host.findContribution(ShellViews.tabsTab)?.context).toBeNull();
      expect(TestBed.inject(TabLabelService).of(ShellViews.tabsTab).title).toBe("Tabs");
    });

  it("marks the documents that draw the window's row in the registry", async () => {
    const part = new WindowPartFixture("notes", log, t => {
      t.registerDocument(new DocumentContribution("notes.note", load, undefined, { drawsWindowRow: true }));
      t.registerDocument(new DocumentContribution("notes.page", load));
    });
    const { layout } = start([source("notes", part, [], [], [], [], [], [], ["notes.note", "notes.page"])], [status("notes")]);
    await vi.waitFor(() => expect(layout.registry().hasDocument("notes.page")).toBe(true));

    expect([layout.registry().drawsWindowRow("notes.note"), layout.registry().drawsWindowRow("notes.page")]).toEqual([true, false]);
  });

  it.each([
    ["start", (): void => {
      bridge.publishStartup({ kind: "Connecting", details: [] });
      bridge.publishStartup({ kind: "Ready", details: [] });
    }],
    ["report of the modules", (): void => bridge.publishEvent("desktop.modulesChanged", { modules: [status("notes")] })]
  ])("starts no part before it knows whether the window takes input, and asks again with the next %s when it can't learn it", async (_, goOn) => {
    const failure = new Error("No answer.");
    let answer: (hold: unknown) => void = () => undefined;
    vi.spyOn(bridge, "readInputHold").mockRejectedValueOnce(failure).mockReturnValueOnce(new Promise(resolve => {
      answer = resolve;
    }));
    const isHeld: boolean[] = [];
    const notes = new WindowPartFixture("notes", log, () => isHeld.push(TestBed.inject(InputHoldService).isTurningOff("notes")));
    start([source("notes", notes)], [status("notes")]);
    await vi.waitFor(() => expect(errors).toEqual([failure]));

    goOn();
    await vi.waitFor(() => expect(bridge.readInputHold).toHaveBeenCalledTimes(2));
    await new Promise(resolve => requestAnimationFrame(resolve));
    const early = [...log];
    answer({ isHeld: true, moduleIds: ["notes"], turn: null });
    await vi.waitFor(() => expect(isHeld).toEqual([true]));

    expect([early, errors]).toEqual([[], [failure]]);
  });

  it("doesn't say that a turn is applied when the runtime can't tell, and reports only a failure of another kind", async () => {
    const { host } = start([source("clock", clockPart(log))], [status("clock")]);
    onTestFinished(TestBed.inject(InputHoldService).listen());
    await vi.waitFor(() => expect(host.generation()).toBe(1));
    const broken = new Error("The answer broke.");

    for (const [turn, respond] of [() => Promise.reject(broken), () => Promise.resolve({ failure: { code: "Disconnected", message: "Gone." } }), () => Promise.resolve({ payload: null })].entries()) {
      bridge.responses.set("desktop.switchesHandled", respond());
      bridge.applySwitch(turn);
      await new Promise(resolve => requestAnimationFrame(resolve));
    }

    expect([bridge.turnOffCalls, errors]).toEqual([["applied 2"], [broken]]);
  });
});
