/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, ErrorHandler, type InputSignal, type Signal, type Type, type WritableSignal, inject, input, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";

import { ModuleState, NotificationReference } from "@noldova/desktop.protocol";

import { AppearanceFixture } from "@noldova/ui.components.angular/testing";
import { TabContentComponent } from "../../../../src/app/components/tab-content/tab-content.component";
import { ViewToolbarBandComponent } from "../../../../src/app/components/view-toolbar-band/view-toolbar-band.component";
import { ContentPadding } from "../../../../src/app/enums/content-padding";
import { MicrophoneState } from "../../../../src/app/enums/microphone-state";
import { PanelEdge } from "../../../../src/app/enums/panel-edge";
import { FileSaveOutcome } from "../../../../src/app/enums/file-save-outcome";
import { WindowPartFailureException } from "../../../../src/app/exceptions/window-part-failure.exception";
import type { IWindowPartContext } from "../../../../src/app/interfaces/i-window-part-context";
import type { ContentPaddingRef } from "../../../../src/app/models/content-padding-ref";
import { ContributionMatch } from "../../../../src/app/models/contribution-match";
import { IssuedFileGrants } from "../../../../src/app/models/issued-file-grants";
import type { Bounds } from "../../../../src/app/models/layout/bounds";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { Layout } from "../../../../src/app/models/layout/layout";
import type { Tab } from "../../../../src/app/models/layout/tab";
import { ViewTab } from "../../../../src/app/models/layout/view-tab";
import { ModuleFailure } from "../../../../src/app/models/module-failure";
import { ShellDocuments } from "../../../../src/app/models/shell-documents";
import { WindowPartContext } from "../../../../src/app/models/window-part-context";
import { WindowPartSource } from "../../../../src/app/models/window-part-source";
import { PageTokens } from "../../../../src/app/models/page-tokens";
import { WindowPartTokens } from "../../../../src/app/models/window-part-tokens";
import { DockGrowthService } from "../../../../src/app/services/dock-growth.service";
import { TabFocusService } from "../../../../src/app/services/tab-focus.service";
import { TabLabelService } from "../../../../src/app/services/tab-label.service";
import { ToolbarDragService } from "../../../../src/app/services/toolbar-drag.service";
import { ToolbarService } from "../../../../src/app/services/toolbar.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { FakeTimeFormats } from "../../../../src/testing/models/fake-time-formats";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { FakeWindowDialog } from "../../../fixtures/fake-window-dialog.fixture";
import { LayoutFixture } from "../../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../../fixtures/layout-service.fixture";
import { ModuleStatusFixture } from "../../../fixtures/module-status.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";

@Component({
  selector: "nol-test-view",
  template: "<p class=\"view\">notes</p>"
})
class TestViewComponent {
  public static contexts: IWindowPartContext[] = [];

  public constructor() {
    TestViewComponent.contexts.push(inject(WindowPartTokens.context));
  }
}

@Component({
  selector: "nol-test-document",
  template: "<p class=\"document\">{{ instance() }}: {{ title() }}</p>"
})
class TestDocumentComponent {
  public readonly instance: InputSignal<string> = input.required<string>();
  public readonly title: InputSignal<string> = input.required<string>();
}

@Component({
  selector: "nol-test-page",
  template: "<p class=\"page\">page</p>"
})
class TestPageComponent {
}

@Component({
  selector: "nol-test-band-page",
  imports: [ViewToolbarBandComponent],
  template: "<nol-view-toolbar-band />"
})
class TestBandPageComponent {
}

@Component({
  selector: "nol-test-fields-band-page",
  imports: [ViewToolbarBandComponent],
  template: "<nol-view-toolbar-band /><input class=\"first\" aria-label=\"First\"><input class=\"second\" aria-label=\"Second\">"
})
class TestFieldsBandPageComponent {
}

@Component({
  selector: "nol-test-shell-document",
  template: "<p class=\"shell-document\">settings</p>"
})
class TestShellDocumentComponent {
  public static contexts: (IWindowPartContext | null)[] = [];

  public constructor() {
    TestShellDocumentComponent.contexts.push(inject(WindowPartTokens.context, { optional: true }));
  }
}

class StubWindowPartHost {
  public readonly revisions: WritableSignal<ReadonlyMap<string, number>> = signal(new Map());
  public readonly contributions: Map<string, ContributionMatch> = new Map();
  public readonly failures: Map<string, ModuleFailure> = new Map();

  public findContribution(tab: Tab): ContributionMatch | null {
    return this.contributions.get(tab.key) ?? null;
  }

  public findFailure(tab: Tab): ModuleFailure | null {
    return this.failures.get(tab.key) ?? null;
  }

  public revisionOf(tab: Tab): number {
    return this.revisions().get(tab.key) ?? 0;
  }
}

class FakeToolbarService {
  public rowsOf(): readonly unknown[] {
    return [];
  }
}

class FakeToolbarDragService {
  public readonly dragging: WritableSignal<null> = signal(null);
  public readonly target: WritableSignal<null> = signal(null);
  public readonly band: WritableSignal<null> = signal(null);

