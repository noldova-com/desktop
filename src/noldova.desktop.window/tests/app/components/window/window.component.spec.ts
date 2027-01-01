/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Dialog } from "@angular/cdk/dialog";
import { OverlayContainer } from "@angular/cdk/overlay";
import { Component, ErrorHandler } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { AppearanceService, DefaultTheme, DialogService, ModePreference, ThemeMode, Typography } from "@noldova/ui.components.angular";
import { SettingChange, SettingEntry, SettingKey, SettingsSnapshot } from "@noldova/desktop.protocol";

import { BottomDockSpan } from "../../../../src/app/enums/bottom-dock-span";
import { CloseRequestKind } from "../../../../src/app/enums/close-request-kind";
import { MenuCheck } from "../../../../src/app/enums/menu-check";
import { AppearancePreferences } from "../../../../src/app/models/appearance-preferences";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { CommandRow } from "../../../../src/app/models/command-row";
import { MenuSection } from "../../../../src/app/models/menu-section";
import { SaveFailure } from "../../../../src/app/models/save-failure";
import { Toolbar } from "../../../../src/app/models/toolbar";
import { CloseCheckService } from "../../../../src/app/services/close-check.service";
import { ClosingService } from "../../../../src/app/services/closing.service";
import { CommandService } from "../../../../src/app/services/command.service";
import { LayoutStoreService } from "../../../../src/app/services/layout-store.service";
import { LayoutService } from "../../../../src/app/services/layout.service";
import { LiveViewService } from "../../../../src/app/services/live-view.service";
import { ToolbarService } from "../../../../src/app/services/toolbar.service";
import { UnsavedTextsService } from "../../../../src/app/services/unsaved-texts.service";
import { WindowErrorHandler } from "../../../../src/app/services/window-error-handler";
import { SettingsService } from "../../../../src/app/services/settings.service";
import { WindowTranslucencyService } from "../../../../src/app/services/window-translucency.service";
import { WindowComponent } from "../../../../src/app/components/window/window.component";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { ColorScheme } from "../../../fixtures/color-scheme";
import { CoveringFixture } from "../../../fixtures/covering.fixture";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { MediaFeature } from "../../../fixtures/media-feature";
import { MediaFixture } from "../../../fixtures/media.fixture";
import { MemoryFixture } from "../../../fixtures/memory.fixture";
import { SettingsFixture } from "../../../fixtures/settings.fixture";

@Component({
  selector: "nol-test-dialog",
  template: "<input class=\"nol-test-name\" aria-label=\"Name\" />"
})
class TestDialogComponent {
}

@Component({
  selector: "nol-test-note-dialog",
  template: "<p>A note</p>"
})
class TestNoteDialogComponent {
}

