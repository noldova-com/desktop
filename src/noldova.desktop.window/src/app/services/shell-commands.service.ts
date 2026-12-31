/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { EnvironmentInjector, Injectable, afterNextRender, inject } from "@angular/core";

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";
import { EditAction, type KeyChord, LinkPolicy, ShellKeys, WindowAction } from "@noldova/desktop.protocol";

import { BottomDockSpan } from "../enums/bottom-dock-span.js";
import { DockSide } from "../enums/dock-side.js";
import { LinkPlace } from "../enums/link-place.js";
import { PageAddress } from "../enums/page-address.js";
import { PanelEdge } from "../enums/panel-edge.js";
import { ToolbarMove } from "../enums/toolbar-move.js";
import { UpdateAction } from "../enums/update-action.js";
import { UpdateStateKind } from "../enums/update-state-kind.js";
import { BuildTokens } from "../models/build-tokens.js";
import { CommandContribution } from "../models/command-contribution.js";
import { SideDropTarget } from "../models/layout/side-drop-target.js";
import { SplitDropTarget } from "../models/layout/split-drop-target.js";
import type { Tab } from "../models/layout/tab.js";
import type { TabGroup } from "../models/layout/tab-group.js";
import { TabDropTarget } from "../models/layout/tab-drop-target.js";
import { TabKey } from "../models/layout/tab-key.js";
import { ViewTab } from "../models/layout/view-tab.js";
import { SearchRequest } from "../models/search-request.js";
import { ShellDocuments } from "../models/shell-documents.js";
import { TabTarget } from "../models/tab-target.js";
import { TabMove } from "../models/tab-move.js";
import { ClosingFocus } from "../models/closing-focus.js";
import { FocusableGroup } from "../models/focusable-group.js";
import { ProductName } from "../models/product-name.js";
import { Resources } from "../../resources.js";
import { SearchPaletteService } from "./search-palette.service.js";
import { DatabaseRestoreService } from "./database-restore.service.js";
import { DocumentHistoryService } from "./document-history.service.js";
import { PageMenuService } from "./page-menu.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { EditTargetService } from "./edit-target.service.js";
import { LinkService } from "./link.service.js";
import { LayoutService } from "./layout.service.js";
import { CloseCheckService } from "./close-check.service.js";
import { ClosingService } from "./closing.service.js";
import { WindowPartHostService } from "./window-part-host.service.js";
import { NotificationBlockService } from "./notification-block.service.js";
import { NotificationListService } from "./notification-list.service.js";
import { RegionFocusService } from "./region-focus.service.js";
import { SettingsPageService } from "./settings-page.service.js";
import { SupportService } from "./support.service.js";
import { TabMoveService } from "./tab-move.service.js";
import { AutoHideService } from "./auto-hide.service.js";
import { TabFocusService } from "./tab-focus.service.js";
import { TabRenameService } from "./tab-rename.service.js";
import { ToolbarService } from "./toolbar.service.js";
import { TabSetService } from "./tab-set.service.js";
import { TabStripService } from "./tab-strip.service.js";
import { UndoService } from "./undo.service.js";
import { UpdateService } from "./update.service.js";
import { ViewDialogService } from "./view-dialog.service.js";
import { ViewInstancesService } from "./view-instances.service.js";