  public begin(): undefined {
    return undefined;
  }
}

class BandPage {
  public readonly first: HTMLInputElement;
  public readonly second: HTMLInputElement;
  public readonly button: HTMLButtonElement;

  public constructor(first: HTMLInputElement, second: HTMLInputElement, button: HTMLButtonElement) {
    this.first = first;
    this.second = second;
    this.button = button;
  }
}

class BandPageFixture {
  public static async renderAsync(host: StubWindowPartHost, page: Type<unknown>, tab: ViewTab): Promise<HTMLElement> {
    TestBed.overrideProvider(ToolbarService, { useValue: new FakeToolbarService() });
    TestBed.overrideProvider(ToolbarDragService, { useValue: new FakeToolbarDragService() });
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(page), null, ContentPadding.Default));
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    await fixture.whenStable();
    return DomFixture.host(fixture);
  }

  public static async renderFieldsAsync(host: StubWindowPartHost): Promise<BandPage> {
    const element = await BandPageFixture.renderAsync(host, TestFieldsBandPageComponent, new ViewTab("notes.board"));
    return new BandPage(DomFixture.oneOf(element, "input.first", HTMLInputElement), DomFixture.oneOf(element, "input.second", HTMLInputElement), BandPageFixture.addButton(element));
  }

  public static addButton(element: HTMLElement): HTMLButtonElement {
    return DomFixture.oneOf(element, "nol-view-toolbar-band", HTMLElement).appendChild(document.createElement("button"));
  }

  public static escape(target: HTMLElement, isShifted: boolean = false): boolean {
    return target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", shiftKey: isShifted, bubbles: true, cancelable: true }));
  }
}

