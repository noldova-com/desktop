/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import type { JsonValue } from "@noldova/context.json";

import { BottomDockSpan } from "../../../src/app/enums/bottom-dock-span";
import { ContentPadding } from "../../../src/app/enums/content-padding";
import { DockSide } from "../../../src/app/enums/dock-side";
import { LinkPlace } from "../../../src/app/enums/link-place";
import { ToolbarMove } from "../../../src/app/enums/toolbar-move";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import type { CommandContribution } from "../../../src/app/models/command-contribution";
import { ContributionMatch } from "../../../src/app/models/contribution-match";
import { ProductName } from "../../../src/app/models/product-name";
import { ShellViews } from "../../../src/app/models/shell-views";
import { ModuleState, ModuleStatus } from "@noldova/desktop.protocol";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../src/app/models/layout/view-type";
import type { LayoutService } from "../../../src/app/services/layout.service";
import { LinkService } from "../../../src/app/services/link.service";
import { NotificationListService } from "../../../src/app/services/notification-list.service";
import { RegionFocusService } from "../../../src/app/services/region-focus.service";
import { EditTargetService } from "../../../src/app/services/edit-target.service";
import { ModuleStatusService } from "../../../src/app/services/module-status.service";
import { SearchPaletteService } from "../../../src/app/services/search-palette.service";
import { SettingsPageService } from "../../../src/app/services/settings-page.service";
import { CloseCheckService } from "../../../src/app/services/close-check.service";
import { ClosingService } from "../../../src/app/services/closing.service";
import { CommandService } from "../../../src/app/services/command.service";
import { DatabaseRestoreService } from "../../../src/app/services/database-restore.service";
import { ShellCommandsService } from "../../../src/app/services/shell-commands.service";
import { TabRenameService } from "../../../src/app/services/tab-rename.service";
import { TabFocusService } from "../../../src/app/services/tab-focus.service";
import { TabStripService } from "../../../src/app/services/tab-strip.service";
import { ToolbarService } from "../../../src/app/services/toolbar.service";
import { UndoService } from "../../../src/app/services/undo.service";
import { WindowDocumentsService } from "../../../src/app/services/window-documents.service";
import { UpdateService } from "../../../src/app/services/update.service";
import { ViewDialogService } from "../../../src/app/services/view-dialog.service";
import { WindowPartHostService } from "../../../src/app/services/window-part-host.service";
import { CloseQuestionsFixture } from "../../fixtures/close-questions.fixture";
import { ClosingDocumentsFixture } from "../../fixtures/closing-documents.fixture";
import { DomFixture } from "../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { LayoutFixture } from "../../fixtures/layout.fixture";
import { LayoutServiceFixture } from "../../fixtures/layout-service.fixture";
import { PageFocusFixture } from "../../fixtures/page-focus.fixture";

class PendingCase {
  public readonly command: string;
  public readonly target: string;
  public readonly asked: string;

  public constructor(command: string, target: string, asked: string) {
    this.command = command;
    this.target = target;
    this.asked = asked;
  }
}