@Injectable({ providedIn: "root" })
export class ShellCommandsService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly checks: CloseCheckService = inject(CloseCheckService);
  private readonly strips: TabStripService = inject(TabStripService);
  private readonly search: SearchPaletteService = inject(SearchPaletteService);
  private readonly history: DocumentHistoryService = inject(DocumentHistoryService);
  private readonly edits: EditTargetService = inject(EditTargetService);
  private readonly undo: UndoService = inject(UndoService);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly links: LinkService = inject(LinkService);
  private readonly pages: PageMenuService = inject(PageMenuService);
  private readonly viewDialogs: ViewDialogService = inject(ViewDialogService);
  private readonly instances: ViewInstancesService = inject(ViewInstancesService);
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly renames: TabRenameService = inject(TabRenameService);
  private readonly tabSets: TabSetService = inject(TabSetService);
  private readonly tabMoves: TabMoveService = inject(TabMoveService);
  private readonly regions: RegionFocusService = inject(RegionFocusService);
  private readonly settingsPages: SettingsPageService = inject(SettingsPageService);
  private readonly updates: UpdateService = inject(UpdateService);
  private readonly notifications: NotificationListService = inject(NotificationListService);
  private readonly notificationBlock: NotificationBlockService = inject(NotificationBlockService);
  private readonly hasStatusBar: boolean = inject(BuildTokens.statusBar);
  private readonly isBrowserApp: boolean = inject(BuildTokens.isBrowserApp);
  private readonly support: SupportService = inject(SupportService);
  private readonly restores: DatabaseRestoreService = inject(DatabaseRestoreService);
  private readonly document: Document = inject(DOCUMENT);
  private readonly environment: EnvironmentInjector = inject(EnvironmentInjector);

  public readonly commands: readonly CommandContribution[] = [
    this.tabCommand(Resources.closeTabCommand, Resources.closeTabTitle, Resources.closeGlyph, t => this.close(t), () => true),
    this.tabCommand(Resources.keepTabCommand, Resources.keepTabTitle, Resources.keepGlyph, t => this.layout.keep(t.tab), t => t.isPreview, t => t.isPreview),
    this.tabCommand(Resources.renameTabCommand, Resources.renameTabTitle, Resources.renameGlyph, t => this.renames.begin(t.tab), t => this.renames.canRename(t.tab),
      t => this.renames.canRename(t.tab)),
    this.tabCommand(Resources.closeOtherTabsCommand, Resources.closeOtherTabsTitle, Resources.closeOthersGlyph,
      t => this.closeKeeping(t.group.tabs.filter(u => !u.equals(t.tab)), t.tab), t => t.group.tabs.length > 1),
    this.tabCommand(Resources.closeTabsToTheRightCommand, Resources.closeTabsToTheRightTitle, Resources.closeToTheRightGlyph,
      t => this.closeKeeping(t.group.tabs.slice(t.index + 1), t.tab), t => !t.isLast),
    this.tabCommand(Resources.closeAllTabsCommand, Resources.closeAllTabsTitle, Resources.closeAllGlyph, t => this.closeAll(t), () => true),
    this.tabCommand(Resources.moveTabLeftCommand, Resources.moveTabLeftTitle, Resources.moveEarlierGlyph,
      t => this.place(t.tab, new TabDropTarget(t.group.id, t.index - 1)), t => !t.isFirst),
    this.tabCommand(Resources.moveTabRightCommand, Resources.moveTabRightTitle, Resources.moveLaterGlyph,
      t => this.place(t.tab, new TabDropTarget(t.group.id, t.index + 2)), t => !t.isLast),
    this.tabCommand(Resources.nextTabCommand, Resources.nextTabTitle, Resources.nextTabGlyph, t => this.show(t, 1), t => t.group.tabs.length > 1),
    this.tabCommand(Resources.previousTabCommand, Resources.previousTabTitle, Resources.previousTabGlyph, t => this.show(t, -1), t => t.group.tabs.length > 1),
    ...Object.values(PanelEdge).map(edge => this.tabCommand(Resources.splitTabCommands[edge], Resources.splitTabTitles[edge], Resources.splitGlyphs[edge],
      t => this.place(t.tab, new SplitDropTarget(t.group.id, edge)), t => t.canSplit)),
    ...Object.values(DockSide).map(side => this.tabCommand(Resources.dockTabCommands[side], Resources.dockTabTitles[side], Resources.dockGlyphs[side],
      t => this.place(t.tab, new SideDropTarget(side)), t => t.tab.isMovable, t => t.tab.isMovable)),
    this.argumentCommand(Resources.moveTabToGroupCommand, Resources.moveTabToGroupTitle, Resources.moveToGlyph,
      commandArguments => this.done(() => {
        const move = this.moveOf(commandArguments);
        if (!Object.isNull(move))
          this.place(move.target.tab, new TabDropTarget(move.group.id, move.group.tabs.length));
      }),
      commandArguments => !Object.isNull(this.moveOf(commandArguments)), null,
      commandArguments => !Object.isNull(this.targetOf(commandArguments))),
    this.tabCommand(Resources.moveTabToNextGroupCommand, Resources.moveTabToNextGroupTitle, Resources.moveToGlyph, t => this.moveToGroup(t, 1), t => this.neighborOf(t, 1).length > 0,
      t => this.neighborOf(t, 1).length > 0),
    this.tabCommand(Resources.moveTabToPreviousGroupCommand, Resources.moveTabToPreviousGroupTitle, Resources.moveToGlyph, t => this.moveToGroup(t, -1), t => this.neighborOf(t, -1).length > 0,
      t => this.neighborOf(t, -1).length > 0),
    ...this.tabSets.commands,
    ...this.tabMoves.commands,
    new CommandContribution(Resources.focusNextGroupCommand, Resources.focusNextGroupTitle, Resources.focusNextGroupGlyph, null, () => this.done(() => this.focusGroup(1)), () => this.focusable().length > 1),
    new CommandContribution(Resources.focusPreviousGroupCommand, Resources.focusPreviousGroupTitle, Resources.focusPreviousGroupGlyph, null, () => this.done(() => this.focusGroup(-1)),
      () => this.focusable().length > 1),
    new CommandContribution(Resources.focusNextRegionCommand, Resources.focusNextRegionTitle, Resources.focusNextRegionGlyph, null, () => this.done(() => this.regions.move(1)),
      () => this.regions.hasStops()),
    new CommandContribution(Resources.focusPreviousRegionCommand, Resources.focusPreviousRegionTitle, Resources.focusPreviousRegionGlyph, null, () => this.done(() => this.regions.move(-1)),
      () => this.regions.hasStops()),
    ...Object.values(DockSide).map(side => new CommandContribution(Resources.toggleDockCommands[side], Resources.toggleDockTitles[side], Resources.hideDockGlyphs[side], null,
      () => this.done(() => this.toggleDock(side)), () => this.layout.canToggleDock(side), () => this.layout.isDockShown(side))),
    new CommandContribution(Resources.maximizeDockCommand, Resources.maximizeDockTitle, Resources.maximizeDockGlyph, null,
      commandArguments => this.done(() => {
        const side = this.maximizableDockOf(commandArguments);
        if (!Object.isNull(side))
          this.layout.toggleMaximized(side);
      }),
      commandArguments => !Object.isNull(this.maximizableDockOf(commandArguments)),
      commandArguments => {
        const side = this.dockOf(commandArguments);
        return !Object.isNull(side) && this.layout.layout().maximizedSide === side;
      }),
    new CommandContribution(Resources.autoHideDockCommand, Resources.autoHideDockTitle, Resources.autoHideDockGlyph, null,
      commandArguments => this.done(() => {
        const side = this.dockOf(commandArguments);
        if (!Object.isNull(side))
          this.environment.get(AutoHideService).switch(side);
      }),
      commandArguments => !Object.isNull(this.dockOf(commandArguments)),
      commandArguments => {
        const side = this.dockOf(commandArguments);
        return !Object.isNull(side) && this.layout.layout().dock(side).isAutoHide;
      },
      commandArguments => !Object.isNull(this.dockOf(commandArguments))),
    ...Object.values(EditAction).map(action => new CommandContribution(Resources.editCommands[action], Resources.editTitles[action], Resources.editGlyphs[action], null,
      () => this.editAsync(action), () => this.canEdit(action))),
    new CommandContribution(Resources.copyAsMarkdownCommand, Resources.copyAsMarkdownTitle, Resources.copyAsMarkdownGlyph, null,
      () => this.copyAsMarkdownAsync(), () => this.edits.hasPageSelection()),
    this.argumentCommand(Resources.replaceMisspellingCommand, Resources.replaceMisspellingTitle, null,
      commandArguments => this.replaceMisspellingAsync(commandArguments), commandArguments => !Object.isNull(ShellCommandsService.textOf(commandArguments, Resources.textArgument))),
    this.argumentCommand(Resources.addToDictionaryCommand, Resources.addToDictionaryTitle, Resources.addToDictionaryGlyph,
      commandArguments => this.addToDictionaryAsync(commandArguments), commandArguments => !Object.isNull(ShellCommandsService.textOf(commandArguments, Resources.wordArgument))),
    this.argumentCommand(Resources.openLinkInAppCommand, Resources.formatOpenLinkInAppTitle(ProductName.current), Resources.openLinkInAppGlyph,
      commandArguments => this.openLinkAsync(commandArguments, LinkPlace.InApp), commandArguments => this.opensInApp(commandArguments), null,
      commandArguments => this.opensInApp(commandArguments)),
    this.argumentCommand(Resources.openLinkInBrowserCommand, this.isBrowserApp ? Resources.openLinkInDefaultBrowserTitle : Resources.openLinkInBrowserTitle, Resources.openLinkInBrowserGlyph,
      commandArguments => this.openLinkAsync(commandArguments, LinkPlace.System), commandArguments => !Object.isNull(ShellCommandsService.webUrlOf(commandArguments)), null,
      commandArguments => !Object.isNull(ShellCommandsService.webUrlOf(commandArguments))),
    ...[...Resources.pageActionCommands].map(([action, name]) => this.argumentCommand(name, String(Resources.pageActionTitles.get(action)), Resources.pageActionGlyphs.get(action) ?? null,
      commandArguments => this.pages.actAsync(commandArguments, action).then(() => null), commandArguments => this.pages.offersAction(commandArguments, action), null,
      commandArguments => this.pages.offersAction(commandArguments, action))),
    ...Object.values(PageAddress).map(kind => this.argumentCommand(Resources.pageAddressCommands[kind], Resources.pageAddressTitles[kind], Resources.pageAddressGlyph,
      commandArguments => this.pages.copyAddressAsync(commandArguments, kind).then(() => null), commandArguments => this.pages.offersAddress(commandArguments, kind), null,
      commandArguments => this.pages.offersAddress(commandArguments, kind))),
    new CommandContribution(Resources.newWindowCommand, Resources.newWindowTitle, Resources.newWindowGlyph, this.bridge.isManyWindows ? Resources.newWindowKey : null,
      () => this.bridge.actOnWindowAsync(WindowAction.NewWindow), () => this.bridge.isManyWindows, null, () => this.bridge.isManyWindows),
    new CommandContribution(Resources.searchCommand, Resources.searchTitle, Resources.searchGlyph, null,
      commandArguments => this.done(() => this.search.open(new SearchRequest(String.empty, ShellCommandsService.textOf(commandArguments, Resources.sourceArgument))))),
    new CommandContribution(Resources.showCommandsCommand, Resources.showCommandsTitle, Resources.showCommandsGlyph, null,
      () => this.done(() => this.search.open(SearchRequest.commands))),
    new CommandContribution(Resources.openSettingsCommand, Resources.openSettingsTitle, Resources.settingsGlyph, null,
      commandArguments => this.done(() => this.openSettings(commandArguments)),
      () => this.layout.registry().hasDocument(ShellDocuments.settings.name)),
    new CommandContribution(Resources.showShortcutsCommand, Resources.showShortcutsTitle, Resources.showShortcutsGlyph, null,
      () => this.done(() => this.settingsPages.open(Resources.shortcutsPage)),
      () => this.layout.registry().hasDocument(ShellDocuments.settings.name)),
    new CommandContribution(Resources.openAboutCommand, Resources.formatAboutTitle(ProductName.current), Resources.openAboutGlyph, null,
      () => this.done(() => this.settingsPages.open(Resources.aboutPage)),
      () => this.layout.registry().hasDocument(ShellDocuments.settings.name)),
    new CommandContribution(Resources.quitCommand, this.bridge.platform === Resources.windowsPlatform ? Resources.windowsQuitCommandTitle : Resources.quitCommandTitle,
      Resources.quitCommandGlyph, null, () => this.bridge.actOnWindowAsync(WindowAction.Quit), () => !this.bridge.isMac, null, () => !this.bridge.isMac),
    new CommandContribution(Resources.installCommandCommand, Resources.installCommandTitle, Resources.installCommandGlyph, null,
      () => this.bridge.installCommandAsync(), () => this.bridge.isMac, null, () => this.bridge.isMac),
    new CommandContribution(Resources.checkForUpdatesCommand, Resources.checkForUpdatesTitle, Resources.checkForUpdatesGlyph, null,
      () => this.done(() => this.updates.act(UpdateAction.Check)), () => this.updates.state().canCheck, null,
      () => this.updates.state().kind !== UpdateStateKind.Off),
    new CommandContribution(Resources.restartToUpdateCommand, Resources.restartToUpdateTitle, Resources.restartToUpdateGlyph, null,
      () => this.done(() => this.updates.act(UpdateAction.Restart)), () => this.updates.state().canRestart, null, () => this.updates.state().canRestart),
    new CommandContribution(Resources.openLogFolderCommand, Resources.openLogFolderLabel, Resources.logFolderGlyph, null, () => this.support.openLogFolderAsync()),
    new CommandContribution(Resources.openBackupsFolderCommand, Resources.openBackupsFolderLabel, Resources.logFolderGlyph, null,
      () => this.support.openBackupsFolderAsync()),
    this.argumentCommand(Resources.restoreDatabaseCommand, Resources.restore, Resources.restoreGlyph,
      commandArguments => this.done(() => {
        const module = ShellCommandsService.textOf(commandArguments, Resources.moduleArgument);
        const madeAt = ShellCommandsService.textOf(commandArguments, Resources.backupMadeAtArgument);
        if (!Object.isNull(module) && !Object.isNull(madeAt))
          this.restores.ask(module, madeAt);
      }),
      commandArguments => ShellCommandsService.namesBackup(commandArguments), null, commandArguments => ShellCommandsService.namesBackup(commandArguments)),
    new CommandContribution(Resources.copyDetailsCommand, Resources.copyDetailsLabel, Resources.copyGlyph, null, () => this.support.copyDetailsAsync()),
    new CommandContribution(Resources.openModulesCommand, Resources.openModulesTitle, Resources.modulesGlyph, null,
      () => this.done(() => this.layout.openDocument(ShellDocuments.modulesTab)),
      () => this.layout.registry().hasDocument(ShellDocuments.modules.name)),
    new CommandContribution(Resources.showNotificationsCommand, Resources.showNotificationsTitle, Resources.notificationsGlyph, null,
      () => this.done(() => this.notifications.ask()), () => true, null, () => !this.hasStatusBar),
    new CommandContribution(Resources.openNotificationSettingsCommand, Resources.openNotificationSettingsTitle, Resources.notificationsGlyph, null,
      () => this.notificationBlock.openSettingsAsync(), () => this.notificationBlock.isBlocked(), null, () => this.notificationBlock.isBlocked()),
    this.argumentCommand(Resources.showInDialogCommand, Resources.showInDialogTitle, Resources.showInDialogGlyph,
      commandArguments => this.showInDialogAsync(commandArguments),
      commandArguments => !Object.isNull(this.shownTabOf(commandArguments))),
    this.argumentCommand(Resources.toggleToolbarCommand, Resources.toggleToolbarTitle, Resources.focusToolbarsGlyph,
      commandArguments => this.done(() => {
        const name = this.toolbarOf(commandArguments);
        if (!Object.isNull(name))
          this.toolbars.setShown(name, !this.toolbars.isShown(name));
      }),
      commandArguments => !Object.isNull(this.toolbarOf(commandArguments)),
      commandArguments => {
        const name = this.toolbarOf(commandArguments);
        return !Object.isNull(name) && this.toolbars.isShown(name);
      }),
    ...Object.values(ToolbarMove).map(move => this.argumentCommand(Resources.moveToolbarCommands[move], Resources.moveToolbarTitles[move], Resources.moveToolbarGlyphs[move],
      commandArguments => this.done(() => {
        const name = this.toolbarOf(commandArguments);
        if (!Object.isNull(name)) {
          this.toolbars.moveBy(name, move);
          this.focusGrip(name, this.bandIdOf(commandArguments));
        }
      }),
      commandArguments => {
        const name = this.toolbarOf(commandArguments);
        return !Object.isNull(name) && this.toolbars.canMove(name, move);
      })),
    this.argumentCommand(Resources.hideToolbarCommand, Resources.hideToolbarTitle, Resources.hideToolbarGlyph,
      commandArguments => this.done(() => {
        const name = this.toolbarOf(commandArguments);
        if (!Object.isNull(name)) {
          const bandId = this.bandIdOf(commandArguments);
          const index = this.gripsOf(bandId).findIndex(t => t.closest<HTMLElement>(Resources.toolbarSelector)?.dataset[Resources.toolbarData] === name);
          this.toolbars.setShown(name, false);
          this.focusAfterHide(index, bandId);
        }
      }),
      commandArguments => !Object.isNull(this.toolbarOf(commandArguments))),
    new CommandContribution(Resources.focusToolbarsCommand, Resources.focusToolbarsTitle, Resources.focusToolbarsGlyph, null,
      () => this.done(() => this.focusToolbars()), () => this.toolbars.hasContent()),
    new CommandContribution(Resources.goBackCommand, Resources.goBackTitle, Resources.goBackGlyph, null, () => this.done(() => this.history.go(-1)), () => this.history.canGoBack()),
    new CommandContribution(Resources.goForwardCommand, Resources.goForwardTitle, Resources.goForwardGlyph, null, () => this.done(() => this.history.go(1)),
      () => this.history.canGoForward()),
    this.argumentCommand(Resources.toggleViewCommand, Resources.toggleViewTitle, Resources.toggleViewGlyph,
      commandArguments => this.done(() => {
        const tab = this.viewOf(commandArguments);
        if (!Object.isNull(tab))
          this.toggleView(tab);
      }),
      commandArguments => !Object.isNull(this.viewOf(commandArguments)),
      commandArguments => {
        const tab = this.viewOf(commandArguments);
        return !Object.isNull(tab) && this.layout.layout().isOpen(tab);
      }),
    new CommandContribution(Resources.resetLayoutCommand, Resources.resetLayoutLabel, Resources.resetLayoutGlyph, null, () => this.resetLayoutAsync()),
    ...Object.values(BottomDockSpan).map(span => new CommandContribution(Resources.bottomSpanCommands[span], Resources.bottomSpanLabels[span], Resources.bottomSpanGlyphs[span], null,
      () => this.done(() => this.layout.setBottomSpan(span)), () => true, () => this.layout.layout().bottomSpan === span)),
    new CommandContribution(Resources.showAllTabsCommand, Resources.overflowLabel, Resources.overflowGlyph, null,
      commandArguments => this.done(() => {
        const group = this.groupOf(commandArguments);
        if (!Object.isNull(group) && this.strips.isOverflowing(group))
          this.strips.showList(group);
      }),
      commandArguments => {
        const group = this.groupOf(commandArguments);
        return !Object.isNull(group) && this.strips.isOverflowing(group);
      })
  ];

  private get toolbars(): ToolbarService {
    return this.environment.get(ToolbarService);
  }

  public keys(platform: string): readonly (readonly [KeyChord, string])[] {
    return [...ShellKeys.declarable(platform), ...ShellKeys.list(platform), ...ShellKeys.pageFirst(platform)];
  }

  public partFirstKeys(platform: string): readonly KeyChord[] {
    return ShellKeys.declarable(platform).map(t => t[0]);
  }

  public pageFirstKeys(platform: string): readonly KeyChord[] {
    return ShellKeys.pageFirst(platform).map(t => t[0]);
  }

  private openSettings(commandArguments: JsonValue): void {
    const reader = JsonReader.fromValue(commandArguments ?? {});
    const page = reader.readOptionalString(Resources.pageArgument);
    if (Object.isUndefined(page))
      this.layout.openDocument(ShellDocuments.settingsTab);
    else
      this.settingsPages.open(page, reader.readOptionalString(Resources.settingArgument));
  }

  private tabCommand(name: string, title: string, icon: string, run: (target: TabTarget) => void, isEnabled: (target: TabTarget) => boolean,
    isApplicable: (target: TabTarget) => boolean = ShellCommandsService.always): CommandContribution {
    const holds = (commandArguments: JsonValue, rule: (target: TabTarget) => boolean): boolean => {
      const target = this.targetOf(commandArguments);
      return !Object.isNull(target) && rule(target);
    };
    return new CommandContribution(name, title, icon, null,
      commandArguments => this.done(() => {
        const target = this.targetOf(commandArguments);
        if (!Object.isNull(target) && isEnabled(target))
          run(target);
      }),
      commandArguments => holds(commandArguments, isEnabled), null,
      commandArguments => holds(commandArguments, isApplicable));
  }

  private argumentCommand(name: string, title: string, icon: string | null, runAsync: (commandArguments: JsonValue) => Promise<JsonValue>,
    isEnabled: (commandArguments: JsonValue) => boolean, isChecked: ((commandArguments: JsonValue) => boolean) | null = null,
    isApplicable: (commandArguments: JsonValue) => boolean = ShellCommandsService.always): CommandContribution {
    return new CommandContribution(name, title, icon, null, runAsync, isEnabled, isChecked, isApplicable, true);
  }

  private static always(): boolean {
    return true;
  }

  private moveOf(commandArguments: JsonValue): TabMove | null {
    const target = this.targetOf(commandArguments);
    if (Object.isNull(target) || Object.isNull(commandArguments))
      return null;
    const reader = JsonReader.fromValue(commandArguments);
    const group = reader.hasField(Resources.groupArgument) ? this.layout.available().group(reader.readInteger(Resources.groupArgument)) : null;
    return Object.isNull(group) || !this.layout.available().takes(target.tab, group) || group.has(target.tab) ? null : new TabMove(target, group);
  }

  private targetOf(commandArguments: JsonValue): TabTarget | null {
    const layout = this.layout.available();
    const key = this.tabKeyOf(commandArguments);
    const tab = Object.isUndefined(key) ? this.layout.currentGroup().active : layout.groups.flatMap(t => t.tabs).find(t => t.key === key) ?? null;
    const group = Object.isNull(tab) ? null : layout.groupOf(tab);
    return Object.isNull(tab) || Object.isNull(group) ? null : new TabTarget(tab, group, layout.canSplit(tab, group.id));
  }

  private shownTabOf(commandArguments: JsonValue): Tab | null {
    const key = this.tabKeyOf(commandArguments);
    const tab = Object.isUndefined(key) ? null : TabKey.parse(key);
    return !Object.isNull(tab) && this.viewDialogs.canShow(tab) ? tab : null;
  }

  private async showInDialogAsync(commandArguments: JsonValue): Promise<JsonValue> {
    const tab = this.shownTabOf(commandArguments);
    if (!Object.isNull(tab))
      await this.viewDialogs.showAsync(tab);
    return null;
  }

  private toolbarOf(commandArguments: JsonValue): string | null {
    const name = Object.isNull(commandArguments) ? undefined : JsonReader.fromValue(commandArguments).readOptionalString(Resources.toolbarArgument);
    return !Object.isUndefined(name) && this.toolbars.isKnown(name) ? name : null;
  }

  private viewOf(commandArguments: JsonValue): ViewTab | null {
    const name = ShellCommandsService.textOf(commandArguments, Resources.viewArgument);
    return !Object.isNull(name) && this.layout.registry().hasView(name) && !this.layout.registry().view(name).hasInstances ? new ViewTab(name) : null;
  }

  private toggleView(tab: ViewTab): void {
    if (this.layout.layout().isOpen(tab)) {
      this.layout.close(tab);
      return;
    }
    this.instances.reveal(tab);
  }

  private focusGrip(name: string, bandId: string | null): void {
    afterNextRender(() => {
      const scope = this.bandScope(bandId);
      (Object.isNull(scope) ? this.searchField() : [...scope.querySelectorAll<HTMLElement>(Resources.toolbarSelector)]
        .find(t => t.dataset[Resources.toolbarData] === name)?.querySelector<HTMLElement>(Resources.toolbarGripSelector))?.focus();
    }, { injector: this.environment });
  }

  private bandIdOf(commandArguments: JsonValue): string | null {
    return JsonReader.fromValue(commandArguments).readOptionalString(Resources.toolbarBandIdArgument) ?? null;
  }

  private bandScope(bandId: string | null): ParentNode | null {
    return Object.isNull(bandId) ? this.document : this.document.querySelector(Resources.formatToolbarBandSelector(bandId));
  }

  private gripsOf(bandId: string | null): readonly HTMLElement[] {
    const scope = this.bandScope(bandId);
    return Object.isNull(scope) ? [] : [...scope.querySelectorAll<HTMLElement>(Resources.toolbarGripSelector)];
  }

  private searchField(): HTMLElement | null {
    return this.document.querySelector<HTMLElement>(Resources.searchFieldSelector);
  }

  private focusAfterHide(index: number, bandId: string | null): void {
    afterNextRender(() => {
      const grips = this.gripsOf(bandId);
      (grips[index] ?? grips.at(-1) ?? this.searchField())?.focus();
    }, { injector: this.environment });
  }

  private focusToolbars(): void {
    this.document.querySelector<HTMLElement>(Resources.toolbarItemSelector)?.focus();
  }

  private groupOf(commandArguments: JsonValue): number | null {
    return Object.isUndefined(this.tabKeyOf(commandArguments)) ? this.layout.currentGroup().id : this.targetOf(commandArguments)?.group.id ?? null;
  }

  private dockOf(commandArguments: JsonValue): DockSide | null {
    const named = Object.isNull(commandArguments) ? undefined : JsonReader.fromValue(commandArguments).readOptionalString(Resources.dockArgument);
    if (!Object.isUndefined(named))
      return Object.values(DockSide).find(t => t === named) ?? null;
    const group = this.groupOf(commandArguments);
    return Object.isNull(group) ? null : this.layout.layout().sideOf(group);
  }

  private toggleDock(side: DockSide): void {
    const autoHide = this.environment.get(AutoHideService);
    autoHide.toggle(side);
    const layout = this.layout.layout();
    const group = layout.groups.find(t => layout.sideOf(t.id) === side);
    if (this.layout.geometry().isOver(side) && !autoHide.leaving().has(side) && !Object.isNullOrUndefined(group?.active))
      this.tabFocus.focusContent(group.active);
  }

  private maximizableDockOf(commandArguments: JsonValue): DockSide | null {
    const side = this.dockOf(commandArguments);
    return !Object.isNull(side) && this.layout.layout().dock(side).isExpanded && !this.layout.geometry().closedSides.has(side) ? side : null;
  }

  private tabKeyOf(commandArguments: JsonValue): string | undefined {
    return Object.isNull(commandArguments) ? undefined : JsonReader.fromValue(commandArguments).readOptionalString(Resources.tabArgument);
  }

  private neighborOf(target: TabTarget, step: number): readonly TabGroup[] {
    const groups = this.layout.available().groups.filter(t => this.layout.available().takes(target.tab, t));
    const next = (groups.findIndex(t => t.id === target.group.id) + step + groups.length) % groups.length;
    return groups.length < 2 ? [] : groups.slice(next, next + 1);
  }

  private moveToGroup(target: TabTarget, step: number): void {
    for (const group of this.neighborOf(target, step))
      this.place(target.tab, new TabDropTarget(group.id, group.tabs.length));
  }

  private focusable(): readonly FocusableGroup[] {
    return this.layout.geometry().frames.flatMap(t => Object.isNull(t.group.active) ? [] : [new FocusableGroup(t.group, t.group.active)]);
  }

  private focusGroup(step: number): void {
    const groups = this.focusable();
    const next = (groups.findIndex(t => t.group.id === this.layout.currentGroup().id) + step + groups.length) % groups.length;
    for (const focusable of groups.slice(next, next + 1)) {
      this.layout.focusGroup(focusable.group.id);
      this.tabFocus.focus(focusable.tab);
    }
  }

  private close(target: TabTarget): void {
    const focus = this.closingFocus();
    this.checks.close([target.tab], () => this.focusAfterClose(target, focus));
  }

  private closeAll(target: TabTarget): void {
    const focus = this.closingFocus();
    this.checks.close(target.group.tabs, () => this.focusAfterClose(target, focus));
  }

  private closingFocus(): ClosingFocus {
    const active = this.document.activeElement;
    return new ClosingFocus(this.regions.indexOf(active), !Object.isNull(active?.closest(Resources.tabContentSelector) ?? null));
  }

  private focusAfterClose(target: TabTarget, focus: ClosingFocus): void {
    const next = this.layout.activeAfterClose(target.group.id);
    if (Object.isNull(next)) {
      afterNextRender(() => this.focusRegionIfLost(focus.region), { injector: this.environment });
      return;
    }
    this.tabFocus.focusPage(next);
    if (focus.isInPage)
      this.tabFocus.focusContent(next);
  }

  private focusRegionIfLost(region: number): void {
    const active = this.document.activeElement;
    if ((Object.isNull(active) || active === this.document.body) && Object.isNull(this.environment.get(WindowPartHostService).placeholder()))
      this.regions.focusAt(region);
  }

  private show(target: TabTarget, step: number): void {
    const count = target.group.tabs.length;
    const index = (target.index + step + count) % count;
    for (const tab of target.group.tabs.slice(index, index + 1)) {
      this.layout.activate(tab);
      this.tabFocus.focusPage(tab);
    }
  }

  private closeKeeping(tabs: readonly Tab[], kept: Tab): void {
    this.checks.close(tabs, () => this.tabFocus.focusPage(kept));
  }

  private place(tab: Tab, target: TabDropTarget | SplitDropTarget | SideDropTarget): void {
    this.layout.place(tab, target);
    this.tabFocus.focus(tab);
  }

  private async replaceMisspellingAsync(commandArguments: JsonValue): Promise<JsonValue> {
    const text = ShellCommandsService.textOf(commandArguments, Resources.textArgument);
    if (!Object.isNull(text) && await this.edits.restoreAsync())
      await this.bridge.replaceMisspellingAsync(text);
    return null;
  }

  private async addToDictionaryAsync(commandArguments: JsonValue): Promise<JsonValue> {
    const word = ShellCommandsService.textOf(commandArguments, Resources.wordArgument);
    if (!Object.isNull(word))
      await this.bridge.addToDictionaryAsync(word);
    await this.edits.restoreAsync();
    return null;
  }

  private canEdit(action: EditAction): boolean {
    return action === EditAction.Undo && this.undo.takesUndo() ? this.undo.canUndo() : this.edits.canRun(action);
  }

  private async editAsync(action: EditAction): Promise<JsonValue> {
    if (action === EditAction.Undo && this.undo.takesUndo()) {
      await this.undo.undoAsync();
      return null;
    }
    if (action === EditAction.Copy && this.edits.hasPageSelection()) {
      if (!this.edits.copyInLayer())
        await this.bridge.editAsync(action);
      return null;
    }
    const selection = action === EditAction.Copy ? this.edits.readSelection() : null;
    if (!Object.isNull(selection))
      await this.copySelectionAsync(selection);
    else if (this.edits.canRun(action) && await this.edits.restoreAsync())
      await this.bridge.editAsync(action);
    return null;
  }

  private async copyAsMarkdownAsync(): Promise<JsonValue> {
    const markdown = this.edits.pageSelection?.readMarkdown() ?? String.empty;
    if (markdown.length > 0)
      await this.writeSelectionAsync(markdown);
    return null;
  }

  private async copySelectionAsync(selection: string): Promise<void> {
    await this.edits.restoreAsync();
    await this.writeSelectionAsync(selection);
  }

  private async writeSelectionAsync(selection: string): Promise<void> {
    try {
      if (!await this.bridge.writeTextAsync(selection))
        this.bridge.logError(null, Resources.selectionCopyRefused);
    }
    catch (error) {
      this.bridge.logError(null, Resources.formatSelectionNotCopied(error instanceof Error ? error.message : String(error)));
    }
  }

  private async resetLayoutAsync(): Promise<JsonValue> {
    const closingService = this.environment.get(ClosingService);
    const saved: Tab[] = [];
    let closing = this.layout.closedByReset();
    for (let pass = 0; closing.length > 0; pass++) {
      const owners = this.environment.get(WindowPartHostService).ownersOf(closing);
      if (pass === Resources.resetSavePasses) {
        closingService.reportSaveFailed(owners, t => Resources.formatPartSaveFailedBeforeReset(t), Resources.resetSaveKeptOpeningViews);
        return null;
      }
      if (!await closingService.saveModulesAsync(owners, t => Resources.formatPartSaveFailedBeforeReset(t)))
        return null;
      saved.push(...closing);
      closing = this.layout.closedByReset().filter(t => !saved.some(u => u.equals(t)));
    }
    this.layout.reset();
    return null;
  }

  private done(action: () => void): Promise<JsonValue> {
    action();
    return Promise.resolve(null);
  }

  private opensInApp(commandArguments: JsonValue): boolean {
    return this.links.hasInAppBrowser && !Object.isNull(ShellCommandsService.webUrlOf(commandArguments));
  }

  private async openLinkAsync(commandArguments: JsonValue, place: LinkPlace): Promise<JsonValue> {
    const url = ShellCommandsService.webUrlOf(commandArguments);
    if (!Object.isNull(url))
      await this.links.openAsync(url, { place });
    return null;
  }

  private static webUrlOf(commandArguments: JsonValue): string | null {
    const url = ShellCommandsService.textOf(commandArguments, Resources.urlArgument);
    const link = Object.isNull(url) ? null : LinkPolicy.findAllowed(url);
    return !Object.isNull(link) && LinkService.isWeb(link) ? link : null;
  }

  private static namesBackup(commandArguments: JsonValue): boolean {
    return !Object.isNull(ShellCommandsService.textOf(commandArguments, Resources.moduleArgument))
      && !Object.isNull(ShellCommandsService.textOf(commandArguments, Resources.backupMadeAtArgument));
  }

  private static textOf(commandArguments: JsonValue, name: string): string | null {
    const text = Object.isNull(commandArguments) ? undefined : JsonReader.fromValue(commandArguments).readOptionalString(name);
    return Object.isUndefined(text) || text.length === 0 ? null : text;
  }
}