describe("TabContentComponent", () => {
  const context = new WindowPartContext(new WindowPartSource("notes", [], [], [], [], [], [], [], () => Promise.reject(new Error("unused"))), {
    agentControl: signal(null),
    maximizedDock: signal(null),
    hasDocuments: signal(false),
    platform: "linux",
    timeFormats: new FakeTimeFormats().service,
    windowKey: "main",
    microphone: { state: signal(MicrophoneState.Off), loudness: signal(0), placeButton: () => () => undefined, stop: () => undefined },
    isElevated: false,
    isBrowserApp: false,
    isWindowTranslucent: signal(false),
    requestAsync: () => Promise.resolve(null),
    onEvent: () => () => undefined,
    openDocument: () => undefined,
    keepDocument: () => undefined,
    prepareDocument: () => undefined,
    closeDocument: () => undefined,
    forgetDocument: () => undefined,
    onDocumentClosed: () => () => undefined,
    onTabRenamed: () => () => undefined,
    registerUnsavedText: () => () => undefined,
    readKeptTextsAsync: () => Promise.resolve([]),
    forgetKeptTextAsync: () => Promise.resolve(),
    registerCloseCheck: () => () => undefined,
    onDocumentLeaving: () => () => undefined,
    onTabGroupClosing: () => () => undefined,
    openTabGroup: () => undefined,
    registerPathOpener: () => () => undefined,
    listOpenDocumentsAsync: () => Promise.resolve([]),
    updateDocument: () => undefined,
    openDocumentLook: () => undefined,
    updateDocumentLook: () => undefined,
    openView: () => undefined,
    updateView: () => undefined,
    closeView: () => undefined,
    returnView: () => undefined,
    closeDialog: () => undefined,
    showView: () => undefined,
    hideViewDock: () => undefined,
    growViewDock: () => () => undefined,
    requestTranslucentWindow: () => () => undefined,
    showViewAccentEdge: () => () => undefined,
    showDocumentAccentEdge: () => () => undefined,
    viewDockOf: () => signal(null),
    viewGroupOf: () => signal(null),
    documentGroupOf: () => signal(null),
    onViewClosed: () => () => undefined,
    recordPlace: () => undefined,
    forgetPlace: () => undefined,
    onPlaceShown: () => () => undefined,
    showInDialogAsync: () => Promise.resolve(),
    openBelowWindowRow: () => null,
    openDialog: () => new FakeWindowDialog(),
    confirmAsync: () => Promise.resolve(false),
    log: () => undefined,
    noteIcon: () => undefined,
    setTabWorking: () => undefined,
    setTabWaiting: () => undefined,
    setTabNote: () => undefined,
    registerSelectionSource: () => () => undefined,
    provideUndo: () => () => undefined,
    openLinkAsync: () => Promise.resolve(),
    showLinkMenu: () => undefined,
    registerInAppBrowser: () => () => undefined,
    closeWindowAsync: () => Promise.resolve(),
    showInFolderAsync: () => Promise.resolve(),
    openFileAsync: () => Promise.resolve(),
    openWebViewAsync: () => Promise.reject(new Error("unused")),
    onWebViewDownload: () => () => undefined,
    readWebViewDownloadsAsync: () => Promise.resolve([]),
    actOnWebViewDownloadAsync: () => Promise.resolve(false),
    readWebViewPermissionsAsync: () => Promise.resolve([]),
    setWebViewPermissionAsync: () => Promise.resolve(false),
    clearWebViewPermissionsAsync: () => Promise.resolve(false),
    chooseFolderAsync: () => Promise.resolve(null),
    chooseFilePathAsync: () => Promise.resolve(null),
    saveFileAsync: () => Promise.resolve(FileSaveOutcome.Cancelled),
    chooseFilesAsync: () => Promise.resolve(IssuedFileGrants.none),
    grantFilesAsync: () => Promise.resolve(IssuedFileGrants.none),
    discardFileGrants: () => undefined,
    isCommandRegistered: () => false,
    findPlaceholderName: () => null,
    runCommandAsync: () => Promise.resolve(null),
    findWindowCommand: () => null,
    findWindowCommands: () => [],
    keyOf: () => signal(null),
    postNotificationAsync: () => Promise.resolve(new NotificationReference("1")),
    pasteAsync: () => Promise.resolve(null),
    dismissNotification: () => undefined,
    showMomentaryNotification: () => () => undefined,
    readSetting: () => undefined,
    readSettingAsync: () => Promise.reject(new Error("unused")),
    writeSettingAsync: () => Promise.resolve(),
    resetSettingAsync: () => Promise.resolve(),
    onSettingChanged: () => () => undefined,
    declaresDynamicMenuGroup: () => false,
    provideMenuGroup: () => () => undefined,
    declaresMenuPlace: () => false,
    provideMenuCount: () => () => undefined,
    declaresDynamicSetting: () => false,
    provideSettingOptions: () => () => undefined,
    refreshSettingOptions: () => undefined,
    declaresCheckedSetting: () => false,
    provideSettingCheck: () => () => undefined,
    declaresSetting: () => false,
    setSettingNote: () => undefined,
    setViewBadge: () => undefined,
    refresh: () => undefined
  });
  let host: StubWindowPartHost;

  beforeEach(() => {
    PreloadBridgeFixture.install();
    host = new StubWindowPartHost();
    TestViewComponent.contexts = [];
    TestBed.configureTestingModule({ providers: [{ provide: WindowPartHostService, useValue: host },
      { provide: DockGrowthService, useValue: { minimumOf: () => null, fit: () => undefined } }] });
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  function paintedBackground(element: Element): string {
    const color = getComputedStyle(element).backgroundColor;
    const parent = element.parentElement;
    return color !== "rgba(0, 0, 0, 0)" || Object.isNull(parent) ? color : paintedBackground(parent);
  }

  async function renderAsync(tab: Tab): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    await fixture.whenStable();
    return DomFixture.host(fixture);
  }

  it("shows a view with its module's context, and marks itself as the module's part for the module's own F6 and Shift+F6", async () => {
    const tab = new ViewTab("notes.list");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.Default));

    const element = await renderAsync(tab);

    expect([element.querySelector(".view")?.textContent, element.getAttribute("data-part-owner")]).toEqual(["notes", "notes"]);
    expect(TestViewComponent.contexts).toEqual([context]);
  });

  it("shows a document with its instance and title", async () => {
    const tab = new DocumentTab("notes.note", "1");
    TestBed.inject(TabLabelService).setTitle(tab, "Note 1");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestDocumentComponent), context, ContentPadding.Default));

    const element = await renderAsync(tab);

    expect(element.querySelector(".document")?.textContent).toBe("1: Note 1");
  });

  it("shows an instance of a view with its instance and title", async () => {
    const tab = new ViewTab("terminal.shell", "2");
    TestBed.inject(TabLabelService).setTitle(tab, "bash");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestDocumentComponent), context, ContentPadding.Default));

    const element = await renderAsync(tab);

    expect([element.querySelector(".document")?.textContent, element.getAttribute("data-part-owner")]).toEqual(["2: bash", "terminal"]);
  });

  it("shows a shell document without a part's context or inputs", async () => {
    const tab = new DocumentTab("desktop.settings");
    TestShellDocumentComponent.contexts = [];
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestShellDocumentComponent), null, ContentPadding.Default));

    const element = await renderAsync(tab);

    expect(element.querySelector(".shell-document")?.textContent).toBe("settings");
    expect(TestShellDocumentComponent.contexts).toEqual([null]);
  });

  it("keeps its content while only another tab's revision changes", async () => {
    const tab = ShellDocuments.settingsTab;
    TestShellDocumentComponent.contexts = [];
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestShellDocumentComponent), null, ContentPadding.Default));
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    await fixture.whenStable();
    const element: HTMLElement = DomFixture.host(fixture);
    const shown = element.querySelector(".shell-document");

    host.revisions.set(new Map([[new ViewTab("clock.face").key, 1]]));
    await fixture.whenStable();

    expect(element.querySelector(".shell-document")).toBe(shown);
    expect(TestShellDocumentComponent.contexts).toEqual([null]);
  });

  it("keeps its content when it is given an equal tab", async () => {
    host.contributions.set(new ViewTab("notes.list").key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.Default));
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", new ViewTab("notes.list"));
    await fixture.whenStable();
    const element: HTMLElement = DomFixture.host(fixture);
    const shown = element.querySelector(".view");

    fixture.componentRef.setInput("tab", new ViewTab("notes.list"));
    await fixture.whenStable();

    expect(element.querySelector(".view")).toBe(shown);
    expect(TestViewComponent.contexts).toEqual([context]);
  });

  it("gives its page the toolbar band of its view or document, with the page's name and instance as arguments", async () => {
    const bandOf = async (tab: Tab): Promise<readonly unknown[]> => {
      host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
      const fixture = TestBed.createComponent(TabContentComponent);
      fixture.componentRef.setInput("tab", tab);
      await fixture.whenStable();
      const page = fixture.debugElement.query(By.directive(TestPageComponent)).injector.get(PageTokens.toolbarBand);
      return [page.band, page.context];
    };

    expect([await bandOf(new ViewTab("notes.list")), await bandOf(new ViewTab("notes.session", "one")), await bandOf(new DocumentTab("notes.note", "1"))]).toEqual([
      ["notes.list", { view: "notes.list" }], ["notes.session", { view: "notes.session", instance: "one" }], ["notes.note", { document: "notes.note", instance: "1" }]
    ]);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`shows its page's toolbar band on the page's own background, covering and docked, in the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        try {
          TestBed.overrideProvider(ToolbarService, { useValue: { rowsOf: () => [] } });
          TestBed.overrideProvider(ToolbarDragService, { useValue: { dragging: signal(null), begin: () => undefined, target: signal(null), band: signal(null) } });
          const tab = new ViewTab("notes.board");
          host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestBandPageComponent), null, ContentPadding.Default));
          const fixture = TestBed.createComponent(TabContentComponent);
          fixture.componentRef.setInput("tab", tab);
          await fixture.whenStable();
          const element = DomFixture.host(fixture);
          element.classList.add("nol-tab-content-covering");
          const band = DomFixture.oneOf(element, "nol-toolbar-band", HTMLElement);
          const covering = [paintedBackground(band), getComputedStyle(element).backgroundColor];
          fixture.componentRef.setInput("isDocked", true);
          fixture.detectChanges();
          const docked = [paintedBackground(band), getComputedStyle(element).backgroundColor];

          expect([covering, docked]).toEqual([
            [AppearanceFixture.readColor(theme, mode, "panel"), AppearanceFixture.readColor(theme, mode, "panel")],
            [AppearanceFixture.readColor(theme, mode, "window"), AppearanceFixture.readColor(theme, mode, "window")]
          ]);
        }
        finally {
          AppearanceFixture.reset();
        }
      });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`leaves its page's toolbar band clear on its card in a faded window, and keeps the cover over a hidden view opaque, in the ${theme.id} theme in ${mode} mode`, async () => {
        const page = document.documentElement;
        AppearanceFixture.apply(theme, mode);
        page.classList.add("nol-window-faded");
        page.style.setProperty("--nol-window-opacity", "60%");
        page.style.setProperty("--nol-window-faded", "color-mix(in srgb, var(--nol-window) var(--nol-window-opacity), transparent)");
        try {
          TestBed.overrideProvider(ToolbarService, { useValue: { rowsOf: () => [] } });
          TestBed.overrideProvider(ToolbarDragService, { useValue: { dragging: signal(null), begin: () => undefined, target: signal(null), band: signal(null) } });
          const tab = new ViewTab("notes.board");
          host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestBandPageComponent), null, ContentPadding.Default));
          const fixture = TestBed.createComponent(TabContentComponent);
          fixture.componentRef.setInput("tab", tab);
          await fixture.whenStable();
          const element = DomFixture.host(fixture);
          const band = DomFixture.oneOf(element, "nol-toolbar-band", HTMLElement);
          const clear = DomFixture.alphaOf(getComputedStyle(band).backgroundColor);
          element.classList.add("nol-tab-content-covering");
          const covering = getComputedStyle(element).backgroundColor;
          fixture.componentRef.setInput("isDocked", true);
          fixture.detectChanges();

          expect(clear).toBe(0);
          expect([covering, getComputedStyle(element).backgroundColor]).toEqual([AppearanceFixture.readColor(theme, mode, "panel"), AppearanceFixture.readColor(theme, mode, "window")]);
        }
        finally {
          page.classList.remove("nol-window-faded");
          page.style.removeProperty("--nol-window-opacity");
          page.style.removeProperty("--nol-window-faded");
          AppearanceFixture.reset();
        }
      });

  it("moves an asked focus into its web view before its first control, and on from that control into a view that shows later, and then back where it was", async () => {
    const tab = new ViewTab("notes.board");
    const page = await BandPageFixture.renderFieldsAsync(host);
    const focus = TestBed.inject(TabFocusService);
    const content = DomFixture.present(page.first.parentElement);
    const view = content.appendChild(document.createElement("div"));
    view.className = "nol-web-view-guest";
    view.tabIndex = -1;
    const askAsync = async (): Promise<Element | null> => {
      focus.focusContent(tab);
      await vi.waitFor(() => expect(focus.isContentAsked(tab)).toBe(false));
      return document.activeElement;
    };

    view.style.visibility = "hidden";
    const control = await askAsync();
    view.style.visibility = "";
    focus.enterView(tab, view);
    const shown = document.activeElement;
    view.blur();
    const again = await askAsync();
    page.second.focus();
    page.second.blur();
    const back = await askAsync();

    expect([control instanceof HTMLElement && content.contains(control), control === view, shown, again, back]).toEqual([true, false, view, view, page.second]);
  });

  it("leaves a web view out of an asked focus while it only paints behind for an agent, also when it had the focus last", async () => {
    const tab = new ViewTab("notes.board");
    const page = await BandPageFixture.renderFieldsAsync(host);
    const focus = TestBed.inject(TabFocusService);
    const frame = DomFixture.present(page.first.parentElement).appendChild(document.createElement("div"));
    const view = frame.appendChild(document.createElement("div"));
    view.className = "nol-web-view-guest";
    view.tabIndex = -1;
    view.focus();
    view.blur();
    frame.className = "nol-web-view-behind";

    focus.focusContent(tab);
    await vi.waitFor(() => expect(focus.isContentAsked(tab)).toBe(false));
    const active = document.activeElement;

    expect([active === view, active !== document.body && frame.parentElement?.contains(active)]).toEqual([false, true]);
  });

  it("moves an asked focus into its web view when nothing in it had the focus yet", async () => {
    const tab = new ViewTab("notes.board");
    const page = await BandPageFixture.renderFieldsAsync(host);
    const focus = TestBed.inject(TabFocusService);
    const view = DomFixture.present(page.first.parentElement).appendChild(document.createElement("div"));
    view.className = "nol-web-view-guest";
    view.tabIndex = -1;

    focus.focusContent(tab);
    await vi.waitFor(() => expect(focus.isContentAsked(tab)).toBe(false));

    expect(document.activeElement).toBe(view);
  });

  it("gives the focus back where it was in its page on Escape in the page's toolbar band, and to the page's first control when it had none", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);

    page.button.focus();
    const isFreshTaken = !BandPageFixture.escape(page.button);
    const fresh = document.activeElement;
    page.second.focus();
    page.button.focus();
    const isTaken = !BandPageFixture.escape(page.button);

    expect([isFreshTaken, fresh === page.first, isTaken]).toEqual([true, true, true]);
    expect(document.activeElement).toBe(page.second);
  });

  it("gives the focus back in one Escape though the band's control stops the key, as its tooltip does to hide itself", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);
    page.button.addEventListener("keydown", event => event.stopPropagation());

    page.second.focus();
    page.button.focus();
    BandPageFixture.escape(page.button);

    expect(document.activeElement).toBe(page.second);
  });

  it("gives the focus to its tab on Escape in the page's toolbar band when the page has no control outside the band", async () => {
    const tab = new ViewTab("notes.board");
    const button = BandPageFixture.addButton(await BandPageFixture.renderAsync(host, TestBandPageComponent, tab));
    const tabElement = document.body.appendChild(document.createElement("button"));
    tabElement.dataset["tabKey"] = tab.key;
    onTestFinished(() => tabElement.remove());

    button.focus();
    BandPageFixture.escape(button);
    TestBed.tick();

    expect(document.activeElement).toBe(tabElement);
  });

  it("leaves Escape pressed with a modifier to the band's control, and gives the focus to the page's first control once the field it came from is gone", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);

    page.second.focus();
    page.button.focus();
    const isShiftTaken = !BandPageFixture.escape(page.button, true);
    const afterShift = document.activeElement;
    page.second.remove();
    BandPageFixture.escape(page.button);

    expect([isShiftTaken, afterShift === page.button]).toEqual([false, true]);
    expect(document.activeElement).toBe(page.first);
  });

  it("gives the focus to the page's first control on Escape in the band when the field it came from was disabled while the focus was in the band", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);

    page.second.focus();
    page.button.focus();
    page.second.disabled = true;
    BandPageFixture.escape(page.button);

    expect(document.activeElement).toBe(page.first);
  });

  it("gives the focus to the page's first control on Escape in the band when the field it came from was hidden by visibility while the focus was in the band", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);

    page.second.focus();
    page.button.focus();
    page.second.style.visibility = "hidden";
    BandPageFixture.escape(page.button);

    expect(document.activeElement).toBe(page.first);
  });

  it("gives the focus to the page's first control on Escape in the band when the field it came from gives the focus away as it takes it", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);

    page.second.focus();
    page.button.focus();
    page.second.addEventListener("focus", () => page.second.blur());
    BandPageFixture.escape(page.button);

    expect(document.activeElement).toBe(page.first);
  });

  it("leaves Escape to a band control whose menu is open", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);
    page.button.setAttribute("aria-expanded", "true");

    page.second.focus();
    page.button.focus();
    const isTaken = !BandPageFixture.escape(page.button);

    expect([isTaken, document.activeElement === page.button]).toEqual([false, true]);
  });

  it("leaves Escape to a band control whose menu, one of those its aria-controls names, is in the document", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);
    const menu = document.createElement("div");
    menu.id = "band-menu";
    page.button.after(menu);
    page.button.setAttribute("aria-expanded", "true");
    page.button.setAttribute("aria-controls", " gone-menu  band-menu ");

    page.second.focus();
    page.button.focus();
    const isTaken = !BandPageFixture.escape(page.button);

    expect([isTaken, document.activeElement === page.button]).toEqual([false, true]);
  });

  it("gives the focus back on Escape from a band control still drawn as expanded whose menu has already left the document", async () => {
    const page = await BandPageFixture.renderFieldsAsync(host);
    page.button.setAttribute("aria-expanded", "true");
    page.button.setAttribute("aria-controls", "band-menu");

    page.second.focus();
    page.button.focus();
    const isTaken = !BandPageFixture.escape(page.button);

    expect([isTaken, document.activeElement === page.second]).toEqual([true, true]);
  });

  it("tells its page whether the page is shown", async () => {
    const tab = new ViewTab("notes.list");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    await fixture.whenStable();
    const shown = fixture.debugElement.query(By.directive(TestPageComponent)).injector.get(WindowPartTokens.shown);
    const states = [shown()];

    fixture.componentRef.setInput("isShown", false);
    states.push(shown());

    expect(states).toEqual([true, false]);
  });

  it("tells its page whether its tab is the window's active document, from a restored split on, as the active tab or the active document group changes", async () => {
    const { plan, todo, settings, files } = LayoutFixture;
    const registry = LayoutFixture.createRegistry();
    const saved = Layout.createDefault(registry).openDocument(plan).openDocument(todo).splitGroup(todo, 0, PanelEdge.Right);
    const layout = await LayoutServiceFixture.prepareAsync(registry, saved);
    host.contributions.set(plan.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    host.contributions.set(todo.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    host.contributions.set(files.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    const activeOf = async (tab: Tab): Promise<Signal<boolean>> => {
      const fixture = TestBed.createComponent(TabContentComponent);
      fixture.componentRef.setInput("tab", tab);
      await fixture.whenStable();
      return fixture.debugElement.query(By.directive(TestPageComponent)).injector.get(WindowPartTokens.activeDocument);
    };
    const active = await activeOf(plan);
    const besides = await activeOf(todo);
    const view = await activeOf(files);
    const groupOf = (tab: Tab): number => layout.layout().documentGroups.find(t => t.has(tab))?.id ?? -1;
    const restored = [active(), besides()];

    layout.focusGroup(groupOf(plan));
    const states = [active()];
    layout.focusGroup(groupOf(todo));
    states.push(active());
    layout.activate(plan);
    states.push(active());
    layout.openDocument(settings);
    states.push(active());

    expect([restored, states]).toEqual([[false, true], [true, false, true, false]]);
    expect(view()).toBe(false);
  });

  for (const theme of AppearanceFixture.themes)
    it(`asks to grow its dock with the size its page gets with the ${theme.id} theme, in rem inside its padding, once it shows loaded in a dock and a part asked for it`, async () => {
      AppearanceFixture.apply(theme);
      try {
        const tab = new ViewTab("notes.list");
        host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.Default));
        const fits: string[] = [];
        let minimum: number | null = null;
        TestBed.overrideProvider(DockGrowthService, { useValue: { minimumOf: () => minimum, fit: (fitted: Tab, content: Bounds) => fits.push(`${fitted.key} ${content.width} ${content.height}`) } });
        const fixture = TestBed.createComponent(TabContentComponent);
        const element = DomFixture.host(fixture);
        element.style.display = "block";
        element.style.inlineSize = "320px";
        element.style.blockSize = "160px";
        fixture.componentRef.setInput("tab", tab);
        await fixture.whenStable();
        minimum = 20;
        const steps: (readonly string[])[] = [];
        for (const [input, value] of [["isShown", false], ["isDocked", true], ["isShown", true]] as const) {
          fixture.componentRef.setInput(input, value);
          fixture.detectChanges();
          await fixture.whenStable();
          steps.push([...fits]);
        }

        const style = getComputedStyle(element);
        const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
        const width = (320 - (element.offsetWidth - element.clientWidth)) / rootSize;
        const height = 160 / rootSize;
        expect(steps).toEqual([[], [], [`${tab.key} ${width} ${height}`]]);
        expect([Number.parseFloat(style.paddingTop), Number.parseFloat(style.paddingLeft)].every(t => t > 0)).toBe(true);
      }
      finally {
        AppearanceFixture.reset();
      }
    });

  it("asks to grow no dock while its page has no size", async () => {
    const tab = new ViewTab("notes.list");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.None));
    const fits: string[] = [];
    TestBed.overrideProvider(DockGrowthService, { useValue: { minimumOf: () => 20, fit: (fitted: Tab) => fits.push(fitted.key) } });
    const fixture = TestBed.createComponent(TabContentComponent);
    DomFixture.host(fixture).style.display = "none";
    fixture.componentRef.setInput("tab", tab);
    fixture.componentRef.setInput("isDocked", true);
    await fixture.whenStable();

    expect(fits).toEqual([]);
  });

  it("shows why a failed module's view is empty", async () => {
    const tab = new ViewTab("clock.face");
    host.failures.set(tab.key, new ModuleFailure("clock", "Clock", ModuleState.Failed, "Its runtime part failed to activate.", ["clock.face"]));

    const element = await renderAsync(tab);

    expect(element.querySelector("nol-module-failure-card")?.textContent).toMatch(/Clock didn't start\s*Its runtime part failed to activate\./);
  });

  it("shows a card naming its module for a page that fails to load, by its id until the runtime reports the module's name and by that name from then on, and reports the failure once", async () => {
    const errors: unknown[] = [];
    TestBed.overrideProvider(ErrorHandler, { useValue: { handleError: (error: unknown) => errors.push(error) } });
    const tab = new ViewTab("notes.list");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.reject(new Error("No notes.list chunk.")), context, ContentPadding.Default));
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    await fixture.whenStable();
    const card = (): string | null | undefined => DomFixture.host(fixture).querySelector("nol-module-failure-card")?.textContent;

    const unnamed = card();
    ModuleStatusFixture.report(ModuleStatusFixture.create("notes", "Notes"));
    await fixture.whenStable();
    fixture.detectChanges();

    expect([unnamed, card()]).toEqual([expect.stringMatching(/notes didn't start\s*Its page could not be loaded\./), expect.stringMatching(/Notes didn't start\s*Its page could not be loaded\./)]);
    expect(DomFixture.host(fixture).classList.contains("nol-tab-content-padded")).toBe(true);
    expect(errors.map(t => t instanceof WindowPartFailureException ? [t.name, t.moduleId, t.message, t.cause instanceof Error ? t.cause.message : null] : t)).toEqual([
      ["PageNotLoadedException", "notes", "Its page could not be loaded.", "No notes.list chunk."]
    ]);
  });

  it("keeps the page a newer load shows when an older load it replaced fails later", async () => {
    TestBed.overrideProvider(ErrorHandler, { useValue: { handleError: () => undefined } });
    const tab = new ViewTab("notes.list");
    let fail: (error: Error) => void = () => undefined;
    const slow = new Promise<Type<unknown>>((_resolve, reject) => fail = reject);
    host.contributions.set(tab.key, new ContributionMatch(() => slow, context, ContentPadding.Default));
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    fixture.detectChanges();

    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.Default));
    host.revisions.set(new Map([[tab.key, 1]]));
    await fixture.whenStable();
    fail(new Error("No notes.list chunk."));
    await slow.catch(() => undefined);
    await fixture.whenStable();
    fixture.detectChanges();

    expect([DomFixture.host(fixture).querySelector(".view")?.textContent, DomFixture.host(fixture).querySelector("nol-module-failure-card")]).toEqual(["notes", null]);
  });

  it("shows a page that failed to load once its revision changes after another tab has loaded its component", async () => {
    vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
    const [failing, other] = [new DocumentTab("notes.note", "1"), new DocumentTab("notes.note", "2")];
    let isOffline = true;
    const match = new ContributionMatch(() => isOffline ? Promise.reject(new Error("offline")) : Promise.resolve(TestDocumentComponent), context, ContentPadding.Default);
    for (const tab of [failing, other]) {
      host.contributions.set(tab.key, match);
      TestBed.inject(TabLabelService).setTitle(tab, `Note ${tab.instance}`);
    }
    const element = await renderAsync(failing);
    const failed = Object.isNull(element.querySelector("nol-module-failure-card"));
    isOffline = false;
    await renderAsync(other);

    host.revisions.set(new Map([[failing.key, 1]]));
    TestBed.tick();

    expect([failed, element.querySelector(".document")?.textContent, element.querySelector("nol-module-failure-card")]).toEqual([false, "1: Note 1", null]);
  });

  it("shows nothing for a shell page that fails to load and reports its failure once", async () => {
    const errors: unknown[] = [];
    TestBed.overrideProvider(ErrorHandler, { useValue: { handleError: (error: unknown) => errors.push(error) } });
    const failure = new Error("No settings chunk.");
    const tab = new DocumentTab("desktop.settings");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.reject(failure), null, ContentPadding.Default));
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    await fixture.whenStable();

    fixture.detectChanges();

    expect([DomFixture.host(fixture).children.length, DomFixture.host(fixture).classList.contains("nol-tab-content-padded"), errors]).toEqual([0, false, [failure]]);
  });

  it("shows nothing for a tab no module contributes and loads again when its revision changes", async () => {
    const tab = new ViewTab("notes.list");
    const fixture = TestBed.createComponent(TabContentComponent);
    fixture.componentRef.setInput("tab", tab);
    await fixture.whenStable();
    const element: HTMLElement = DomFixture.host(fixture);
    const isEmpty = element.children.length === 0;

    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.Default));
    host.revisions.set(new Map([[tab.key, 1]]));
    await fixture.whenStable();

    expect(isEmpty).toBe(true);
    expect(element.querySelector(".view")?.textContent).toBe("notes");
  });

  it("scrolls with a stable gutter and a hover-revealed thumb", async () => {
    AppearanceFixture.apply();
    try {
      const tab = new ViewTab("notes.list");
      host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.Default));
      const fixture = TestBed.createComponent(TabContentComponent);
      fixture.componentRef.setInput("tab", tab);
      await fixture.whenStable();
      const element: HTMLElement = DomFixture.host(fixture);

      expect(getComputedStyle(element).scrollbarGutter).toBe("stable");
      await AppearanceFixture.expectThumbRevealsOnHoverAsync(element);
    }
    finally {
      AppearanceFixture.reset();
    }
  });

  it("reserves no scrollbar gutter around a page that opts out of the padding, so the page's own scroller reaches the panel's edge", async () => {
    const tab = new ViewTab("notes.outline");
    host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.None));
    const element = await renderAsync(tab);

    expect([element.classList.contains("nol-tab-content-padded"), getComputedStyle(element).scrollbarGutter]).toEqual([false, "auto"]);
  });

  for (const theme of AppearanceFixture.themes)
    it(`pads a page with the ${theme.id} theme's content padding at the sides, and at the top and bottom with its document padding in the middle and its view padding in a dock`, async () => {
      AppearanceFixture.apply(theme);
      try {
        const tab = new ViewTab("notes.list");
        host.contributions.set(tab.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.Default));
        const fixture = TestBed.createComponent(TabContentComponent);
        fixture.componentRef.setInput("tab", tab);
        await fixture.whenStable();
        const style = getComputedStyle(DomFixture.host(fixture));
        const middle = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
        fixture.componentRef.setInput("isDocked", true);
        fixture.detectChanges();
        const docked = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];

        AppearanceFixture.expectPixels(Number.parseFloat(style.paddingLeft), AppearanceFixture.measureLook("tab-inset") * 3 + (AppearanceFixture.measureLook("tab-pill") - AppearanceFixture.measureLook("icon")) / 2);
        for (const [values, block, inline] of [[middle, "document-padding-block", "content-padding-inline"], [docked, "view-padding-block", "content-padding-inline"]] as const)
          for (const [index, property] of ["padding-top", "padding-right", "padding-bottom", "padding-left"].entries())
            AppearanceFixture.expectLook(DomFixture.present(values[index]), theme, index % 2 === 0 ? block : inline, property);
      }
      finally {
        AppearanceFixture.reset();
      }
    });

  it("leaves a page edge to edge when its contribution opts out, and lets the page itself turn the padding off or on over its contribution's choice until it resets", async () => {
    const plain = new ViewTab("notes.outline");
    const list = new ViewTab("notes.list");
    const terminal = new ViewTab("notes.terminal");
    host.contributions.set(plain.key, new ContributionMatch(() => Promise.resolve(TestViewComponent), context, ContentPadding.None));
    host.contributions.set(list.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.Default));
    host.contributions.set(terminal.key, new ContributionMatch(() => Promise.resolve(TestPageComponent), null, ContentPadding.None));
    const renderPageAsync = async (tab: ViewTab): Promise<readonly [ComponentFixture<TabContentComponent>, ContentPaddingRef]> => {
      const fixture = TestBed.createComponent(TabContentComponent);
      fixture.componentRef.setInput("tab", tab);
      await fixture.whenStable();
      return [fixture, fixture.debugElement.query(By.directive(TestPageComponent)).injector.get(WindowPartTokens.contentPadding)];
    };
    const outline = await renderAsync(plain);
    const [listFixture, listPadding] = await renderPageAsync(list);
    const [terminalFixture, terminalPadding] = await renderPageAsync(terminal);
    const padded = (): readonly boolean[] => [listFixture, terminalFixture].map(t => {
      t.detectChanges();
      const element: HTMLElement = DomFixture.host(t);
      return element.classList.contains("nol-tab-content-padded");
    });
    const states = [padded()];

    listPadding.set(ContentPadding.None);
    terminalPadding.set(ContentPadding.Default);
    states.push(padded());
    listPadding.reset();
    terminalPadding.reset();
    states.push(padded());

    expect(outline.classList.contains("nol-tab-content-padded")).toBe(false);
    expect(states).toEqual([[true, false], [false, true], [true, false]]);
  });

  it("pads the card of a failed module's view and leaves an empty tab unpadded", async () => {
    const failed = new ViewTab("clock.face");
    host.failures.set(failed.key, new ModuleFailure("clock", "Clock", ModuleState.Failed, "Its runtime part failed to activate.", ["clock.face"]));

    const elements = [await renderAsync(failed), await renderAsync(new ViewTab("notes.list"))];

    expect(elements.map(t => t.classList.contains("nol-tab-content-padded"))).toEqual([true, false]);
  });
});