describe("ShellCommandsService", () => {
  const { files, search, changes, plan, todo, settings } = LayoutFixture;
  const registry = LayoutFixture.createRegistry();
  const prepared = Layout.createDefault(registry).openView(search, registry).openDocument(plan).openDocument(todo).openDocument(settings, true);
  let layout: LayoutService;
  let service: ShellCommandsService;
  let bridge: PreloadBridgeFixture;

  beforeEach(async () => {
    bridge = PreloadBridgeFixture.install();
    bridge.isManyWindows = true;
    layout = await LayoutServiceFixture.prepareAsync(registry, prepared);
    service = TestBed.inject(ShellCommandsService);
  });

  afterEach(() => PreloadBridgeFixture.remove());

  function command(name: string): CommandContribution {
    const found = service.commands.find(t => t.name === name);
    if (Object.isUndefined(found))
      throw new Error(`No ${name} command.`);
    return found;
  }

  async function runAsync(name: string, commandArguments: JsonValue = null): Promise<void> {
    expect(await command(name).runAsync(commandArguments)).toBeNull();
    TestBed.tick();
  }

  function enabled(name: string, commandArguments: JsonValue = null): boolean {
    return command(name).isEnabled(commandArguments);
  }

  function checked(name: string, commandArguments: JsonValue): boolean {
    return command(name).isChecked?.(commandArguments) ?? false;
  }

  const tab = (key: string): JsonValue => ({ tab: key });

  it("replaces the misspelled word in the field that had focus and adds a word to the dictionary, each enabled only with its word", async () => {
    const host = document.createElement("div");
    host.innerHTML = "<input type=\"text\" value=\"Meetng notes\"><div class=\"cdk-overlay-container\"><button type=\"button\">Meeting</button></div>";
    document.body.append(host);
    const field = DomFixture.oneOf(host, "input", HTMLInputElement);
    const row = DomFixture.oneOf(host, "button", HTMLButtonElement);
    field.focus();
    row.focus();

    const replaceEnabled = [null, {}, { text: String.empty }, { text: "Meeting" }].map(t => enabled("desktop.replaceMisspelling", t));
    const addEnabled = [null, {}, { word: String.empty }, { word: "Meetng" }].map(t => enabled("desktop.addToDictionary", t));
    await runAsync("desktop.replaceMisspelling", { text: "Meeting" });
    const focusAfterReplace = document.activeElement;
    await runAsync("desktop.replaceMisspelling", {});
    row.focus();
    await runAsync("desktop.addToDictionary", { word: "Meetng" });
    const focusAfterAdd = document.activeElement;
    await runAsync("desktop.addToDictionary", null);
    host.remove();
    await runAsync("desktop.replaceMisspelling", { text: "Meeting" });

    expect(replaceEnabled).toEqual([false, false, false, true]);
    expect(addEnabled).toEqual([false, false, false, true]);
    expect([focusAfterReplace, focusAfterAdd]).toEqual([field, field]);
    expect(bridge.replacements).toEqual(["Meeting"]);
    expect(bridge.addedWords).toEqual(["Meetng"]);
  });

  it("opens a web link from the link menu in the in-app browser or the system's browser, offering the in-app one only while a part is that browser", async () => {
    const links = TestBed.inject(LinkService);
    const docs = { url: "https://example.com/docs" };
    const mail = { url: "mailto:ada@example.com" };
    const applies = (name: string, commandArguments: JsonValue): boolean => command(name).isApplicable(commandArguments);
    const before = [applies("desktop.openLinkInApp", docs), applies("desktop.openLinkInBrowser", docs), applies("desktop.openLinkInBrowser", mail), enabled("desktop.openLinkInBrowser", null)];
    const opened: string[] = [];
    links.register({ placeFor: () => LinkPlace.System, openAsync: t => Promise.resolve(void opened.push(t)) }, () => undefined);
    const registered = [applies("desktop.openLinkInApp", docs), enabled("desktop.openLinkInApp", docs), applies("desktop.openLinkInApp", mail)];
    await runAsync("desktop.openLinkInApp", docs);
    await runAsync("desktop.openLinkInBrowser", docs);
    await command("desktop.openLinkInApp").runAsync(mail);

    expect([before, registered, opened, bridge.links]).toEqual([[false, true, false, false], [true, true, false], ["https://example.com/docs"], ["https://example.com/docs"]]);
    expect([command("desktop.openLinkInApp").title, command("desktop.openLinkInBrowser").title]).toEqual(["Open in Noldova Desktop Sample", "Open in your browser"]);
  });

  it("names the person's default browser in a link's menu when the app is a browser itself", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.isBrowserApp, useValue: true }] });
    service = TestBed.inject(ShellCommandsService);

    expect(command("desktop.openLinkInBrowser").title).toBe("Open in your default browser");
  });

  it("offers neither open command for a link the system would refuse, one with credentials or over 32768 characters, while a part is the in-app browser", () => {
    const links = TestBed.inject(LinkService);
    links.register({ placeFor: () => LinkPlace.System, openAsync: () => Promise.resolve() }, () => undefined);
    const refused = ["https://ada:secret@example.com/", "https://ada@example.com/", `https://example.com/${"a".repeat(32769 - "https://example.com/".length)}`];
    const offered = refused.map(t => ["desktop.openLinkInApp", "desktop.openLinkInBrowser"].flatMap(u => [command(u).isApplicable({ url: t }), enabled(u, { url: t })]));

    expect(offered).toEqual(refused.map(() => [false, false, false, false]));
    expect(enabled("desktop.openLinkInApp", { url: "https://example.com/" })).toBe(true);
  });

  it("says of each command that runs only with arguments that it needs them, so Keyboard shortcuts leaves it out", () => {
    expect(service.commands.filter(t => t.needsArguments).map(t => t.name)).toEqual([
      "desktop.moveTabToGroup", "desktop.addTabToGroup", "desktop.removeTabFromGroup", "desktop.moveTabToWindow", "desktop.replaceMisspelling", "desktop.addToDictionary", "desktop.openLinkInApp", "desktop.openLinkInBrowser",
      "desktop.cutInPage", "desktop.copyInPage", "desktop.pasteInPage", "desktop.pastePlainInPage", "desktop.selectAllInPage", "desktop.savePicture", "desktop.copyPicture", "desktop.playMedia", "desktop.pauseMedia", "desktop.muteMedia", "desktop.unmuteMedia",
      "desktop.loopMedia", "desktop.stopLoopingMedia", "desktop.showMediaControls", "desktop.hideMediaControls", "desktop.openPictureInPicture", "desktop.replacePageWord", "desktop.addPageWord", "desktop.inspectPage", "desktop.copyLinkAddress", "desktop.copyPictureAddress", "desktop.copyVideoAddress", "desktop.copySoundAddress", "desktop.copyPageAddress",
      "desktop.restoreDatabase", "desktop.showInDialog",
      "desktop.toggleToolbar", "desktop.moveToolbarLeft", "desktop.moveToolbarRight", "desktop.moveToolbarUp", "desktop.moveToolbarDown", "desktop.hideToolbar", "desktop.toggleView"
    ]);
    expect(service.commands.filter(t => t.needsArguments && t.isEnabled(null))).toEqual([]);
  });

  it("offers the shell's tab and layout commands, each with a title and an icon and none with a default key", () => {
    expect(service.commands.map(t => t.name)).toEqual([
      "desktop.closeTab", "desktop.keepTab", "desktop.renameTab", "desktop.closeOtherTabs", "desktop.closeTabsToTheRight", "desktop.closeAllTabs", "desktop.moveTabLeft", "desktop.moveTabRight",
      "desktop.nextTab", "desktop.previousTab", "desktop.splitTabLeft", "desktop.splitTabRight", "desktop.splitTabUp", "desktop.splitTabDown", "desktop.dockTabLeft", "desktop.dockTabRight",
      "desktop.dockTabBottom", "desktop.moveTabToGroup", "desktop.moveTabToNextGroup", "desktop.moveTabToPreviousGroup", "desktop.addTabToGroup", "desktop.removeTabFromGroup", "desktop.moveTabToWindow", "desktop.focusNextGroup", "desktop.focusPreviousGroup", "desktop.focusNextRegion", "desktop.focusPreviousRegion",
      "desktop.toggleLeftDock", "desktop.toggleRightDock", "desktop.toggleBottomDock", "desktop.maximizeDock", "desktop.autoHideDock", "desktop.undo", "desktop.redo", "desktop.cut",
      "desktop.copy", "desktop.paste", "desktop.selectAll", "desktop.copyAsMarkdown", "desktop.replaceMisspelling", "desktop.addToDictionary", "desktop.openLinkInApp", "desktop.openLinkInBrowser",
      "desktop.cutInPage", "desktop.copyInPage", "desktop.pasteInPage", "desktop.pastePlainInPage", "desktop.selectAllInPage", "desktop.savePicture", "desktop.copyPicture", "desktop.playMedia", "desktop.pauseMedia", "desktop.muteMedia", "desktop.unmuteMedia",
      "desktop.loopMedia", "desktop.stopLoopingMedia", "desktop.showMediaControls", "desktop.hideMediaControls", "desktop.openPictureInPicture", "desktop.replacePageWord", "desktop.addPageWord", "desktop.inspectPage", "desktop.copyLinkAddress", "desktop.copyPictureAddress", "desktop.copyVideoAddress", "desktop.copySoundAddress", "desktop.copyPageAddress",
      "desktop.newWindow", "desktop.search", "desktop.showCommands", "desktop.openSettings", "desktop.showShortcuts", "desktop.openAbout", "desktop.quit",
      "desktop.installCommand", "desktop.checkForUpdates",
      "desktop.restartToUpdate", "desktop.openLogFolder", "desktop.openBackupsFolder", "desktop.restoreDatabase", "desktop.copyDetails", "desktop.openModules", "desktop.showNotifications",
      "desktop.openNotificationSettings",
      "desktop.showInDialog",
      "desktop.toggleToolbar", "desktop.moveToolbarLeft",
      "desktop.moveToolbarRight", "desktop.moveToolbarUp", "desktop.moveToolbarDown", "desktop.hideToolbar",
      "desktop.focusToolbars", "desktop.goBack", "desktop.goForward", "desktop.toggleView", "desktop.resetLayout", "desktop.spanBottomDock", "desktop.fitBottomDockBetween", "desktop.showAllTabs"
    ]);
    expect(service.commands.every(t => t.title.length > 0)).toBe(true);
    expect(service.commands.filter(t => Object.isNull(t.icon)).map(t => t.name)).toEqual(["desktop.replaceMisspelling", "desktop.replacePageWord"]);
    expect(service.commands.filter(t => !Object.isNull(t.defaultKey)).map(t => [t.name, t.defaultKey?.text])).toEqual([["desktop.newWindow", "Mod+Shift+N"]]);
    expect(command("desktop.keepTab").title).toBe("Keep the tab open");
  });

  it("opens Settings as a kept document, or reveals the open one, and is enabled only while the document is registered", async () => {
    await runAsync("desktop.openSettings");
    const opened = layout.layout().documents;
    layout.setRegistry(new ViewRegistry([], ["notes.note"]));

    expect([opened.active?.key, opened.preview]).toEqual([settings.key, null]);
    expect(opened.tabs.filter(t => t.equals(settings)).length).toBe(1);
    expect(enabled("desktop.openSettings")).toBe(false);
  });

  it("opens Settings at the page its arguments name, and at its last page without one", async () => {
    const pages = TestBed.inject(SettingsPageService);

    await runAsync("desktop.openSettings", { page: "About" });
    const requested = pages.requested();
    pages.take();
    await runAsync("desktop.openSettings", {});

    expect([requested, pages.requested(), layout.layout().documents.active?.key]).toEqual(["About", null, settings.key]);
  });

  it("opens Settings at the setting its arguments name, and at the page's start without one", async () => {
    const pages = TestBed.inject(SettingsPageService);
    const readAsync = async (commandArguments: JsonValue): Promise<readonly (string | null)[]> => {
      await runAsync("desktop.openSettings", commandArguments);
      return [pages.requested(), pages.take()];
    };

    expect(await readAsync({ page: "About", setting: "desktop.updateChecks" })).toEqual(["About", "desktop.updateChecks"]);
    expect(await readAsync({ page: "About" })).toEqual(["About", null]);
  });

  it("shows the keyboard shortcuts on Settings' Keyboard shortcuts page, enabled only while Settings is registered", async () => {
    const pages = TestBed.inject(SettingsPageService);

    await runAsync("desktop.showShortcuts");
    const requested = pages.requested();
    layout.setRegistry(new ViewRegistry([], ["notes.note"]));

    expect([requested, command("desktop.showShortcuts").title, command("desktop.showShortcuts").icon]).toEqual(["Keyboard shortcuts", "Show keyboard shortcuts", "keyboard"]);
    expect(enabled("desktop.showShortcuts")).toBe(false);
  });

  it("checks for and restarts to install an update through the main process, each offered and enabled only in its state", async () => {
    const updates = TestBed.inject(UpdateService);
    const names = ["desktop.checkForUpdates", "desktop.restartToUpdate"];
    const offers = (): readonly string[] => names.map(t => `${command(t).isApplicable(null)}/${enabled(t)}`);
    const update = (kind: string, version: string | null = null, mustMove: boolean = false): object => ({ kind, version, progress: null, checkedAt: null, reason: null, mustMove });
    const seen: (readonly string[])[] = [offers()];
    for (const state of [update("UpToDate"), update("Checking"), update("Available", "1.3.0", true), update("Downloading", "1.3.0"),
      update("Ready", "1.3.0"), update("Failed", "1.3.0")]) {
      bridge.publishUpdate(state);
      seen.push(offers());
    }

    for (const name of names)
      await runAsync(name);
    await vi.waitFor(() => expect(bridge.updateActions.length).toBe(2));

    expect(updates.state().kind).toBe("Failed");
    expect(seen).toEqual([
      ["false/false", "false/false"],
      ["true/true", "false/false"],
      ["true/false", "false/false"],
      ["true/true", "false/false"],
      ["true/false", "false/false"],
      ["true/true", "true/true"],
      ["true/true", "false/false"]
    ]);
    expect(bridge.updateActions).toEqual(["Check", "Restart"]);
    expect(names.map(t => command(t).title)).toEqual(["Check for updates", "Restart to update"]);
  });

  it("asks before it restores the backup a notice names, and offers that only with a module and a time", async () => {
    const restores = TestBed.inject(DatabaseRestoreService);
    const backup = { module: "notes", backupMadeAt: "2026-12-22T09:05:00.000Z" };
    const restore = command("desktop.restoreDatabase");

    await restore.runAsync({ module: "notes" });
    const incomplete = restores.question();
    await restore.runAsync(backup);
    const asked = restores.question();
    restores.cancel();

    expect([null, { module: "notes" }, { backupMadeAt: backup.backupMadeAt }, backup].map(t => [restore.isEnabled(t), restore.isApplicable(t)]))
      .toEqual([[false, false], [false, false], [false, false], [true, true]]);
    expect([incomplete, asked?.moduleId, asked?.backupMadeAt]).toEqual([null, "notes", backup.backupMadeAt]);
  });

  it("opens the log folder and copies the details of every module through the main process, from Help, saying when the details are copied", async () => {
    bridge.responses.set("desktop.postNotification", { payload: { id: "n1" } });
    TestBed.inject(ModuleStatusService).set([
      new ModuleStatus("clock", "0.0.1", "Clock", "Tells the time.", [], new Map(), ModuleState.Failed, "Its runtime part failed to activate."),
      new ModuleStatus("notes", "1.0.0", "Notes", "Keeps notes.", [], new Map(), ModuleState.Active, null)
    ]);

    const opened = await command("desktop.openLogFolder").runAsync(null);
    const copied = await command("desktop.copyDetails").runAsync(null);

    expect([opened, copied, bridge.logFolderOpens]).toEqual([true, true, 1]);
    expect(bridge.requests.filter(t => t[0] === "desktop.postNotification").map(t => JSON.stringify(t[1]))).toEqual([expect.stringContaining("\"title\":\"Details copied\"")]);
    expect(bridge.copiedDetails).toEqual(["Platform: win32 x64\nclock 0.0.1: Failed: Its runtime part failed to activate.\nnotes 1.0.0: Active"]);
    expect([enabled("desktop.openLogFolder"), enabled("desktop.copyDetails")]).toEqual([true, true]);
    expect([command("desktop.openLogFolder").title, command("desktop.copyDetails").title]).toEqual(["Open log folder", "Copy details"]);
  });

  it("opens the backups folder through the main process", async () => {
    const opened = await command("desktop.openBackupsFolder").runAsync(null);

    expect([opened, bridge.backupsFolderOpens, command("desktop.openBackupsFolder").title]).toEqual([true, 1, "Open backups folder"]);
  });

  it("opens Modules as one kept document, revealing the open one, and is enabled only while the document is registered", async () => {
    const modules = new DocumentTab("desktop.modules");
    const unregistered = enabled("desktop.openModules");
    layout.setRegistry(new ViewRegistry(registry.views, ["notes.note", "desktop.settings", "desktop.modules"]));

    await runAsync("desktop.openModules");
    layout.activate(plan);
    await runAsync("desktop.openModules");
    const opened = layout.layout().documents;

    expect([unregistered, enabled("desktop.openModules")]).toEqual([false, true]);
    expect([opened.active?.key, opened.preview?.key]).toEqual([modules.key, settings.key]);
    expect(opened.tabs.filter(t => t.equals(modules)).length).toBe(1);
    expect(command("desktop.openModules").title).toBe("Modules…");
  });

  it("asks for the notifications list with and without a status bar, whose bell opens it, and gives the menus its row only without one", async () => {
    const offered = (name: string): readonly boolean[] => [enabled(name), command(name).isApplicable(null)];
    await runAsync("desktop.showNotifications");
    const withStatusBar = [offered("desktop.showNotifications"), TestBed.inject(NotificationListService).isAsked()];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.statusBar, useValue: false }] });
    layout = await LayoutServiceFixture.prepareAsync(registry, prepared);
    service = TestBed.inject(ShellCommandsService);
    const list = TestBed.inject(NotificationListService);

    await runAsync("desktop.showNotifications");

    expect(withStatusBar).toEqual([[true, false], true]);
    expect([offered("desktop.showNotifications"), list.isAsked()]).toEqual([[true, true], true]);
  });

  it("opens a new window through the main process and answers whether it opened", async () => {
    const opened = await command("desktop.newWindow").runAsync(null);
    bridge.windowAnswer = false;
    const refused = await command("desktop.newWindow").runAsync(null);

    expect([opened, refused, bridge.windowActions]).toEqual([true, false, ["NewWindow", "NewWindow"]]);
    expect([command("desktop.newWindow").title, command("desktop.newWindow").icon, enabled("desktop.newWindow")]).toEqual(["New window", "new_window", true]);
  });

  it("quits the app through the main process, as Exit on Windows and Quit on Linux, and isn't offered on macOS", async () => {
    const rows: unknown[][] = [];
    for (const platform of ["win32", "linux", "darwin"]) {
      bridge.platform = platform;
      const found = TestBed.runInInjectionContext(() => new ShellCommandsService()).commands.find(t => t.name === "desktop.quit");
      rows.push([found?.title, found?.isApplicable(null), found?.isEnabled(null)]);
    }
    const answer = await command("desktop.quit").runAsync(null);

    expect(rows).toEqual([["Exit", true, true], ["Quit", true, true], ["Quit", false, false]]);
    expect([answer, bridge.windowActions]).toEqual([true, ["Quit"]]);
  });

  it("offers no new window in an app that keeps one window", () => {
    bridge.isManyWindows = false;

    const oneWindow = TestBed.runInInjectionContext(() => new ShellCommandsService()).commands.find(t => t.name === "desktop.newWindow");

    expect([command("desktop.newWindow").isApplicable(null), enabled("desktop.newWindow")]).toEqual([false, false]);
    expect([oneWindow?.defaultKey, oneWindow?.isApplicable(null)]).toEqual([null, false]);
  });

  it("names About after the app", () => {
    const name = ProductName.current;
    ProductName.use("Notes");
    try {
      expect(TestBed.runInInjectionContext(() => new ShellCommandsService()).commands.find(t => t.name === "desktop.openAbout")?.title).toBe("About Notes");
    }
    finally {
      ProductName.use(name);
    }
  });

  it("opens Settings on About, offered and enabled on each system while Settings is registered", async () => {
    const pages = TestBed.inject(SettingsPageService);
    const offered: boolean[][] = [];
    for (const platform of ["win32", "linux", "darwin"]) {
      bridge.platform = platform;
      offered.push([command("desktop.openAbout").isApplicable(null), enabled("desktop.openAbout")]);
    }

    bridge.platform = "linux";
    await runAsync("desktop.openAbout");
    const requested = pages.requested();
    layout.setRegistry(new ViewRegistry([], ["notes.note"]));

    expect(offered).toEqual([[true, true], [true, true], [true, true]]);
    expect([requested, enabled("desktop.openAbout")]).toEqual(["About", false]);
  });

  it("installs the command in PATH through the main process, offered and enabled only on macOS", async () => {
    const offered = [command("desktop.installCommand").isApplicable(null), enabled("desktop.installCommand")];
    bridge.platform = "darwin";

    const isInstalled = await command("desktop.installCommand").runAsync(null);

    expect(offered).toEqual([false, false]);
    expect([command("desktop.installCommand").isApplicable(null), enabled("desktop.installCommand"), isInstalled, bridge.commandInstalls]).toEqual([true, true, true, 1]);
    expect(command("desktop.installCommand").title).toBe("Install command in PATH");
  });

  it("shows a registered view or document named by its tab key in a dialog, and is enabled only for one while no dialog is shown", async () => {
    const dialogs = TestBed.inject(ViewDialogService);
    const before = layout.layout().documents.tabs.map(t => t.key);
    const refused = [null, {}, tab("view"), tab("view/Files"), tab("view/files.missing"), tab("panel/files.search"), tab("document/notes.note/ "), tab("document/notes.page/1")]
      .map(t => enabled("desktop.showInDialog", t));
    const accepted = [tab("view/files.search"), tab("view/terminal.shell/3"), tab("document/notes.note/a/b"), tab("document/desktop.settings")].map(t => enabled("desktop.showInDialog", t));

    const running = command("desktop.showInDialog").runAsync(tab("document/notes.note/a/b"));
    const shown = dialogs.shown()?.key;
    const whileShown = enabled("desktop.showInDialog", tab("view/files.search"));
    const ignored = await command("desktop.showInDialog").runAsync(tab("view/files.search"));
    dialogs.close();

    expect(refused.some(t => t)).toBe(false);
    expect(accepted.every(t => t)).toBe(true);
    expect([shown, whileShown, ignored, await running]).toEqual(["document/notes.note/a/b", false, null, null]);
    expect(dialogs.shown()).toBeNull();
    expect(layout.layout().documents.tabs.map(t => t.key)).toEqual(before);
  });

  it("edits the field that had focus before a menu took it, restoring the field and its selection first, and only when the field allows the edit", async () => {
    const host = document.createElement("div");
    host.innerHTML = "<input type=\"text\" value=\"Meeting notes\"><div class=\"cdk-overlay-container\"><button type=\"button\">Copy</button></div>";
    document.body.append(host);
    const field = DomFixture.oneOf(host, "input", HTMLInputElement);
    const row = DomFixture.oneOf(host, "button", HTMLButtonElement);
    const disabledBefore = enabled("desktop.copy");
    field.focus();
    field.setSelectionRange(0, 7);
    row.focus();

    const enabledInMenu = ["desktop.copy", "desktop.cut", "desktop.paste", "desktop.selectAll", "desktop.undo", "desktop.redo"].map(t => enabled(t));
    await runAsync("desktop.copy");
    const restored = [document.activeElement === field, field.selectionStart, field.selectionEnd];
    field.setSelectionRange(2, 2);
    row.focus();
    await runAsync("desktop.cut");
    host.remove();

    expect(disabledBefore).toBe(false);
    expect(enabledInMenu).toEqual([true, true, true, true, true, true]);
    expect(restored).toEqual([true, 0, 7]);
    expect(bridge.edits).toEqual(["Copy"]);
  });

  it("runs the window's undo provider for Undo while nothing editable has the focus, greyed while it has nothing to undo, and the field's own Undo otherwise", async () => {
    const host = document.createElement("div");
    host.innerHTML = "<input type=\"text\" value=\"Meeting notes\"><button type=\"button\">Elsewhere</button>";
    document.body.append(host);
    const field = DomFixture.oneOf(host, "input", HTMLInputElement);
    const button = DomFixture.oneOf(host, "button", HTMLButtonElement);
    let undoable = true;
    let undone = 0;
    window.dispatchEvent(new FocusEvent("focus"));
    TestBed.inject(UndoService).provide({ canUndo: () => undoable, undoAsync: () => Promise.resolve(void undone++) });

    button.focus();
    const offField = [enabled("desktop.undo"), enabled("desktop.redo")];
    await runAsync("desktop.undo");
    undoable = false;
    const nothingToUndo = enabled("desktop.undo");
    field.focus();
    const onField = enabled("desktop.undo");
    await runAsync("desktop.undo");
    host.remove();

    expect(offField).toEqual([true, false]);
    expect([undone, nothingToUndo, onField]).toEqual([1, false, true]);
    expect(bridge.edits).toEqual(["Undo"]);
  });

  it("copies a part's own selection through the window's clipboard channel while focus is in its element, from the menus, and only while something is selected", async () => {
    const host = document.createElement("div");
    host.innerHTML = "<div class=\"terminal\"><textarea></textarea></div><div class=\"cdk-overlay-container\"><button type=\"button\">Copy</button></div>";
    document.body.append(host);
    const terminal = DomFixture.one(host, ".terminal");
    const helper = DomFixture.oneOf(host, "textarea", HTMLTextAreaElement);
    const row = DomFixture.oneOf(host, "button", HTMLButtonElement);
    let selected = false;
    const unregister = TestBed.inject(EditTargetService).registerSource(terminal, { hasSelection: () => selected, readSelection: () => "total 8" });
    helper.focus();
    row.focus();

    const unselected = enabled("desktop.copy");
    await runAsync("desktop.copy");
    selected = true;
    const selectedInMenu = [enabled("desktop.copy"), enabled("desktop.cut")];
    await runAsync("desktop.copy");
    const restored = document.activeElement === helper;
    unregister();
    row.focus();
    const afterRemoval = enabled("desktop.copy");
    host.remove();

    expect(unselected).toBe(false);
    expect(selectedInMenu).toEqual([true, false]);
    expect(restored).toBe(true);
    expect(afterRemoval).toBe(false);
    expect(bridge.copied).toEqual(["total 8"]);
    expect(bridge.edits).toEqual([]);
    expect(bridge.errorsLogged).toEqual([]);
  });

  it("copies text selected in the layer above the page there, and as Markdown through the window's clipboard channel", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const layer = frame.contentDocument;
    if (layer === null)
      throw new Error("The frame has no document.");
    layer.body.innerHTML = "<div class=\"nol-markdown-blocks\"><p>Weekly <strong>plan</strong></p></div>";
    const copy = vi.spyOn(layer, "execCommand").mockReturnValue(true);
    TestBed.inject(WindowDocumentsService).add(layer);
    layer.getSelection()?.selectAllChildren(layer.body);
    await vi.waitFor(() => expect(enabled("desktop.copy")).toBe(true));

    await runAsync("desktop.copy");
    await runAsync("desktop.copyAsMarkdown");
    layer.getSelection()?.removeAllRanges();
    await vi.waitFor(() => expect(enabled("desktop.copy")).toBe(false));
    frame.remove();

    expect([copy.mock.calls, bridge.edits, bridge.copied]).toEqual([[["copy"]], [], ["Weekly **plan**"]]);
  });

  it("copies text selected on the page as the system does, and as Markdown through the window's clipboard channel, and nothing without a selection", async () => {
    const host = document.createElement("div");
    host.innerHTML = "<div class=\"nol-markdown-blocks\"><p>Weekly <strong>notes</strong></p></div>";
    document.body.append(host);
    const without = [enabled("desktop.copy"), enabled("desktop.copyAsMarkdown")];
    await runAsync("desktop.copyAsMarkdown");
    getSelection()?.selectAllChildren(host);
    await vi.waitFor(() => expect(enabled("desktop.copyAsMarkdown")).toBe(true));
    await runAsync("desktop.copy");
    await runAsync("desktop.copyAsMarkdown");
    const selected = getSelection()?.toString().trim();
    host.remove();

    expect([without, bridge.edits, bridge.copied, selected]).toEqual([[false, false], ["Copy"], ["Weekly **notes**"], "Weekly notes"]);
  });

  it("logs a part's selection the main process refuses to copy, or whose copy fails, without its text", async () => {
    const host = document.createElement("div");
    host.innerHTML = "<div class=\"terminal\"><textarea></textarea></div>";
    document.body.append(host);
    const terminal = DomFixture.one(host, ".terminal");
    TestBed.inject(EditTargetService).registerSource(terminal, { hasSelection: () => true, readSelection: () => "total 8" });
    host.querySelector("textarea")?.focus();

    bridge.isCopyAccepted = false;
    await runAsync("desktop.copy");
    bridge.copyFailure = new Error("The main process is gone.");
    await runAsync("desktop.copy");
    bridge.copyFailure = "offline";
    await runAsync("desktop.copy");
    host.remove();

    expect(bridge.errorsLogged).toEqual([
      [null, "The selection was not copied: the main process refused it, and its log says why."],
      [null, "The selection was not copied: The main process is gone."],
      [null, "The selection was not copied: offline"]
    ]);
    expect(bridge.copied).toEqual([]);
  });

  it("acts on the current tab without arguments: the active tab of the group last focused or activated, else the documents' active tab", async () => {
    expect(enabled("desktop.keepTab")).toBe(true);
    layout.activate(files);
    await runAsync("desktop.closeTab");
    expect(layout.layout().isOpen(files)).toBe(false);

    layout.focusGroup(layout.layout().documents.id);
    await runAsync("desktop.moveTabLeft");
    expect(layout.layout().documents.tabs).toEqual([plan, settings, todo]);

    layout.focusGroup(999);
    expect(layout.currentGroup()).toBe(layout.layout().documents);
  });

  it("asks the documents' close checks before Close tab, Close other tabs, Close tabs to the right and Close all, keeping the tab a check refuses", async () => {
    const asked: string[] = [];
    const keys = (): readonly string[] => layout.layout().documents.tabs.map(t => t.key);
    TestBed.inject(CloseCheckService).register("notes.note", t => Promise.resolve(asked.push(t) > 0 && t !== "todo"));

    await runAsync("desktop.closeTab", tab(todo.key));
    await vi.waitFor(() => expect(asked).toEqual(["todo"]));
    const afterRefused = keys();
    await runAsync("desktop.closeOtherTabs", tab(settings.key));
    await vi.waitFor(() => expect(keys()).toEqual([todo.key, settings.key]));
    await runAsync("desktop.closeTabsToTheRight", tab(todo.key));
    const afterRight = keys();
    await runAsync("desktop.closeAllTabs", tab(todo.key));
    await vi.waitFor(() => expect(asked).toEqual(["todo", "plan", "todo", "todo"]));

    expect([afterRefused, afterRight, keys()]).toEqual([[plan.key, todo.key, settings.key], [todo.key], [todo.key]]);
  });

  it.each([
    new PendingCase("desktop.closeAllTabs", todo.key, plan.key),
    new PendingCase("desktop.closeOtherTabs", settings.key, plan.key),
    new PendingCase("desktop.closeTabsToTheRight", plan.key, todo.key)
  ])("closes nothing with $command when the first tab it closes is still asked and then refuses", async testCase => {
    const questions = new CloseQuestionsFixture();
    TestBed.inject(CloseCheckService).register("notes.note", t => questions.askAsync(t));

    const focusPage = vi.spyOn(TestBed.inject(TabFocusService), "focusPage");
    await runAsync("desktop.closeTab", tab(testCase.asked));
    await runAsync(testCase.command, tab(testCase.target));
    const asked = [...questions.asked];
    questions.answer(asked[0] ?? String.empty, false);
    await vi.waitFor(() => expect(focusPage).toHaveBeenCalledTimes(2));

    expect([layout.layout().documents.tabs.map(t => t.key), questions.asked]).toEqual([[plan.key, todo.key, settings.key], asked]);
    expect(asked).toHaveLength(1);
  });

  it("acts on the tab its arguments name, and is disabled for a tab that is not open", async () => {
    await runAsync("desktop.closeTab", tab(plan.key));

    expect(layout.layout().documents.tabs).toEqual([todo, settings]);
    expect(enabled("desktop.closeTab", tab("document/notes.note/gone"))).toBe(false);
    await runAsync("desktop.closeTab", tab("document/notes.note/gone"));
    expect(layout.layout().documents.tabs).toEqual([todo, settings]);
  });

  it("keeps a preview, and only a preview", async () => {
    expect([enabled("desktop.keepTab", tab(settings.key)), enabled("desktop.keepTab", tab(plan.key))]).toEqual([true, false]);

    await runAsync("desktop.keepTab", tab(settings.key));

    expect(layout.layout().documents.preview).toBeNull();
  });

  it("closes the other tabs, the tabs to the right and all tabs of a group, when there are any to close", async () => {
    expect([enabled("desktop.closeOtherTabs", tab(files.key)), enabled("desktop.closeTabsToTheRight", tab(settings.key))]).toEqual([true, false]);
    await runAsync("desktop.closeTabsToTheRight", tab(plan.key));
    expect(layout.layout().documents.tabs).toEqual([plan]);
    expect(enabled("desktop.closeOtherTabs", tab(plan.key))).toBe(false);

    await runAsync("desktop.closeOtherTabs", tab(files.key));
    expect(layout.layout().groupOf(files)?.tabs).toEqual([files]);
    await runAsync("desktop.closeAllTabs", tab(plan.key));
    expect(layout.layout().documents.tabs).toEqual([]);
  });

  it("goes by the tabs the window shows, and keeps the place of a document no module registers", async () => {
    TestBed.resetTestingModule();
    const absent = new DocumentTab("clock.page", "1");
    layout = await LayoutServiceFixture.prepareAsync(registry, Layout.createDefault(registry).openDocument(plan).openDocument(absent).openDocument(settings).openDocument(todo).activate(plan));
    service = TestBed.inject(ShellCommandsService);
    const tabs = (): readonly string[] => layout.layout().documents.tabs.map(t => t.key);
    const active = (): string | undefined => layout.layout().documents.active?.key;

    await runAsync("desktop.nextTab");
    const next = active();
    await runAsync("desktop.previousTab");
    const previous = active();
    await runAsync("desktop.moveTabLeft", tab(settings.key));
    const left = tabs();
    await runAsync("desktop.moveTabRight", tab(settings.key));
    const right = tabs();
    await runAsync("desktop.closeTabsToTheRight", tab(settings.key));
    const closed = tabs();
    await runAsync("desktop.closeOtherTabs", tab(settings.key));
    const alone = [tabs(), ["desktop.nextTab", "desktop.previousTab", "desktop.closeOtherTabs", "desktop.moveTabLeft", "desktop.splitTabRight"].map(t => enabled(t))];
    await runAsync("desktop.closeTab");

    expect([next, previous]).toEqual([settings.key, plan.key]);
    expect(left).toEqual([settings, plan, absent, todo].map(t => t.key));
    expect(right).toEqual([plan, absent, settings, todo].map(t => t.key));
    expect(closed).toEqual([plan, absent, settings].map(t => t.key));
    expect(alone).toEqual([[absent.key, settings.key], [false, false, false, false, false]]);
    expect([tabs(), enabled("desktop.closeTab")]).toEqual([[absent.key], false]);
  });

  it("moves a tab left and right within its group, and does nothing at either end", async () => {
    expect([enabled("desktop.moveTabLeft", tab(plan.key)), enabled("desktop.moveTabRight", tab(settings.key))]).toEqual([false, false]);
    await runAsync("desktop.moveTabLeft", tab(plan.key));
    await runAsync("desktop.moveTabRight", tab(plan.key));

    expect(layout.layout().documents.tabs).toEqual([todo, plan, settings]);
  });

  it("splits a tab off on any edge when its group keeps a tab, and docks a movable tab on any side", async () => {
    expect([enabled("desktop.splitTabRight", tab(changes.key)), enabled("desktop.splitTabRight", tab(search.key))]).toEqual([false, true]);
    expect(enabled("desktop.dockTabBottom", tab(plan.key))).toBe(false);

    await runAsync("desktop.splitTabDown", tab(search.key));
    expect(layout.layout().groupOf(search)?.tabs).toEqual([search]);
    await runAsync("desktop.dockTabBottom", tab(search.key));
    expect(layout.layout().sideOf(layout.layout().groupOf(search)?.id ?? -1)).toBe(DockSide.Bottom);
  });

  it("renames a tab only where its part declares it renamable, and leaves Rename out elsewhere", async () => {
    const applies = (commandArguments: JsonValue): boolean => command("desktop.renameTab").isApplicable(commandArguments);
    const before = [applies(tab(plan.key)), enabled("desktop.renameTab", tab(plan.key))];
    layout.setRegistry(new ViewRegistry(registry.views, ["notes.note", "desktop.settings"], new Map(), new Set(["notes.note"])));

    await runAsync("desktop.renameTab", tab(plan.key));

    expect([before, applies(tab(plan.key)), applies(tab(settings.key)), command("desktop.renameTab").title, command("desktop.renameTab").icon])
      .toEqual([[false, false], true, false, "Rename the tab", "edit"]);
    expect(TestBed.inject(TabRenameService).editing()).toEqual(plan);
  });

  it("leaves Rename out for a tab its collapsed dock hides, or a header on a side set to icons stands for", async () => {
    const terminal = LayoutFixture.terminal;
    const applies = (): boolean => command("desktop.renameTab").isApplicable(tab(terminal.key));
    layout.setRegistry(new ViewRegistry([
      new ViewType("files.tree", DockSide.Left, true),
      new ViewType("files.search", DockSide.Left, false),
      new ViewType("git.changes", DockSide.Right, true),
      new ViewType("terminal.shell", DockSide.Bottom, false, true, null, true)
    ], ["notes.note", "desktop.settings"]));
    layout.openView(terminal);
    const shown = applies();
    layout.toggleDock(DockSide.Bottom);
    const collapsed = applies();
    layout.toggleDock(DockSide.Bottom);
    await runAsync("desktop.dockTabLeft", tab(terminal.key));
    const inStrip = applies();
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.leftDockStyle", value: "Icons", isSet: true });

    expect([shown, collapsed, inStrip, applies()]).toEqual([true, false, true, false]);
  });

  it("leaves out what can never apply to a tab: Keep open on a kept tab, and docking a document", () => {
    const applies = (name: string, commandArguments: JsonValue): boolean => command(name).isApplicable(commandArguments);

    expect([applies("desktop.keepTab", tab(settings.key)), applies("desktop.keepTab", tab(plan.key))]).toEqual([true, false]);
    expect(["desktop.splitTabLeft", "desktop.dockTabLeft", "desktop.moveTabToGroup"].map(t => [applies(t, tab(plan.key)), applies(t, tab(search.key))]))
      .toEqual([[true, true], [false, true], [true, true]]);
    expect([applies("desktop.closeTab", tab(plan.key)), applies("desktop.closeTab", tab("missing")), applies("desktop.moveTabToGroup", tab("missing"))])
      .toEqual([true, false, false]);
  });

  it("gives the kept tab's page the element it last focused when Close tabs to the right or Close others closes the tabs around it", async () => {
    const notedPlan = PageFocusFixture.note(plan);
    const notedTodo = PageFocusFixture.note(todo);
    try {
      await runAsync("desktop.closeTabsToTheRight", tab(todo.key));
      const afterRight = document.activeElement;
      await runAsync("desktop.closeOtherTabs", tab(plan.key));

      expect([layout.layout().documents.tabs, afterRight, document.activeElement]).toEqual([[plan], notedTodo.field, notedPlan.field]);
    }
    finally {
      notedPlan.remove();
      notedTodo.remove();
    }
  });

  it("gives the focus back to the page of the active tab of the group that takes over when Close all closes a group", async () => {
    const focus = vi.spyOn(TestBed.inject(TabFocusService), "focusPage");
    await runAsync("desktop.splitTabRight", tab(todo.key));
    const remaining = layout.layout().documentGroups[0];
    focus.mockClear();

    await runAsync("desktop.closeAllTabs", tab(todo.key));

    expect([layout.layout().documentGroups.map(t => t.id), layout.layout().isOpen(todo), focus.mock.calls]).toEqual([[remaining?.id], false, [[remaining?.active]]]);
  });

  it("gives the focus to the page of the tab that becomes active after Close from a page, where it last had it or else on its first control, and to its tab or remembered element from a tab", async () => {
    const tabFocus = TestBed.inject(TabFocusService);
    const page = vi.spyOn(tabFocus, "focusPage");
    const content = vi.spyOn(tabFocus, "focusContent");
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = "<div data-tab-content='document/notes.note/todo'><input type='text'></div><button type='button'>Tab</button>";
    try {
      host.querySelector("input")?.focus();
      await runAsync("desktop.closeTab", tab(todo.key));
      const fromPage = layout.currentGroup().active;
      host.querySelector("button")?.focus();
      await runAsync("desktop.closeTab", tab(fromPage?.key ?? String.empty));
      const fromTab = layout.currentGroup().active;

      expect([fromPage?.equals(todo), page.mock.calls, content.mock.calls]).toEqual([false, [[fromPage], [fromTab]], [[fromPage]]]);
    }
    finally {
      host.remove();
    }
  });

  it("gives the focus to the region that takes the place of the closed tab's region once the last document closes and the focus is lost", async () => {
    const regions = TestBed.inject(RegionFocusService);
    const indexOf = vi.spyOn(regions, "indexOf").mockReturnValue(3);
    const focusAt = vi.spyOn(regions, "focusAt").mockImplementation(() => undefined);

    const left = await ClosingDocumentsFixture.closeAsync(layout, [todo, settings, plan]);
    TestBed.tick();

    expect([left, layout.currentGroup().active, indexOf.mock.calls.at(-1), focusAt.mock.calls]).toEqual([0, null, [document.activeElement], [[3]]]);
  });

  it("gives the focus to the closed group's own region, not to the region after its web view, once the last document closes from a module's web view", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = "<nol-window-row><button type='button' id='row'>Row</button></nol-window-row><nol-tab-group><button type='button' id='group'>Tab</button>"
      + "<div class='nol-web-view'><button type='button' id='inside'>Inside</button><webview class='nol-web-view-guest' tabindex='-1'></webview></div></nol-tab-group>"
      + "<nol-status-bar><button type='button' id='status'>Status</button></nol-status-bar>";
    const stop = layout.onChange((_from, to) => {
      if (to.documents.tabs.length === 0)
        host.querySelector(".nol-web-view")?.remove();
    });
    try {
      host.querySelector<HTMLElement>("#inside")?.focus();
      const left = await ClosingDocumentsFixture.closeAsync(layout, [todo, settings, plan]);

      expect([left, document.activeElement?.id]).toEqual([0, "group"]);
    }
    finally {
      stop();
      host.remove();
    }
  });

  it("leaves the focus to the placeholder when one is registered once the last document closes", async () => {
    vi.spyOn(TestBed.inject(WindowPartHostService), "placeholder").mockReturnValue(new ContributionMatch(() => new Promise(() => undefined), null, ContentPadding.Default));
    const focusAt = vi.spyOn(TestBed.inject(RegionFocusService), "focusAt");

    await ClosingDocumentsFixture.closeAsync(layout, [todo, settings, plan]);
    TestBed.tick();

    expect([layout.currentGroup().active, focusAt.mock.calls]).toEqual([null, []]);
  });

  it("leaves the focus where something else put it once the last document closes", async () => {
    const focusAt = vi.spyOn(TestBed.inject(RegionFocusService), "focusAt");
    const other = document.body.appendChild(document.createElement("button"));
    try {
      other.focus();
      await ClosingDocumentsFixture.closeAsync(layout, [todo, settings, plan]);
      TestBed.tick();

      expect([document.activeElement, focusAt.mock.calls]).toEqual([other, []]);
    }
    finally {
      other.remove();
    }
  });

  it("closes a group's only tab, which closes the group and leaves no tab of it to focus", async () => {
    const group = layout.layout().groupOf(changes)?.id ?? -1;

    await runAsync("desktop.closeTab", tab(changes.key));

    expect([layout.layout().isOpen(changes), layout.layout().group(group)]).toEqual([false, null]);
  });

  it("passes the focus to the group that remains when a closed tab was the last of its group, and has none to focus when no tab remains", async () => {
    await runAsync("desktop.splitTabRight", tab(todo.key));
    const remaining = layout.layout().documentGroups[0];

    await runAsync("desktop.closeTab", tab(todo.key));

    expect([layout.layout().documentGroups.map(t => t.id), layout.currentGroup().id, layout.currentGroup().active]).toEqual([[remaining?.id], remaining?.id, remaining?.active]);
    await runAsync("desktop.closeTab", tab(plan.key));
    await runAsync("desktop.closeTab", tab(settings.key));
    expect([layout.layout().documents.tabs, layout.currentGroup().active]).toEqual([[], null]);
  });

  it("moves a tab to another group that accepts it, and to no other", async () => {
    const other = layout.layout().groupOf(changes)?.id ?? -1;
    const own = layout.layout().groupOf(search)?.id ?? -1;
    const documents = layout.layout().documents.id;
    const move = (key: string, group?: number): JsonValue => Object.isUndefined(group) ? { tab: key } : { tab: key, group };

    expect([move(search.key, other), move(search.key, own), move(search.key, documents), move(plan.key, other), move(search.key), move(search.key, 999), null]
      .map(t => enabled("desktop.moveTabToGroup", t))).toEqual([true, false, true, false, false, false, false]);
    await runAsync("desktop.moveTabToGroup", move(search.key, other));
    await runAsync("desktop.moveTabToGroup", move(search.key, other));

    expect(layout.layout().groupOf(search)?.id).toBe(other);
    expect(layout.layout().groupOf(search)?.tabs.at(-1)).toEqual(search);
  });

  it("splits a document into a documents group, moves a tab between the groups it can join and focuses the next or previous group, wrapping at either end", async () => {
    const names = ["desktop.moveTabToNextGroup", "desktop.moveTabToPreviousGroup", "desktop.focusNextGroup", "desktop.focusPreviousGroup"];
    const before = names.map(t => enabled(t, t.includes("focus") ? null : tab(plan.key)));

    await runAsync("desktop.splitTabRight", tab(todo.key));
    const [first, second] = layout.layout().documentGroups;
    const contents = (): number[] => layout.layout().documentGroups.map(t => t.tabs.length);

    expect(before).toEqual([false, false, true, true]);
    expect([first?.tabs, second?.tabs, layout.layout().documents.id]).toEqual([[plan, settings], [todo], second?.id]);
    expect([enabled("desktop.splitTabRight", tab(todo.key)), enabled("desktop.splitTabRight", tab(plan.key))]).toEqual([false, true]);
    const frames = layout.geometry().frames.filter(t => !Object.isNull(t.group.active)).length;
    const visited = new Set<number>();
    for (let step = 0; step < frames; step++) {
      await runAsync("desktop.focusNextGroup");
      visited.add(layout.currentGroup().id);
    }
    expect([visited.size, visited.has(first?.id ?? -1), visited.has(second?.id ?? -1), layout.currentGroup().id]).toEqual([frames, true, true, second?.id]);
    await runAsync("desktop.focusPreviousGroup");
    await runAsync("desktop.focusNextGroup");
    expect(layout.currentGroup().id).toBe(second?.id);
    layout.focusGroup(first?.id ?? -1);
    await runAsync("desktop.moveTabToNextGroup", tab(plan.key));
    expect([contents(), layout.layout().documents.id]).toEqual([[1, 2], second?.id]);
    await runAsync("desktop.moveTabToPreviousGroup", tab(plan.key));
    await runAsync("desktop.moveTabToPreviousGroup", tab(todo.key));
    expect(contents()).toEqual([3]);
    expect(names.map(t => enabled(t, t.includes("focus") ? null : tab(plan.key)))).toEqual([false, false, true, true]);
  });

  it("moves the Tabs view between the docks alone, and splits no page with it", async () => {
    const { tabsTab } = ShellViews;
    const views = new ViewRegistry([...registry.views, new ViewType(tabsTab.name, DockSide.Left, false)], ["notes.note", "desktop.settings"]);
    layout = await LayoutServiceFixture.prepareAsync(views, prepared.openView(tabsTab, views));
    const sides: (DockSide | null)[] = [];
    for (let step = 0; step < 3; step++) {
      await runAsync("desktop.moveTabToNextGroup", tab(tabsTab.key));
      sides.push(layout.layout().sideOf(layout.layout().groupOf(tabsTab)?.id ?? -1));
    }

    expect(sides).toEqual([DockSide.Right, DockSide.Left, DockSide.Right]);
    expect(enabled("desktop.moveTabToGroup", { tab: tabsTab.key, group: layout.layout().documents.id })).toBe(false);
    expect(enabled("desktop.moveTabToGroup", { tab: tabsTab.key, group: layout.layout().groupOf(search)?.id ?? -1 })).toBe(true);
  });

  it("moves the focus to the next and previous region with F6 and Shift+F6, which a module's part may take, and Mod+F6 and Mod+Shift+F6, enabled only while a region has an element in the tab order", async () => {
    const region = document.body.appendChild(document.createElement("nol-status-bar"));
    const names = ["desktop.focusNextRegion", "desktop.focusPreviousRegion"];
    const keys = service.keys("linux").filter(t => names.includes(t[1])).map(([key, name]) => `${key.text} ${name}`);
    const before = names.map(t => enabled(t));
    const button = region.appendChild(document.createElement("button"));
    button.textContent = "Status";
    const after = names.map(t => enabled(t));
    await runAsync("desktop.focusNextRegion");
    const next = document.activeElement;
    button.blur();
    await runAsync("desktop.focusPreviousRegion");
    const previous = document.activeElement;
    region.remove();

    expect(keys).toEqual(["F6 desktop.focusNextRegion", "Shift+F6 desktop.focusPreviousRegion", "Mod+F6 desktop.focusNextRegion", "Mod+Shift+F6 desktop.focusPreviousRegion"]);
    expect(service.partFirstKeys("linux").map(t => t.text)).toEqual(["F6", "Shift+F6"]);
    expect([before, after, next, previous]).toEqual([[false, false], [true, true], button, button]);
  });

  it("moves a view to the next or previous group, which may be a documents group, wrapping around every group", async () => {
    const groups = layout.layout().groups;
    const own = layout.layout().groupOf(search);
    const next = groups[(groups.findIndex(t => t.id === own?.id) + 1) % groups.length];

    await runAsync("desktop.moveTabToNextGroup", tab(search.key));

    expect(layout.layout().groupOf(search)?.id).toBe(next?.id);
    await runAsync("desktop.moveTabToPreviousGroup", tab(search.key));
    expect(layout.layout().groupOf(search)?.id).toBe(own?.id);
  });

  it("keys the most-used commands by the platform's conventions, each key once and each command one of its own", () => {
    const labels = (platform: string): string[][] => service.keys(platform).map(([key, name]) => [name, key.label(platform)]);
    const names = new Set(service.commands.map(t => t.name));

    expect(labels("win32")).toEqual([
      ["desktop.focusNextRegion", "F6"], ["desktop.focusPreviousRegion", "Shift+F6"], ["desktop.search", "Ctrl+K"], ["desktop.showCommands", "Ctrl+Shift+P"], ["desktop.goBack", "Alt+Left"], ["desktop.goForward", "Alt+Right"], ["desktop.openSettings", "Ctrl+,"], ["desktop.closeTab", "Ctrl+W"], ["desktop.nextTab", "Ctrl+Tab"], ["desktop.nextTab", "Ctrl+PageDown"],
      ["desktop.previousTab", "Ctrl+Shift+Tab"], ["desktop.previousTab", "Ctrl+PageUp"], ["desktop.toggleLeftDock", "Ctrl+B"], ["desktop.toggleBottomDock", "Ctrl+J"],
      ["desktop.toggleRightDock", "Ctrl+Alt+B"], ["desktop.maximizeDock", "Ctrl+Shift+'"], ["desktop.focusNextRegion", "Ctrl+F6"], ["desktop.focusPreviousRegion", "Ctrl+Shift+F6"], ["desktop.showShortcuts", "Ctrl+/"]
    ]);
    expect(labels("darwin")).toEqual([
      ["desktop.focusNextRegion", "F6"], ["desktop.focusPreviousRegion", "⇧F6"], ["desktop.search", "⌘K"], ["desktop.showCommands", "⇧⌘P"], ["desktop.goBack", "⌘["], ["desktop.goForward", "⌘]"], ["desktop.openSettings", "⌘,"], ["desktop.closeTab", "⌘W"], ["desktop.nextTab", "⌃⇥"], ["desktop.nextTab", "⌥⌘→"],
      ["desktop.previousTab", "⌃⇧⇥"], ["desktop.previousTab", "⌥⌘←"], ["desktop.toggleLeftDock", "⌘B"], ["desktop.toggleBottomDock", "⌘J"],
      ["desktop.toggleRightDock", "⌥⌘B"], ["desktop.maximizeDock", "⇧⌘'"], ["desktop.focusNextRegion", "⌘F6"], ["desktop.focusPreviousRegion", "⇧⌘F6"], ["desktop.showShortcuts", "⌘/"]
    ]);
    expect(labels("linux")).toEqual([...labels("win32").slice(0, -1), ["desktop.quit", "Ctrl+Q"], ["desktop.showShortcuts", "Ctrl+/"]]);
    for (const platform of ["linux", "darwin"]) {
      const keys = service.keys(platform);
      expect(keys.every(([key], index) => keys.findIndex(([other]) => other.isSameOn(key, platform)) === index)).toBe(true);
      expect(keys.every(([, name]) => names.has(name))).toBe(true);
    }
  });

  it("shows the next or previous tab of the current group, wrapping at either end, when the group has another", async () => {
    layout.activate(settings);
    await runAsync("desktop.nextTab");
    expect(layout.layout().documents.active).toEqual(plan);
    await runAsync("desktop.previousTab");
    expect(layout.layout().documents.active).toEqual(settings);
    await runAsync("desktop.previousTab", tab(plan.key));
    expect(layout.layout().documents.active).toEqual(settings);

    expect([enabled("desktop.nextTab", tab(changes.key)), enabled("desktop.previousTab", tab(files.key))]).toEqual([false, true]);
  });

  it("opens search with no filter, at the source it names, or at the commands alone with >, and refuses a source that isn't text", async () => {
    const open = vi.spyOn(TestBed.inject(SearchPaletteService), "open").mockImplementation(() => undefined);

    await runAsync("desktop.search");
    await runAsync("desktop.search", { source: "chat.chats" });
    expect(() => command("desktop.search").runAsync({ source: 3 })).toThrow("$.source: Expected a string.");
    await runAsync("desktop.showCommands");

    expect(open.mock.calls.map(([request]) => [request?.query, request?.source])).toEqual([[String.empty, null], [String.empty, "chat.chats"], [">", null]]);
  });

  it("shows or hides the toolbar it names, checked while shown, and is enabled only for a toolbar that exists", async () => {
    const toolbars = TestBed.inject(ToolbarService);
    const known = vi.spyOn(toolbars, "isKnown").mockImplementation(name => name === "notes.main");
    const shown = vi.spyOn(toolbars, "isShown").mockReturnValue(true);
    const setShown = vi.spyOn(toolbars, "setShown").mockImplementation(() => undefined);
    const main = { toolbar: "notes.main" };
    const missing = { toolbar: "notes.none" };

    expect([enabled("desktop.toggleToolbar", main), enabled("desktop.toggleToolbar", missing), enabled("desktop.toggleToolbar"), enabled("desktop.toggleToolbar", {})]).toEqual([true, false, false, false]);
    expect([checked("desktop.toggleToolbar", main), checked("desktop.toggleToolbar", missing), checked("desktop.toggleToolbar", null)]).toEqual([true, false, false]);
    await runAsync("desktop.toggleToolbar", main);
    expect(setShown).toHaveBeenLastCalledWith("notes.main", false);
    shown.mockReturnValue(false);
    await runAsync("desktop.toggleToolbar", main);
    expect(setShown).toHaveBeenLastCalledWith("notes.main", true);
    setShown.mockClear();
    await runAsync("desktop.toggleToolbar", missing);
    expect(setShown).not.toHaveBeenCalled();
    expect(known).toHaveBeenCalled();
  });

  it("moves the toolbar it names one step and returns the focus to its grip, enabled only where that step is possible, and hides it", async () => {
    const toolbars = TestBed.inject(ToolbarService);
    vi.spyOn(toolbars, "isKnown").mockImplementation(name => name === "notes.main");
    const canMove = vi.spyOn(toolbars, "canMove").mockImplementation((_, move) => move === ToolbarMove.Left);
    const moveBy = vi.spyOn(toolbars, "moveBy").mockImplementation(() => undefined);
    const setShown = vi.spyOn(toolbars, "setShown").mockImplementation(() => undefined);
    const main = { toolbar: "notes.main" };
    const missing = { toolbar: "notes.none" };
    const frame = document.createElement("div");
    frame.className = "nol-toolbar";
    frame.dataset["toolbar"] = "notes.main";
    const grip = document.createElement("button");
    grip.className = "nol-toolbar-grip";
    frame.append(grip);
    document.body.append(frame);

    expect(Object.values(ToolbarMove).map(t => enabled(`desktop.moveToolbar${t[0]?.toUpperCase()}${t.slice(1)}`, main))).toEqual([true, false, false, false]);
    expect([enabled("desktop.moveToolbarLeft", missing), enabled("desktop.moveToolbarLeft"), enabled("desktop.hideToolbar", main), enabled("desktop.hideToolbar", missing)]).toEqual([false, false, true, false]);
    await runAsync("desktop.moveToolbarLeft", main);
    await vi.waitFor(() => expect(document.activeElement).toBe(grip));
    expect(moveBy).toHaveBeenLastCalledWith("notes.main", ToolbarMove.Left);
    moveBy.mockClear();
    await runAsync("desktop.moveToolbarLeft", missing);
    expect(moveBy).not.toHaveBeenCalled();
    await runAsync("desktop.hideToolbar", main);
    expect(setShown).toHaveBeenLastCalledWith("notes.main", false);
    setShown.mockClear();
    await runAsync("desktop.hideToolbar", missing);
    expect(setShown).not.toHaveBeenCalled();
    frame.remove();
    await runAsync("desktop.moveToolbarLeft", main);
    expect(canMove).toHaveBeenCalled();
  });

  it("moves the focus to the next toolbar's grip, else the previous one's, else the search field, after hiding a toolbar", async () => {
    const toolbars = TestBed.inject(ToolbarService);
    vi.spyOn(toolbars, "isKnown").mockReturnValue(true);
    const frames = ["notes.first", "notes.second"].map(name => {
      const frame = document.createElement("div");
      frame.className = "nol-toolbar";
      frame.dataset["toolbar"] = name;
      const grip = document.createElement("button");
      grip.className = "nol-toolbar-grip";
      frame.append(grip);
      document.body.append(frame);
      return frame;
    });
    const search = document.createElement("button");
    search.className = "nol-window-row-search";
    document.body.append(search);
    vi.spyOn(toolbars, "setShown").mockImplementation(name => frames.find(t => t.dataset["toolbar"] === name)?.remove());

    await runAsync("desktop.hideToolbar", { toolbar: "notes.first" });
    await vi.waitFor(() => expect(document.activeElement).toBe(frames[1]?.querySelector("button")));
    await runAsync("desktop.hideToolbar", { toolbar: "notes.second" });
    await vi.waitFor(() => expect(document.activeElement).toBe(search));
    search.remove();
  });

  it("keeps the focus after a hide or a move in the band the command came from, with another band and a band showing the same toolbars open, and moves it to the search field when that band is gone", async () => {
    const toolbars = TestBed.inject(ToolbarService);
    vi.spyOn(toolbars, "isKnown").mockReturnValue(true);
    vi.spyOn(toolbars, "canMove").mockReturnValue(true);
    vi.spyOn(toolbars, "moveBy").mockImplementation(() => undefined);
    const bands = [{ id: "window", names: ["notes.first", "notes.second"] }, { id: "first-page", names: ["notes.pageMain"] }, { id: "second-page", names: ["notes.pageMain"] }].map(({ id, names }) => {
      const band = document.createElement("div");
      band.className = "nol-toolbar-band";
      band.dataset["toolbarBandId"] = id;
      for (const name of names) {
        const frame = document.createElement("div");
        frame.className = "nol-toolbar";
        frame.dataset["toolbar"] = name;
        const grip = document.createElement("button");
        grip.className = "nol-toolbar-grip";
        frame.append(grip);
        band.append(frame);
      }
      document.body.append(band);
      return band;
    });
    const search = document.createElement("button");
    search.className = "nol-window-row-search";
    document.body.append(search);
    vi.spyOn(toolbars, "setShown").mockImplementation(name => bands[0]?.querySelector(`[data-toolbar="${name}"]`)?.remove());

    await runAsync("desktop.hideToolbar", { toolbar: "notes.second", toolbarBand: "window" });
    await vi.waitFor(() => expect(document.activeElement).toBe(bands[0]?.querySelector("[data-toolbar='notes.first'] button")));
    await runAsync("desktop.moveToolbarLeft", { toolbar: "notes.pageMain", toolbarBand: "closed-page" });
    await vi.waitFor(() => expect(document.activeElement).toBe(search));
    await runAsync("desktop.moveToolbarLeft", { toolbar: "notes.pageMain", toolbarBand: "second-page" });
    await vi.waitFor(() => expect(document.activeElement).toBe(bands[2]?.querySelector("button")));
    for (const element of [...bands, search])
      element.remove();
  });

  it("moves the focus to the search field, not another band's grip, after hiding the last toolbar of a band that then leaves", async () => {
    const toolbars = TestBed.inject(ToolbarService);
    vi.spyOn(toolbars, "isKnown").mockReturnValue(true);
    const bands = [{ id: "window", name: "notes.main" }, { id: "page", name: "notes.pageMain" }].map(({ id, name }) => {
      const band = document.createElement("div");
      band.className = "nol-toolbar-band";
      band.dataset["toolbarBandId"] = id;
      const frame = document.createElement("div");
      frame.className = "nol-toolbar";
      frame.dataset["toolbar"] = name;
      const grip = document.createElement("button");
      grip.className = "nol-toolbar-grip";
      frame.append(grip);
      band.append(frame);
      document.body.append(band);
      return band;
    });
    const search = document.createElement("button");
    search.className = "nol-window-row-search";
    document.body.append(search);
    vi.spyOn(toolbars, "setShown").mockImplementation(() => bands[0]?.remove());
    bands[1]?.querySelector("button")?.focus();

    await runAsync("desktop.hideToolbar", { toolbar: "notes.main", toolbarBand: "window" });

    await vi.waitFor(() => expect(document.activeElement).toBe(search));
    for (const element of [...bands, search])
      element.remove();
  });

  it("focuses the first toolbar item, and is enabled only while a toolbar is shown", async () => {
    const hasContent = vi.spyOn(TestBed.inject(ToolbarService), "hasContent");
    const item = document.createElement("button");
    item.className = "nol-toolbar-item";
    item.tabIndex = 0;
    document.body.append(item);

    expect(enabled("desktop.focusToolbars")).toBe(false);
    hasContent.mockReturnValue(true);
    expect(enabled("desktop.focusToolbars")).toBe(true);
    await runAsync("desktop.focusToolbars");
    expect(document.activeElement).toBe(item);
    item.remove();
    await runAsync("desktop.focusToolbars");
  });

  it("shows and hides each dock and resets the layout", async () => {
    await runAsync("desktop.toggleLeftDock");
    expect(layout.layout().dock(DockSide.Left).isCollapsed).toBe(true);
    await runAsync("desktop.toggleBottomDock");
    await runAsync("desktop.toggleRightDock");
    expect([DockSide.Right, DockSide.Bottom].map(t => layout.layout().dock(t).isCollapsed)).toEqual([true, false]);

    await runAsync("desktop.resetLayout");
    expect(layout.layout().dock(DockSide.Left).isCollapsed).toBe(false);
  });

  it("runs the save steps of each part that owns a view a reset closes before the view closes, naming the reset in a failed save's report", async () => {
    const asked: (readonly string[])[] = [];
    const saved: string[] = [];
    vi.spyOn(TestBed.inject(WindowPartHostService), "ownersOf").mockImplementation(tabs => {
      asked.push(tabs.map(t => t.key));
      return new Set(["files"]);
    });
    vi.spyOn(TestBed.inject(ClosingService), "saveModulesAsync").mockImplementation((moduleIds, formatFailed) => {
      saved.push(`${[...moduleIds].join()} ${String(layout.layout().isOpen(search))} ${formatFailed("Files")}`);
      return Promise.resolve(true);
    });

    await runAsync("desktop.resetLayout");

    expect([asked, saved, layout.layout().isOpen(search)]).toEqual([[[search.key]], ["files true Files couldn't save, so the layout wasn't reset"], false]);
  });

  it("leaves the layout as it was when a part's save step fails, so the view whose state couldn't be saved stays open", async () => {
    vi.spyOn(TestBed.inject(WindowPartHostService), "ownersOf").mockReturnValue(new Set(["files"]));
    const save = vi.spyOn(TestBed.inject(ClosingService), "saveModulesAsync").mockResolvedValue(false);
    const before = layout.layout();

    await runAsync("desktop.resetLayout");

    expect([save.mock.calls.length, layout.layout().isOpen(search), layout.layout()]).toEqual([1, true, before]);
  });

  it("stops after three passes when every save opens another view, leaving the layout as it was and naming the part in the failed save's report", async () => {
    const opened: ViewTab[] = [];
    const reported: string[] = [];
    vi.spyOn(TestBed.inject(WindowPartHostService), "ownersOf").mockImplementation(tabs => new Set(tabs.map(t => (t.key === search.key ? "files" : "terminal"))));
    const save = vi.spyOn(TestBed.inject(ClosingService), "saveModulesAsync").mockImplementation(() => {
      const view = new ViewTab("terminal.shell", `opened ${String(opened.length)}`);
      opened.push(view);
      layout.openView(view);
      return Promise.resolve(true);
    });
    vi.spyOn(TestBed.inject(ClosingService), "reportSaveFailed").mockImplementation((moduleIds, formatFailed, text) => {
      reported.push(`${[...moduleIds].join()}: ${formatFailed("Terminal")} ${text}`);
    });

    await runAsync("desktop.resetLayout");

    expect([save.mock.calls.length, reported, layout.layout().isOpen(search), opened.map(t => layout.layout().isOpen(t))]).toEqual([
      3,
      ["terminal: Terminal couldn't save, so the layout wasn't reset Its window part opened another view each time it saved, 3 times in a row."],
      true,
      [true, true, true]
    ]);
  });

  it("saves a view opened while the save steps run before the reset closes it, and each view's owners once", async () => {
    const terminal = LayoutFixture.terminal;
    const asked: (readonly string[])[] = [];
    const saved: string[] = [];
    vi.spyOn(TestBed.inject(WindowPartHostService), "ownersOf").mockImplementation(tabs => {
      asked.push(tabs.map(t => t.key));
      return new Set(tabs.map(t => t.key === terminal.key ? "terminal" : "files"));
    });
    vi.spyOn(TestBed.inject(ClosingService), "saveModulesAsync").mockImplementation(moduleIds => {
      if (saved.length === 0)
        layout.openView(terminal);
      saved.push(`${[...moduleIds].join()} ${String(layout.layout().isOpen(terminal))}`);
      return Promise.resolve(true);
    });

    await runAsync("desktop.resetLayout");

    expect([asked, saved, layout.layout().isOpen(search), layout.layout().isOpen(terminal)])
      .toEqual([[[search.key], [terminal.key]], ["files true", "terminal true"], false, false]);
  });

  it("checks a side dock's command only while the dock shows, and opens a dock the narrow window closed instead of hiding it", async () => {
    const shown = (): boolean[] => ["desktop.toggleLeftDock", "desktop.toggleRightDock"].map(t => checked(t, null));
    layout.setViewport(120, 60);
    const wide = shown();

    layout.setViewport(40, 40);
    const narrow = shown();
    await runAsync("desktop.toggleRightDock");

    expect([wide, narrow]).toEqual([[true, true], [false, false]]);
    expect(shown()).toEqual([false, true]);
    expect(layout.layout().dock(DockSide.Right).isExpanded).toBe(true);
  });

  it("checks the bottom dock's command only while the dock shows, and opens a bottom dock the short window closed at what the document's minimum leaves", async () => {
    layout.openView(LayoutFixture.terminal);
    layout.setViewport(120, 60);
    const tall = checked("desktop.toggleBottomDock", null);
    layout.setViewport(120, 21.25);
    const short = checked("desktop.toggleBottomDock", null);

    await runAsync("desktop.toggleBottomDock");

    expect([tall, short, checked("desktop.toggleBottomDock", null)]).toEqual([true, false, true]);
    expect([layout.layout().dock(DockSide.Bottom).isExpanded, layout.geometry().dock(DockSide.Bottom).height]).toEqual([true, 7]);
  });

  it("maximizes and restores the dock its arguments name, the dock of a tab or of the current group, enabled only while that dock shows and checked while it is maximized", async () => {
    layout.setViewport(120, 60);
    layout.focusGroup(layout.layout().groupOf(search)?.id ?? -1);
    const refused = [{ dock: String.empty }, { dock: "left" }, { dock: "Middle" }, tab(plan.key), tab("document/notes.note/gone")]
      .map(t => enabled("desktop.maximizeDock", t));
    const current = [null, {}].map(t => enabled("desktop.maximizeDock", t));
    const bottom = enabled("desktop.maximizeDock", { dock: DockSide.Bottom });
    await runAsync("desktop.maximizeDock", { dock: String.empty });
    const afterRefusal = layout.layout().maximizedSide;

    await runAsync("desktop.maximizeDock", { dock: DockSide.Right });
    const right = [layout.layout().maximizedSide, checked("desktop.maximizeDock", { dock: DockSide.Right }), checked("desktop.maximizeDock", { dock: DockSide.Left }),
      enabled("desktop.maximizeDock", { dock: DockSide.Left })];
    await runAsync("desktop.maximizeDock", tab(changes.key));
    const restored = [layout.layout().maximizedSide, checked("desktop.maximizeDock", tab(changes.key))];
    await runAsync("desktop.maximizeDock");
    const left = [layout.layout().maximizedSide, checked("desktop.maximizeDock", null)];
    await runAsync("desktop.maximizeDock");
    layout.setViewport(40, 40);
    const narrow = enabled("desktop.maximizeDock", { dock: DockSide.Left });
    await runAsync("desktop.maximizeDock", { dock: DockSide.Left });

    expect([refused, current, bottom, afterRefusal]).toEqual([[false, false, false, false, false], [true, true], false, null]);
    expect([right, restored, left]).toEqual([[DockSide.Right, true, false, false], [null, false], [DockSide.Left, true]]);
    expect([narrow, layout.layout().maximizedSide]).toEqual([false, null]);
  });

  it("maximizes and restores the current group's dock with Ctrl+Shift+', which window parts see, shows that key for the command, and takes the key an app binds instead", async () => {
    const commands = TestBed.inject(CommandService);
    const parts = TestBed.inject(WindowPartHostService);
    const press = (init: KeyboardEventInit): boolean => {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      document.body.dispatchEvent(event);
      TestBed.tick();
      return event.defaultPrevented;
    };
    layout.setViewport(120, 60);
    layout.focusGroup(layout.layout().groupOf(search)?.id ?? -1);
    TestBed.tick();
    const label = commands.keyLabel("desktop.maximizeDock");

    const maximized = [press({ key: "\"", code: "Quote", ctrlKey: true, shiftKey: true }), layout.layout().maximizedSide, parts.maximizedDock()];
    const restored = [press({ key: "\"", code: "Quote", ctrlKey: true, shiftKey: true }), layout.layout().maximizedSide, parts.maximizedDock()];
    bridge.publishEvent("desktop.settingsChanged", { name: "desktop.keyBindings", value: { "desktop.maximizeDock": "Mod+Alt+M" }, isSet: true });
    TestBed.tick();
    const old = [press({ key: "\"", code: "Quote", ctrlKey: true, shiftKey: true }), layout.layout().maximizedSide];
    const bound = [commands.keyLabel("desktop.maximizeDock"), press({ key: "m", code: "KeyM", ctrlKey: true, altKey: true }), layout.layout().maximizedSide];

    expect([label, maximized, restored]).toEqual(["Ctrl+Shift+'", [true, DockSide.Left, DockSide.Left], [true, null, null]]);
    expect([old, bound]).toEqual([[false, null], ["Ctrl+Alt+M", true, DockSide.Left]]);
  });

  it("goes back and forward over the documents shown, enabled only while there is a document that way", async () => {
    TestBed.tick();
    layout.activate(plan);
    TestBed.tick();
    const first = [enabled("desktop.goBack"), enabled("desktop.goForward")];

    await runAsync("desktop.goBack");
    const back = [layout.layout().documents.active?.key, enabled("desktop.goBack"), enabled("desktop.goForward")];
    await runAsync("desktop.goForward");

    expect(first).toEqual([true, false]);
    expect(back).toEqual([settings.key, false, true]);
    expect(layout.layout().documents.active?.key).toBe(plan.key);
  });

  it("shows a closed view in its dock and closes an open one, checked while it is open and doing nothing for a view the window doesn't list or a view with instances", async () => {
    layout.setRegistry(new ViewRegistry([...registry.views, new ViewType("terminal.session", DockSide.Bottom, false, true)], ["notes.note", "desktop.settings"]));
    const view = (name: string): JsonValue => ({ view: name });
    const states = (name: string): boolean[] => [enabled("desktop.toggleView", view(name)), checked("desktop.toggleView", view(name))];
    const invalid = [null, {}, { view: String.empty }, { view: "notes.note" }, { view: "missing.view" }, { view: "terminal.session" }].flatMap(t => [enabled("desktop.toggleView", t), checked("desktop.toggleView", t)]);
    const before = layout.layout();
    await runAsync("desktop.toggleView", { view: "missing.view" });
    const isUnchanged = layout.layout() === before;
    const open = states(changes.name);

    await runAsync("desktop.toggleView", view(changes.name));
    const closed = [layout.layout().isOpen(changes), ...states(changes.name)];
    await runAsync("desktop.toggleView", view(changes.name));

    expect(invalid).toEqual([false, false, false, false, false, false, false, false, false, false, false, false]);
    expect(isUnchanged).toBe(true);
    expect([open, closed]).toEqual([[true, true], [false, true, false]]);
    expect([layout.layout().isOpen(changes), layout.layout().groupOf(changes)?.active?.key, layout.layout().sideOf(layout.layout().groupOf(changes)?.id ?? -1)])
      .toEqual([true, changes.key, DockSide.Right]);
  });

  it("opens the dock of a view it shows even when the narrow window closed that dock", async () => {
    await runAsync("desktop.toggleView", { view: search.name });
    layout.setViewport(40, 40);
    const narrow = checked("desktop.toggleLeftDock", null);

    await runAsync("desktop.toggleView", { view: search.name });

    expect([narrow, checked("desktop.toggleLeftDock", null), layout.layout().groupOf(search)?.active?.key]).toEqual([false, true, search.key]);
  });

  it("keeps the bottom dock between the side docks or spans it across the window, both always enabled and the current one changing nothing", async () => {
    const enabled = (): boolean[] => ["desktop.spanBottomDock", "desktop.fitBottomDockBetween"].map(t => command(t).isEnabled(null));
    const initial = layout.layout();

    await runAsync("desktop.spanBottomDock");
    expect(layout.layout()).toBe(initial);
    await runAsync("desktop.fitBottomDockBetween");
    expect([layout.layout().bottomSpan, ...enabled()]).toEqual([BottomDockSpan.Between, true, true]);
    await runAsync("desktop.spanBottomDock");

    expect(layout.layout().bottomSpan).toBe(BottomDockSpan.Full);
  });

  it("shows all tabs of a group whose tabs overflow, the current group by default", async () => {
    const strips = TestBed.inject(TabStripService);
    const documents = layout.layout().documents.id;
    expect(enabled("desktop.showAllTabs")).toBe(false);
    await runAsync("desktop.showAllTabs");
    expect(layout.layout().groups.map(t => strips.takeListRequest(t.id))).not.toContain(true);
    strips.setOverflowing(documents, true);
    expect(enabled("desktop.showAllTabs", tab("document/notes.note/gone"))).toBe(false);
    layout.focusGroup(documents);

    expect([enabled("desktop.showAllTabs"), enabled("desktop.showAllTabs", tab(files.key))]).toEqual([true, false]);
    await runAsync("desktop.showAllTabs");
    expect(strips.takeListRequest(documents)).toBe(true);
  });
});