describe("WindowComponent", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    AppearanceFixture.reset();
    PreloadBridgeFixture.remove();
  });

  it("stacks the window row, the workspace and the status bar over the whole window", async () => {
    PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);

    expect([...root.children].map(t => t.tagName.toLowerCase())).toEqual(["nol-window-row", "nol-toolbar-band", "nol-workspace", "nol-status-bar", "nol-toasts", "nol-page-full-screen-notice", "nol-field-menu", "nol-link-menu", "nol-selection-menu", "nol-page-menu", "div"]);
    expect(root.getBoundingClientRect().height).toBe(innerHeight);
    expect(root.querySelector("nol-empty-window")).not.toBeNull();
  });

  for (const statusBar of [true, false])
    it("announces a pending shortcut and how it ends with statusBar " + statusBar, async () => {
      PreloadBridgeFixture.install("win32");
      TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.statusBar, useValue: statusBar }] });
      const fixture = TestBed.createComponent(WindowComponent);
      await fixture.whenStable();
      const root = DomFixture.host(fixture);
      const live = DomFixture.one(root, ".nol-shortcut-announcement");
      expect(live.getAttribute("role")).toBe("status");
      expect(live.getAttribute("aria-atomic")).toBe("true");
      const commands = TestBed.inject(CommandService);
      commands.setCommands([new CommandContribution("notes.newNote", "New note", null, "Mod+E D", () => Promise.resolve(null))]);
      for (const [key, code, result] of [["Escape", "Escape", "Shortcut cancelled."], ["x", "KeyX", "No command on that key."], ["d", "KeyD", "Shortcut complete."]] as const) {
        commands.dispatch(new KeyboardEvent("keydown", { key: "e", code: "KeyE", ctrlKey: true }), true);
        await fixture.whenStable();
        const hint = DomFixture.one(root, ".nol-shortcut-hint");
        expect(hint.textContent).toBe("Ctrl+E, …");
        expect(hint.matches(":popover-open")).toBe(!statusBar);
        expect(live.textContent).toBe("Ctrl+E, … Waiting for the second key.");
        commands.dispatch(new KeyboardEvent("keydown", { key, code }), true);
        await fixture.whenStable();
        expect(hint.matches(":popover-open")).toBe(false);
        expect(live.textContent).toBe(result);
      }
    });

  for (const panelSize of [12, 18])
    it(`ends with the panels' margin in place of a status bar the app leaves out, faded as the status bar is, at panel size ${panelSize}`, async () => {
      const bridge = PreloadBridgeFixture.install();
      bridge.responses.set("desktop.settings", {
        payload: new SettingsSnapshot([SettingsFixture.windowOpacity], [new SettingEntry(SettingsFixture.windowOpacity.name, 60, true)]).toJson()
      });
      TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.statusBar, useValue: false }] });
      AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light, panelSize);
      TestBed.inject(AppearanceService).setTypography(new Typography(panelSize));
      const fixture = TestBed.createComponent(WindowComponent);
      await fixture.whenStable();
      const root: HTMLElement = DomFixture.host(fixture);
      const foot = DomFixture.one(root, ":scope > .nol-window-foot");
      const [solid, band] = [foot, DomFixture.one(root, "nol-toolbar-band")].map(t => getComputedStyle(t).backgroundColor);
      const box = foot.getBoundingClientRect();
      await TestBed.inject(SettingsService).loadAsync();
      await fixture.whenStable();

      expect([root.querySelector("nol-status-bar"), solid]).toEqual([null, band]);
      AppearanceFixture.expectLook(`${box.height}px`, DefaultTheme.theme, "panel-card-margin", "height");
      AppearanceFixture.expectPixels(box.bottom, innerHeight);
      AppearanceFixture.expectPixels(DomFixture.one(root, "nol-workspace").getBoundingClientRect().bottom, box.top);
      expect(DomFixture.alphaOf(getComputedStyle(foot).backgroundColor)).toBe(0.6);
      expect(getComputedStyle(DomFixture.one(root, "nol-toasts")).getPropertyValue("--nol-status-bar-height")).toBe(getComputedStyle(root).getPropertyValue("--nol-panel-card-margin"));
    });

  for (const hasWindowBlur of [true, false])
    it(`asks for ${hasWindowBlur ? "a blurred" : "a clear"} window in its first report, from the kept appearance, before the settings load`, async () => {
      const bridge = PreloadBridgeFixture.install();
      bridge.appearance = new AppearancePreferences("desktop.default", ModePreference.Light, new Typography(), 60, hasWindowBlur).toJson();
      const fixture = TestBed.createComponent(WindowComponent);
      await fixture.whenStable();

      expect(bridge.appearances.map(t => [t["translucent"], t["blurred"]])).toEqual([[true, hasWindowBlur]]);
      expect(bridge.changes).toEqual([]);
    });

  it("reports each change of Blur to the main process at once, the first too, in a window that starts faded", async () => {
    const bridge = PreloadBridgeFixture.install();
    const { windowOpacity, windowBlur } = SettingsFixture;
    bridge.responses.set("desktop.settings", {
      payload: new SettingsSnapshot([windowOpacity, windowBlur], [new SettingEntry(windowOpacity.name, 60, true), new SettingEntry(windowBlur.name, true, false)]).toJson()
    });
    await TestBed.inject(SettingsService).loadAsync();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();

    for (const value of [false, true]) {
      bridge.publishEvent("desktop.settingsChanged", new SettingChange(new SettingKey(windowBlur.name, null), value, true).toJson());
      await fixture.whenStable();
    }

    expect(bridge.changes.map(t => [t["translucent"], t["blurred"]])).toEqual([[true, false], [true, true]]);
  });

  it("ends with the workspace itself in an app with browser-style document tabs and no status bar", async () => {
    PreloadBridgeFixture.install();
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.statusBar, useValue: false },
      { provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true, tabStyle: "browser" } }] });
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);

    expect(root.querySelector(".nol-window-foot, nol-status-bar")).toBeNull();
    AppearanceFixture.expectPixels(DomFixture.one(root, "nol-workspace").getBoundingClientRect().bottom, innerHeight);
  });

  it("clears its own background while the window is translucent, keeping the window's color under the window row only, and keeps the toolbar band and the status bar on the window's color", async () => {
    PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);
    const painted = getComputedStyle(root).backgroundColor;

    const release = TestBed.inject(WindowTranslucencyService).request("notes");
    fixture.detectChanges();
    const style = getComputedStyle(root);
    const row = root.querySelector("nol-window-row")?.getBoundingClientRect().height ?? 0;
    const cleared = [style.backgroundColor, style.backgroundSize, style.backgroundRepeat];
    const bands = [...root.querySelectorAll("nol-toolbar-band, nol-status-bar")].map(t => getComputedStyle(t).backgroundColor);
    release();
    fixture.detectChanges();

    expect(cleared).toEqual(["rgba(0, 0, 0, 0)", `100% ${row}px`, "no-repeat"]);
    expect(row).toBeGreaterThan(0);
    expect(painted).not.toBe("rgba(0, 0, 0, 0)");
    expect(bands).toEqual([painted, painted]);
    expect(getComputedStyle(root).backgroundColor).toBe(painted);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes)
      it(`draws the window row, the toolbar band and the status bar at the window opacity once each, the row's tab actions and the page at none, and reports a clear title bar for the system's buttons over the row, in the ${theme.id} theme in ${mode} mode`, async () => {
        AppearanceFixture.apply(theme, mode);
        TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs: true } }] });
        const bridge = PreloadBridgeFixture.install();
        bridge.responses.set("desktop.settings", {
          payload: new SettingsSnapshot([SettingsFixture.windowOpacity], [new SettingEntry(SettingsFixture.windowOpacity.name, 60, true)]).toJson()
        });
        await TestBed.inject(SettingsService).loadAsync();
        const fixture = TestBed.createComponent(WindowComponent);
        await fixture.whenStable();
        const root: HTMLElement = DomFixture.host(fixture);
        const page = document.documentElement;
        const windowRow = DomFixture.one(root, "nol-window-row");
        const surfaces = [windowRow, ...DomFixture.all(root, ":scope > nol-toolbar-band, :scope > nol-status-bar")].map(t => DomFixture.alphaOf(getComputedStyle(t).backgroundColor));
        const actions = DomFixture.all(windowRow, ".nol-tab-group-actions").map(t => DomFixture.alphaOf(getComputedStyle(t).backgroundColor));
        const style = getComputedStyle(root);
        const reported = bridge.appearances.at(-1);

        expect(surfaces).toEqual([0.6, 0.6, 0.6]);
        expect([actions.length > 0, actions.every(t => t === 0)]).toEqual([true, true]);
        expect([style.backgroundColor, style.backgroundImage, getComputedStyle(document.body).backgroundColor]).toEqual(["rgba(0, 0, 0, 0)", "none", "rgba(0, 0, 0, 0)"]);
        expect([DomFixture.alphaOf(String(reported?.["titleBar"])), DomFixture.alphaOf(String(reported?.["titleBarText"])), reported?.["translucent"]]).toEqual([0, 1, true]);
        expect([page.classList.contains("nol-window-faded"), page.style.getPropertyValue("--nol-window-opacity"), page.style.getPropertyValue("--nol-window-faded") !== ""]).toEqual([true, "60%", true]);
        fixture.destroy();
        expect([page.classList.contains("nol-window-faded"), page.style.getPropertyValue("--nol-window-opacity"), page.style.getPropertyValue("--nol-window-faded")]).toEqual([false, "", ""]);
      });

  it("hears from its start which parts of it something covers, before any menu has opened", async () => {
    const bridge = PreloadBridgeFixture.install();
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();

    bridge.cover({ x: 300, y: 40, width: 200, height: 400 });

    expect(opened.mock.calls).toEqual([["about:blank", "desktop-menus"]]);
    opened.mockRestore();
  });

  it("draws its first frame faded, and reports a clear title bar over it, at the window opacity the device kept with its appearance, before the settings load", async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.appearance = {
      "desktop.theme": "desktop.default", "desktop.mode": "Dark", "desktop.interfaceFont": "System", "desktop.codeFont": "Noldova",
      "desktop.panelSize": 13, "desktop.messageSize": 14, "desktop.codeSize": 13, "desktop.windowOpacity": 60
    };
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const row = DomFixture.one(DomFixture.host(fixture), "nol-window-row");

    expect(TestBed.inject(SettingsService).definitions()).toEqual([]);
    expect(bridge.appearances.map(t => [t["translucent"], DomFixture.alphaOf(String(t["titleBar"]))])).toEqual([[true, 0]]);
    expect([document.documentElement.classList.contains("nol-window-faded"), DomFixture.alphaOf(getComputedStyle(row).backgroundColor)]).toEqual([true, 0.6]);
  });

  for (const scheme of ColorScheme.all)
    it(`applies the default theme and reports the painted appearance once after the first render, when the system prefers ${scheme.name}`, async () => {
      await MediaFixture.emulateAsync([new MediaFeature("prefers-color-scheme", scheme.name)]);
      try {
        const bridge = PreloadBridgeFixture.install();
        const fixture = TestBed.createComponent(WindowComponent);
        await fixture.whenStable();
        fixture.detectChanges();
        const theme = DefaultTheme.theme;

        expect(bridge.appearances).toEqual([{
          background: AppearanceFixture.readColor(theme, scheme.mode, "window"),
          titleBar: AppearanceFixture.readColor(theme, scheme.mode, "title-bar"),
          titleBarText: AppearanceFixture.readColor(theme, scheme.mode, "title-bar-text"),
          titleBarHeight: AppearanceFixture.toPixels(2),
          translucent: false,
          blurred: true
        }]);
      }
      finally {
        await MediaFixture.emulateAsync([]);
      }
    });

  for (const panelSize of [12, 13, 18])
    for (const platform of ["win32", "darwin"])
      for (const count of [0, 2])
        it(`stands the window row's controls, ${count} toolbar rows and the panels 0.25rem apart at panel size ${panelSize} on ${platform}`, async () => {
          const toolbar = new Toolbar("notes.main", "Main", [new MenuSection("notes.create", [new CommandRow("notes.newNote", {}, "New note", "sticky_note_2", null, true, MenuCheck.None, false)])]);
          const rows = Array.from({ length: count }, () => [toolbar]);
          PreloadBridgeFixture.install(platform);
          TestBed.configureTestingModule({ providers: [{ provide: ToolbarService, useValue: { rowsOf: () => rows } }] });
          AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light, panelSize);
          TestBed.inject(AppearanceService).setTypography(new Typography(panelSize));
          const fixture = TestBed.createComponent(WindowComponent);
          await fixture.whenStable();
          const root: HTMLElement = DomFixture.host(fixture);
          const row = DomFixture.one(root, "nol-window-row");
          const controls = [...row.querySelectorAll<HTMLElement>("button")].filter(t => t.checkVisibility({ visibilityProperty: true })).map(t => t.getBoundingClientRect().bottom);
          const bands = [...root.querySelectorAll<HTMLElement>(".nol-toolbar-row")].map(t => t.getBoundingClientRect());
          const panel = DomFixture.one(root, "nol-tab-group").getBoundingClientRect();
          const edges = [{ top: Number.NaN, bottom: Math.max(...controls) }, ...bands, { top: panel.top, bottom: Number.NaN }];
          const gaps = edges.slice(1).map((t, index) => t.top - (edges[index]?.bottom ?? Number.NaN));

          expect(gaps).toHaveLength(count + 1);
          for (const gap of gaps)
            AppearanceFixture.expectPixels(gap, AppearanceFixture.toPixels(0.25, panelSize));
        });

  it("shows the startup card instead of the workspace until the runtime is ready", async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.startup = { kind: "PreShellData", details: ["/data/old"] };
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);

    expect([...root.children].map(t => t.tagName.toLowerCase())).toEqual(["nol-window-row", "nol-toolbar-band", "nol-startup", "nol-status-bar", "nol-toasts", "nol-page-full-screen-notice", "nol-field-menu", "nol-link-menu", "nol-selection-menu", "nol-page-menu", "div"]);
    bridge.publishStartup({ kind: "Ready", details: [] });
    await fixture.whenStable();

    expect(root.querySelector("nol-workspace")).not.toBeNull();
    expect(root.querySelector("nol-startup")).toBeNull();
  });

  for (const mode of [ModePreference.Light, ModePreference.Dark])
    it(`paints the area around the startup card at the kept opacity, as the band above it, and not once it covers the workspace, in ${mode} mode`, async () => {
      const bridge = PreloadBridgeFixture.install();
      bridge.appearance = new AppearancePreferences("desktop.default", mode, new Typography(), 60, false).toJson();
      bridge.startup = { kind: "PreShellData", details: ["/data/old"] };
      const fixture = TestBed.createComponent(WindowComponent);
      await fixture.whenStable();
      const root: HTMLElement = DomFixture.host(fixture);
      const [band, startup] = [DomFixture.one(root, "nol-toolbar-band"), DomFixture.one(root, "nol-startup")];
      const [bandColor, startupColor] = [getComputedStyle(band).backgroundColor, getComputedStyle(startup).backgroundColor];
      const [above, around, below] = [band.getBoundingClientRect(), startup.getBoundingClientRect(), DomFixture.one(root, "nol-status-bar").getBoundingClientRect()];
      bridge.publishStartup({ kind: "Ready", details: [] });
      await fixture.whenStable();
      bridge.publishStartup({ kind: "Connecting", details: [] });
      await fixture.whenStable();
      const covering = getComputedStyle(DomFixture.one(root, "nol-startup.nol-window-reconnecting")).backgroundColor;

      expect(DomFixture.alphaOf(startupColor)).toBe(0.6);
      expect(startupColor).toBe(bandColor);
      AppearanceFixture.expectPixels(around.top, above.bottom);
      AppearanceFixture.expectPixels(around.bottom, below.top);
      AppearanceFixture.expectPixels(around.width, innerWidth);
      expect(covering).not.toBe(startupColor);
    });

  it("keeps the workspace under the startup card while the runtime starts again", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);
    const workspace = root.querySelector("nol-workspace");

    bridge.publishStartup({ kind: "Connecting", details: [] });
    await fixture.whenStable();
    const card = DomFixture.one(root, "nol-startup");
    const tags = [...root.children].map(t => t.tagName.toLowerCase());
    const [cardBox, workspaceBox] = [card, DomFixture.present(workspace)].map(t => t.getBoundingClientRect().toJSON());
    const announced = [card.querySelector("[role=status]")?.textContent?.trim(), card.classList.contains("nol-window-reconnecting")];
    bridge.publishStartup({ kind: "Ready", details: [] });
    await fixture.whenStable();

    expect(tags).toEqual(["nol-window-row", "nol-toolbar-band", "nol-workspace", "nol-startup", "nol-status-bar", "nol-toasts", "nol-page-full-screen-notice", "nol-field-menu", "nol-link-menu", "nol-selection-menu", "nol-page-menu", "div"]);
    expect(cardBox).toEqual(workspaceBox);
    expect(announced).toEqual(["Starting Noldova Desktop Sample…", true]);
    expect(root.querySelector("nol-workspace")).toBe(workspace);
    expect(root.querySelector("nol-startup")).toBeNull();
  });

  it("moves the startup card over a dialog open while the runtime starts again, keeps the dialog inert beneath it and gives it back with its focus and text once ready", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);
    TestBed.inject(DialogService).open(TestDialogComponent);
    await fixture.whenStable();
    const name = DomFixture.oneOf(document, ".nol-test-name", HTMLInputElement);
    name.value = "A name not saved yet";
    name.focus();

    bridge.publishStartup({ kind: "Connecting", details: [] });
    await fixture.whenStable();
    const workspace = DomFixture.one(root, "nol-workspace").getBoundingClientRect().toJSON();
    await vi.waitFor(() => expect(CoveringFixture.read(name).cover?.getBoundingClientRect().toJSON()).toEqual(workspace));
    const covered = CoveringFixture.read(name);
    const tags = [...root.children].map(t => t.tagName.toLowerCase());
    const announced = covered.cover?.querySelector("[role=status]")?.textContent?.trim();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
    await fixture.whenStable();
    const isKept = CoveringFixture.read(name).cover === covered.cover;
    Object.assign(root.style, { boxSizing: "border-box", paddingTop: "2rem" });
    const moved = DomFixture.one(root, "nol-workspace").getBoundingClientRect().toJSON();
    await vi.waitFor(() => expect(CoveringFixture.read(name).cover?.getBoundingClientRect().toJSON()).toEqual(moved));
    bridge.publishStartup({ kind: "Ready", details: [] });
    await fixture.whenStable();

    expect([covered.isLast, covered.isInert, covered.isHit, announced, isKept]).toEqual([true, true, true, "Starting Noldova Desktop Sample…", true]);
    expect(moved.top).toBeGreaterThan(workspace.top);
    expect(tags).toEqual(["nol-window-row", "nol-toolbar-band", "nol-workspace", "nol-status-bar", "nol-toasts", "nol-page-full-screen-notice", "nol-field-menu", "nol-link-menu", "nol-selection-menu", "nol-page-menu", "div"]);
    expect([CoveringFixture.read(name).cover, CoveringFixture.read(name).isInert]).toEqual([null, false]);
    expect(document.activeElement).toBe(name);
    expect(name.value).toBe("A name not saved yet");
    expect(root.querySelector("nol-startup")).toBeNull();
  });

  it("puts a dialog that opens while the runtime starts again inert under the startup card at once, and moves focus to its first field once ready", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    bridge.publishStartup({ kind: "Connecting", details: [] });
    await fixture.whenStable();

    TestBed.inject(DialogService).open(TestDialogComponent);
    await fixture.whenStable();
    const name = DomFixture.one(document, ".nol-test-name");
    const opened = CoveringFixture.read(name);
    const workspace = DomFixture.one(document, "nol-workspace").getBoundingClientRect().toJSON();
    await vi.waitFor(() => expect(CoveringFixture.read(name).cover?.getBoundingClientRect().toJSON()).toEqual(workspace));
    const isHit = CoveringFixture.read(name).isHit;
    bridge.publishStartup({ kind: "Ready", details: [] });
    await fixture.whenStable();

    expect([opened.isLast, opened.isInert, isHit]).toEqual([true, true, true]);
    expect([CoveringFixture.read(name).cover, CoveringFixture.read(name).isInert]).toEqual([null, false]);
    expect(document.activeElement).toBe(name);
  });

  it("moves focus to the topmost of the dialogs that opened while the runtime started again once ready, to the dialog itself when it has nothing to tab to", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    bridge.publishStartup({ kind: "Connecting", details: [] });
    await fixture.whenStable();
    const dialogs = TestBed.inject(DialogService);

    dialogs.open(TestDialogComponent);
    const note = dialogs.open(TestNoteDialogComponent);
    await fixture.whenStable();
    bridge.publishStartup({ kind: "Ready", details: [] });
    await fixture.whenStable();

    expect(document.activeElement).toBe(note.overlayRef.overlayElement.querySelector(".cdk-dialog-container"));
    expect(document.activeElement?.getAttribute("role")).toBe("dialog");
  });

  it("moves focus into a dialog without the kit's container once ready, and keeps a plain dialog open on Escape while covered", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    bridge.publishStartup({ kind: "Connecting", details: [] });
    await fixture.whenStable();

    const dialog = TestBed.inject(Dialog).open(TestDialogComponent);
    await fixture.whenStable();
    DomFixture.one(dialog.overlayRef.overlayElement, ".cdk-dialog-container").classList.remove("cdk-dialog-container");
    const name = DomFixture.one(document, ".nol-test-name");
    const covered = dialog.disableClose;
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
    await fixture.whenStable();
    const isOpen = TestBed.inject(Dialog).openDialogs.includes(dialog);
    bridge.publishStartup({ kind: "Ready", details: [] });
    await fixture.whenStable();

    expect([covered, isOpen]).toEqual([true, true]);
    expect(dialog.disableClose).toBe(false);
    expect(CoveringFixture.read(name).isInert).toBe(false);
    expect(document.activeElement).toBe(name);
  });

  it("keeps focus on the startup card's Try again when a dialog opening or closing while the runtime starts again moves the card", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);
    bridge.publishStartup({ kind: "Failed", details: ["The runtime ended."] });
    await fixture.whenStable();
    DomFixture.one(root, ".nol-startup-actions button").focus();

    const dialog = TestBed.inject(DialogService).open(TestDialogComponent);
    await fixture.whenStable();
    const covering = document.activeElement?.closest(".nol-window-covering") ?? null;
    const coveringText = document.activeElement?.textContent?.trim();
    dialog.close();
    await fixture.whenStable();

    expect([Object.isNull(covering), coveringText]).toEqual([false, "Try again"]);
    expect(document.activeElement).toBe(DomFixture.one(root, ".nol-startup-actions button"));
  });

  it("keeps focus on the startup card's Try again when focus leaves it, inert under an opening dialog, before the card moves", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);
    bridge.publishStartup({ kind: "Failed", details: ["The runtime ended."] });
    await fixture.whenStable();
    const tryAgain = DomFixture.one(root, ".nol-startup-actions button");
    tryAgain.focus();

    TestBed.inject(DialogService).open(TestDialogComponent);
    const isInert = !Object.isNull(tryAgain.closest("[inert]"));
    tryAgain.blur();
    const isLeft = document.activeElement === document.body;
    await fixture.whenStable();

    expect([isInert, isLeft]).toEqual([true, true]);
    expect(document.activeElement?.closest(".nol-window-covering")).not.toBeNull();
    expect(document.activeElement?.textContent?.trim()).toBe("Try again");
  });

  it("doesn't keep the element that had the focus as a dialog opened in memory, once that dialog closed and the element is gone", async () => {
    PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const view = document.body.appendChild(document.createElement("div"));
    view.innerHTML = "<button class=\"nol-test-opener\">Open</button><button class=\"nol-test-next\">Next</button>";
    const opener = new WeakRef(DomFixture.one(view, ".nol-test-opener"));
    DomFixture.one(view, ".nol-test-opener").focus();
    const hadFocus = document.activeElement?.className;

    TestBed.inject(DialogService).open(TestDialogComponent);
    await fixture.whenStable();
    TestBed.inject(Dialog).closeAll();
    await fixture.whenStable();
    await vi.waitFor(() => expect(DomFixture.maybe(document, ".nol-dialog-backdrop")).toBeNull());
    DomFixture.one(view, ".nol-test-next").focus();
    DomFixture.one(view, ".nol-test-opener").remove();
    await MemoryFixture.collectTwiceAsync();
    const kept = opener.deref();
    view.remove();

    expect(hadFocus).toBe("nol-test-opener");
    expect(kept).toBeUndefined();
  });

  it("covers a dialog open before the window, and puts the startup card back over the workspace when that dialog closes while the runtime starts again", async () => {
    const bridge = PreloadBridgeFixture.install();
    const dialog = TestBed.inject(DialogService).open(TestDialogComponent);
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const root: HTMLElement = DomFixture.host(fixture);
    bridge.publishStartup({ kind: "Connecting", details: [] });
    await fixture.whenStable();
    const name = DomFixture.one(document, ".nol-test-name");
    const wasCovering = !Object.isNull(CoveringFixture.read(name).cover);

    dialog.close();
    await fixture.whenStable();

    expect(wasCovering).toBe(true);
    expect(TestBed.inject(OverlayContainer).getContainerElement().querySelector(".nol-window-covering")).toBeNull();
    expect([...root.children].map(t => t.tagName.toLowerCase())).toEqual(["nol-window-row", "nol-toolbar-band", "nol-workspace", "nol-startup", "nol-status-bar", "nol-toasts", "nol-page-full-screen-notice", "nol-field-menu", "nol-link-menu", "nol-selection-menu", "nol-page-menu", "div"]);
  });

  it("answers an update's save request with what did not save and stops listening when destroyed", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();

    bridge.requestUpdateSave("request");
    await vi.waitFor(() => expect(bridge.updateSaveAnswers).toEqual(["request:"]));
    vi.spyOn(TestBed.inject(ClosingService), "saveHereToTurnOffAsync").mockImplementation(t => Promise.resolve([...t].map(u => new SaveFailure(u, "Why?", false))));
    bridge.requestUpdateSave("modules", ["notes", "tasks"]);
    await vi.waitFor(() => expect(bridge.updateSaveAnswers).toEqual(["request:", "modules:{\"title\":\"notes\",\"text\":\"Why?\",\"isKept\":false,\"isSaving\":false}|{\"title\":\"tasks\",\"text\":\"Why?\",\"isKept\":false,\"isSaving\":false}"]));
    fixture.destroy();

    expect(bridge.updateSaveListenerCount).toBe(0);
  });

  it("holds the modules another window saves before it turns one off, and stops listening when destroyed", async () => {
    const bridge = PreloadBridgeFixture.install();
    const held = vi.spyOn(TestBed.inject(LiveViewService), "holdModules");
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();

    bridge.holdModules(["notes"]);
    const during = [...held.mock.lastCall?.[0] ?? []];
    fixture.destroy();
    bridge.holdModules([]);

    expect([during, [...held.mock.lastCall?.[0] ?? []]]).toEqual([["notes"], ["notes"]]);
  });

  it("answers close requests as saved and stops listening when destroyed", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();

    bridge.requestClose("request");
    await vi.waitFor(() => expect(bridge.answers).toEqual(["request:true"]));
    fixture.destroy();

    expect(bridge.layout).toBeNull();
    expect(bridge.closeListenerCount).toBe(0);
  });

  it("answers a close request as not saved when a window part's save failed", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    vi.spyOn(TestBed.inject(ClosingService), "saveAsync").mockResolvedValue([new SaveFailure("Notes couldn't save", "The disk is full.", false)]);

    bridge.requestClose("request");

    await vi.waitFor(() => expect(bridge.answers).toEqual(["request:false"]));
    fixture.destroy();
  });

  it("keeps the window open without saving when an open document's close check answers false", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const confirm = vi.spyOn(TestBed.inject(CloseCheckService), "confirmWindowCloseAsync").mockResolvedValue(false);
    const save = vi.spyOn(TestBed.inject(ClosingService), "saveAsync");

    bridge.requestClose("request", CloseRequestKind.Close);

    await vi.waitFor(() => expect(bridge.answers).toEqual(["request:false"]));
    expect([confirm.mock.calls, save.mock.calls.length]).toEqual([[["request", false]], 0]);
    fixture.destroy();
  });

  it.each([true, false])("only asks the open documents' close checks, telling them it is a quit, and saves nothing for a quit's ask that they answer %s", async canClose => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const confirm = vi.spyOn(TestBed.inject(CloseCheckService), "confirmWindowCloseAsync").mockResolvedValue(canClose);
    const save = vi.spyOn(TestBed.inject(ClosingService), "saveAsync");

    bridge.requestClose("request", CloseRequestKind.Ask);

    await vi.waitFor(() => expect(bridge.answers).toEqual([`request:${String(canClose)}`]));
    expect([confirm.mock.calls, save.mock.calls.length]).toEqual([[["request", true]], 0]);
    fixture.destroy();
  });

  it("only saves, without asking the close checks again, for a quit's save", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const confirm = vi.spyOn(TestBed.inject(CloseCheckService), "confirmWindowCloseAsync");
    const save = vi.spyOn(TestBed.inject(ClosingService), "saveAsync").mockResolvedValue([new SaveFailure("Notes couldn't save", "The disk is full.", false)]);

    bridge.requestClose("request", CloseRequestKind.Save);

    await vi.waitFor(() => expect(bridge.answers).toEqual(["request:false"]));
    expect([confirm.mock.calls.length, save.mock.calls.length]).toEqual([0, 1]);
    fixture.destroy();
  });

  it.each([true, false])("keeps the unsaved texts and answers whether nothing is lost (%s), without asking or saving, when the app is about to end", async isKept => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const confirm = vi.spyOn(TestBed.inject(CloseCheckService), "confirmWindowCloseAsync");
    const save = vi.spyOn(TestBed.inject(ClosingService), "saveAsync");
    let keep: (isKept: boolean) => void = () => undefined;
    const settle = vi.spyOn(TestBed.inject(UnsavedTextsService), "keepLastAsync").mockReturnValue(new Promise(resolve => {
      keep = resolve;
    }));

    bridge.requestClose("request", CloseRequestKind.Keep);
    const early = [...bridge.answers];
    keep(isKept);

    await vi.waitFor(() => expect(bridge.answers).toEqual([`request:${isKept}`]));
    expect([early, settle.mock.calls.length, confirm.mock.calls.length, save.mock.calls.length]).toEqual([[], 1, 0, 0]);
    fixture.destroy();
  });

  it("saves a changed layout before it answers a close request", async () => {
    const bridge = PreloadBridgeFixture.install();
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const layout = TestBed.inject(LayoutService);
    await vi.waitFor(() => expect(bridge.layout).toBeNull());
    await layout.loadAsync();
    layout.setBottomSpan(BottomDockSpan.Between);

    bridge.requestClose("request");

    await vi.waitFor(() => expect(bridge.answers).toEqual(["request:true"]));
    expect(bridge.layout).toEqual(layout.layout().toJson());
    fixture.destroy();
  });

  it("writes a failed layout save to the main process's log and still lets Noldova Desktop Sample close", async () => {
    const bridge = PreloadBridgeFixture.install();
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useClass: WindowErrorHandler }] });
    const fixture = TestBed.createComponent(WindowComponent);
    await fixture.whenStable();
    const layout = TestBed.inject(LayoutService);
    await layout.loadAsync();
    layout.setBottomSpan(BottomDockSpan.Between);
    const failure = new Error("This device has no identity, so the window's layout is not kept.");
    vi.spyOn(TestBed.inject(LayoutStoreService), "writeAsync").mockRejectedValue(failure);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    bridge.requestClose("request");

    await vi.waitFor(() => expect(bridge.answers).toEqual(["request:true"]));
    expect(bridge.errorsLogged).toEqual([[null, failure.stack]]);
    fixture.destroy();
  });
});
