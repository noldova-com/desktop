/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { FileGrantsEnded, ShellMethods, WindowAction } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { MicrophoneEnd } from "../enums/microphone-end.js";
import type { IIpcEvent } from "../interfaces/i-ipc-event.js";
import type { IIpcHost } from "../interfaces/i-ipc-host.js";
import type { IIpcOwners } from "../interfaces/i-ipc-owners.js";
import type { StorageEntry } from "../models/storage-entry.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import type { FileOriginStorage } from "./file-origin-storage.js";
import type { MicrophoneControl } from "./microphone-control.js";
import type { OpenWindow } from "./open-window.js";

export class IpcRouter {
  private readonly ipc: IIpcHost;
  private readonly windows: WindowRegistry;
  private readonly owners: IIpcOwners;

  public constructor(ipc: IIpcHost, windows: WindowRegistry, owners: IIpcOwners) {
    this.ipc = ipc;
    this.windows = windows;
    this.owners = owners;
  }

  public listen(): void {
    const ipc = this.ipc;
    const owners = this.owners;
    ipc.on(Resources.readyChannel, (event, appearance) => owners.appearance.show(this.findTrusted(event), appearance));
    ipc.on(Resources.appearanceChannel, (event, appearance) => owners.appearance.repaint(this.findTrusted(event), appearance));
    ipc.on(Resources.keepAppearanceChannel, (event, preferences) => owners.appearance.keep(this.findTrusted(event), preferences));
    ipc.handle(Resources.readSpellingChannel, event => Object.isNull(this.findTrusted(event)) ? null : owners.spelling.toJson());
    ipc.handle(Resources.readTrayAvailableChannel, event => Object.isNull(this.findTrusted(event)) ? null : owners.trayHosts.isAvailable);
    ipc.handle(Resources.readNotificationsBlockedChannel, event => Object.isNull(this.findTrusted(event)) ? null : owners.notificationBlock.checkAsync());
    ipc.handle(Resources.openNotificationSettingsChannel,
      event => Object.isNull(this.findTrusted(event)) ? false : owners.notificationBlock.openSettingsAsync());
    ipc.handle(Resources.readFullScreenChannel, event => this.findTrusted(event)?.window.isFullScreen() ?? null);
    ipc.handle(Resources.readMaximizedChannel, event => this.findTrusted(event)?.window.isMaximized() ?? null);
    ipc.handle(Resources.readInFrontChannel, event => this.findTrusted(event)?.isInFront ?? null);
    ipc.handle(Resources.windowActionChannel, (event, action) => this.actOnWindow(event, action));
    ipc.handle(Resources.readOtherWindowsChannel, event => owners.tabMoves.readWindows(this.findTrusted(event)));
    ipc.handle(Resources.moveWindowChannel, (event, x, y) => owners.tabMoves.moveWindow(this.findTrusted(event), x, y));
    ipc.handle(Resources.dragTabsChannel, (event, point) => owners.tabMoves.drag(this.findTrusted(event), point));
    ipc.handle(Resources.moveTabsChannel, (event, move) => owners.tabMoves.moveAsync(this.findTrusted(event), move));
    ipc.handle(Resources.tabsArrivedClaimChannel, (event, id) => owners.tabMoves.claimAsync(this.findTrusted(event), id));
    ipc.handle(Resources.tabsArrivedAnswerChannel, (event, id, layout) => owners.tabMoves.answerAsync(this.findTrusted(event), id, layout));
    ipc.handle(Resources.takeCommandChannel, event => this.takeCommand(event));
    ipc.handle(Resources.browserDefaultsChannel, (event, moduleId, ask) => {
      const open = this.findTrusted(event);
      return Object.isNull(open) || !Object.isString(moduleId) || !Object.isBoolean(ask) ? null : owners.browserDefaults(open, moduleId, ask);
    });
    ipc.handle(Resources.takeBrowserLinksChannel, (event, moduleId) => {
      const open = this.findTrusted(event);
      return Object.isNull(open) || !Object.isString(moduleId) ? [] : owners.takeBrowserLinks(open, moduleId);
    });
    ipc.handle(Resources.takeOpenPathChannel, (event, hasOpener) => this.takeOpenPath(event, hasOpener));
    ipc.on(Resources.spellingChannel, (event, isChecking, languages) => owners.controls.keepSpelling(this.findTrusted(event), isChecking, languages));
    ipc.handle(Resources.replaceMisspellingChannel, (event, text) => owners.controls.replaceMisspelling(this.findTrusted(event), text));
    ipc.handle(Resources.addToDictionaryChannel, (event, word) => owners.controls.addToDictionary(this.findTrusted(event), word));
    ipc.on(Resources.menuBarChannel, (event, menuBar) => owners.controls.showMenuBar(this.findTrusted(event), event.sender.id, menuBar));
    ipc.on(Resources.appShortcutsChannel, (event, shortcuts) => this.receiveAppShortcuts(event, shortcuts));
    ipc.handle(Resources.closeAnswerChannel, (event, requestId, isSaved, failures) => this.findTrusted(event)?.coordinator.answer(requestId, isSaved, failures) ?? false);
    ipc.handle(Resources.closeHoldChannel, (event, requestId) => this.findTrusted(event)?.coordinator.hold(requestId) ?? false);
    ipc.handle(Resources.setUnsavedTextChannel, (event, value, drafts) => this.findTrusted(event)?.coordinator.setUnsavedText(value, drafts) ?? false);
    ipc.handle(Resources.keepTextsChannel, (event, texts, isComplete, drafts) => owners.keptTexts.keepAsync(this.findTrusted(event), texts, isComplete, drafts));
    ipc.handle(Resources.readKeptTextsChannel, (event, moduleId) => owners.keptTexts.readAsync(this.findTrusted(event), moduleId));
    ipc.handle(Resources.forgetKeptTextChannel, (event, moduleId, key) => owners.keptTexts.forgetAsync(this.findTrusted(event), moduleId, key));
    ipc.handle(Resources.updateSaveAnswerChannel, (event, requestId, problems) => this.findTrusted(event)?.updateSaves.answer(requestId, problems) ?? false);
    ipc.handle(Resources.takeSwitchTurnChannel, event => owners.inputHold.takeTurnAsync(this.findTrusted(event)));
    ipc.handle(Resources.startTurnOffChannel, (event, moduleIds) => owners.inputHold.startTurnOff(this.findTrusted(event), moduleIds));
    ipc.handle(Resources.saveModulesChannel, event => owners.inputHold.saveAsync(this.findTrusted(event)));
    ipc.handle(Resources.commitSwitchChannel, event => owners.inputHold.commit(this.findTrusted(event)));
    ipc.handle(Resources.endSwitchTurnChannel, (event, isWritten) => owners.inputHold.endTurnAsync(this.findTrusted(event), isWritten));
    ipc.on(Resources.noteSwitchAppliedChannel, (event, turn) => owners.inputHold.noteApplied(this.findTrusted(event), turn));
    ipc.handle(Resources.readInputHoldChannel, event => owners.inputHold.read(this.findTrusted(event)));
    ipc.on(Resources.noteLateTextChannel, event => owners.inputHold.noteLateText(this.findTrusted(event)));
    ipc.on(Resources.showTurnOffChannel, event => owners.inputHold.showAsker(this.findTrusted(event)));
    ipc.handle(Resources.quitAnswerChannel, (event, choice, number) => this.answerQuit(event, choice, number));
    ipc.on(Resources.quitShownChannel, event => this.findTrusted(event)?.markQuestionShown());
    ipc.on(Resources.moduleLogChannel, (event, moduleId, message) => owners.textLog.writeModuleLog(this.findTrusted(event), moduleId, message));
    ipc.on(Resources.windowErrorChannel, (event, moduleId, text) => owners.textLog.writeWindowError(this.findTrusted(event), moduleId, text));
    ipc.on(Resources.startupPhaseChannel, (event, phase, at) => owners.textLog.writeStartupPhase(this.findTrusted(event), phase, at));
    ipc.handle(Resources.readStartupChannel, event => Object.isNull(this.findTrusted(event)) ? null : owners.startup.current.toJson());
    ipc.handle(Resources.startupActionChannel, (event, action) => Object.isNull(this.findTrusted(event)) ? false : owners.startup.actAsync(action));
    ipc.handle(Resources.readLayoutChannel, event => owners.layout.readAsync(event));
    ipc.on(Resources.fileOriginStorageChannel, event => void this.answerFileOriginStorageAsync(event, owners.fileOriginStorage));
    ipc.on(Resources.windowStorageKeptChannel, event => this.keepWindowStorage(event));
    ipc.on(Resources.pageChannel, (event, page) => this.answerPage(event, page));
    ipc.handle(Resources.requestChannel, (event, method, payload, page, id) => owners.requests.requestAsync(event, method, payload, page, id));
    ipc.on(Resources.cancelRequestChannel, (event, page, id) => owners.requests.cancel(event, page, id));
    ipc.handle(Resources.writeLayoutChannel, (event, layout, otherwise, move) => Object.isUndefined(otherwise) ? owners.layout.writeAsync(event, layout)
      : owners.layout.writeByDecisionAsync(event, owners.tabMoves.decisionOf(this.findTrusted(event), move), layout, otherwise));
    ipc.handle(Resources.readBuildChannel, event => Object.isNull(this.findTrusted(event)) ? null : RuntimeBuild.identity.toJson());
    ipc.handle(Resources.copyTextChannel, (event, text) => owners.clipboard.copyTextFrom(this.findTrusted(event), text));
    ipc.handle(Resources.copyImageChannel, (event, bytes) => owners.clipboard.copyImageAsync(this.findTrusted(event), bytes));
    ipc.handle(Resources.openLogFolderChannel, event => Object.isNull(this.findTrusted(event)) ? false : owners.shellOpener.openLogFolderAsync());
    ipc.handle(Resources.openBackupsFolderChannel, event => Object.isNull(this.findTrusted(event)) ? false : owners.shellOpener.openBackupsFolderAsync());
    ipc.handle(Resources.openLicensesChannel, event => Object.isNull(this.findTrusted(event)) ? false : owners.shellOpener.openLicensesAsync());
    ipc.handle(Resources.copyDetailsChannel, (event, text) => owners.clipboard.copyDetailsFrom(this.findTrusted(event), text));
    ipc.handle(Resources.openLinkChannel, (event, url) => owners.shellOpener.openLinkAsync(this.findTrusted(event), url));
    ipc.handle(Resources.showInFolderChannel, (event, file) => owners.shellOpener.showInFolderAsync(this.findTrusted(event), file));
    ipc.handle(Resources.openFileChannel, (event, file) => owners.shellOpener.openFileAsync(this.findTrusted(event), file));
    ipc.handle(Resources.chooseFolderChannel, (event, options) => owners.fileDialogs.chooseFolderAsync(event, options));
    ipc.handle(Resources.chooseFilePathChannel, (event, options) => owners.fileDialogs.chooseFilePathAsync(event, options));
    ipc.handle(Resources.saveFileChannel, (event, name, bytes) => owners.fileDialogs.saveFileAsync(event, name, bytes));
    ipc.handle(Resources.chooseFilesChannel, (event, module, options, page) => owners.fileDialogs.chooseFilesAsync(event, module, options, page));
    ipc.handle(Resources.grantFilesChannel, (event, module, files, options, page) => owners.fileDialogs.grantFilesAsync(event, module, files, options, page));
    ipc.handle(Resources.installCommandChannel, event => owners.commandInstaller.installAsync(this.findTrusted(event)));
    ipc.handle(Resources.readUpdateChannel, event => Object.isNull(this.findTrusted(event)) ? null : owners.readUpdate().toJson());
    ipc.handle(Resources.updateActionChannel, (event, action) => !Object.isNull(this.findTrusted(event)) && owners.actOnUpdate(action));
    ipc.handle(Resources.editChannel, (event, action) => owners.controls.edit(this.findTrusted(event), action));
    ipc.on(Resources.layerPlaceChannel, (event, name, place) => {
      const open = this.findTrusted(event);
      if (!Object.isNull(open))
        owners.placeLayer(open, name, place);
    });
    ipc.handle(Resources.readMicrophoneChannel, event => {
      const open = this.findTrusted(event);
      return Object.isNull(open) ? null : owners.microphone?.readState(open) ?? null;
    });
    if (!Object.isNull(owners.microphone))
      this.listenToMicrophone(owners.microphone);
    this.listenToWebViews();
  }

  private listenToMicrophone(microphone: MicrophoneControl): void {
    this.ipc.on(Resources.microphonePlaceChannel, (event, place) => {
      const open = this.findTrusted(event);
      if (!Object.isNull(open))
        microphone.tellPlace(open, place);
    });
    this.ipc.on(Resources.microphoneStopChannel, event => {
      if (!Object.isNull(this.findTrusted(event)))
        microphone.end(MicrophoneEnd.Stopped);
    });
  }

  private listenToWebViews(): void {
    const ipc = this.ipc;
    const views = this.owners.webViews;
    const downloads = this.owners.webViewDownloads;
    ipc.handle(Resources.webViewOpenChannel, (event, module, pane, profileKey, name, downloads, history, allowInspect) =>
      this.onWebView(event, null, t => views.openAsync(t, module, pane, profileKey, name, downloads, history, allowInspect)));
    ipc.handle(Resources.webViewAttachChannel, (event, module, view, contentsId) => this.onWebView(event, null, t => views.attachAsync(t, module, view, contentsId)));
    ipc.handle(Resources.webViewNavigateChannel, (event, module, view, url, isOpening, countsAsPress, keepsAsking, opensLocal, pageOrigin, form, isTyped, linkPress) =>
      this.onWebView(event, null, t => views.navigateAsync(t, module, view, url, isOpening, countsAsPress, keepsAsking, opensLocal, pageOrigin, form, isTyped, linkPress)));
    ipc.handle(Resources.chooseBrowserFileChannel, (event, module, view) =>
      this.findTrusted(event)?.window.isFocused() === true ? views.chooseBrowserFileAsync(event.sender.id, module, view, () => this.owners.fileDialogs.explainRefusedPageAsync(event.sender.id)) : null);
    ipc.handle(Resources.webViewActChannel, (event, module, view, action) => this.onWebView(event, null, t => views.actAsync(t, module, view, action)));
    ipc.handle(Resources.webViewMenuActChannel, (event, module, view, number, action, suggestion) =>
      this.onWebView(event, false, t => views.actOnMenuAsync(t, module, view, number, action, suggestion)));
    ipc.handle(Resources.webViewMenuLeaveChannel, (event, module, view, number) => this.onWebView(event, false, t => views.leaveMenuAsync(t, module, view, number)));
    ipc.handle(Resources.developerToolsOpenChannel, (event, module, view, dock) => this.onWebView(event, false, t => views.openDeveloperToolsAsync(t, module, view, dock)));
    ipc.handle(Resources.developerToolsCloseChannel, (event, module, view) => this.onWebView(event, false, t => views.closeDeveloperTools(t, module, view)));
    ipc.handle(Resources.webViewPasteChannel, (event, module, view) => this.onWebView(event, false, t => views.paste(t, module, view)));
    ipc.handle(Resources.developerToolsPlaceChannel, (event, module, view, place, isAway) =>
      this.onWebView(event, false, t => views.placeDeveloperTools(t, module, view, place, isAway)));
    ipc.handle(Resources.developerToolsPartChannel, (event, module, view, part) => this.onWebView(event, false, t => views.showDeveloperToolsPartAsync(t, module, view, part)));
    ipc.handle(Resources.developerToolsPictureChannel, (event, module, view) => this.onWebView(event, null, t => views.captureDeveloperToolsAsync(t, module, view)));
    ipc.on(Resources.developerToolsShareChannel, (event, dock, share) => this.onWebView(event, undefined, () => views.keepDeveloperToolsShare(dock, share)));
    ipc.on(Resources.developerToolsLookChannel, (event, look) => this.onWebView(event, false, t => views.setDeveloperToolsLook(t, look)));
    ipc.handle(Resources.webViewZoomChannel, (event, module, view, change) => this.onWebView(event, null, t => views.zoom(t, module, view, change)));
    ipc.handle(Resources.webViewFindChannel, (event, module, view, request) => this.onWebView(event, null, t => views.findAsync(t, module, view, request)));
    ipc.handle(Resources.webViewDownloadsChannel, (event, module) => this.onWebView(event, null, t => downloads.list(t, module)));
    ipc.handle(Resources.webViewDownloadActChannel, (event, module, id, action) =>
      this.onWebView(event, false, t => downloads.actAsync(t, module, id, action)));
    ipc.handle(Resources.webViewDownloadsSetChannel, (event, module, view, choice) => this.onWebView(event, false, t => views.setDownloads(t, module, view, choice)));
    ipc.handle(Resources.webViewPermissionAnswerChannel, (event, module, view, question, answer) =>
      this.onWebView(event, false, t => views.answerPermission(t, module, view, question, answer)));
    ipc.handle(Resources.webViewSecurityKeyAnswerChannel, (event, module, view, request, account) =>
      this.onWebView(event, false, t => views.answerSecurityKey(t, module, view, request, account)));
    ipc.handle(Resources.webViewPermissionsChannel, (event, module, profileKey) => this.onWebView(event, null, () => views.readPermissionsAsync(module, profileKey)));
    ipc.handle(Resources.webViewPermissionSetChannel, (event, module, profileKey, choice) => this.onWebView(event, false, () => views.setPermissionAsync(module, profileKey, choice)));
    ipc.handle(Resources.webViewAppLinkAnswerChannel, (event, module, view, question, isOpened) =>
      this.onWebView(event, false, t => views.answerAppLinkAsync(t, module, view, question, isOpened)));
    ipc.handle(Resources.webViewMuteChannel, (event, module, view, isMuted) => this.onWebView(event, false, t => views.mute(t, module, view, isMuted)));
    ipc.handle(Resources.webViewUntrustedOpenChannel, (event, module, view, question) => this.onWebView(event, false, t => views.openUntrusted(t, module, view, question)));
    ipc.handle(Resources.webViewSignInAnswerChannel, (event, module, view, question, name, password) =>
      this.onWebView(event, false, t => views.answerSignIn(t, module, view, question, name, password)));
    ipc.handle(Resources.webViewPermissionsClearChannel, (event, module, profileKey, origin) =>
      this.onWebView(event, false, () => views.clearPermissionsAsync(module, profileKey, origin)));
    ipc.on(Resources.webViewCloseChannel, (event, module, view, keepsSession) => this.onWebView(event, false, t => views.close(t, module, view, keepsSession)));
    ipc.handle(Resources.webViewPageCheckChannel, (event, module, view, isLast) => this.onWebView(event, false, t => views.checkPage(t, module, view, isLast)));
    ipc.handle(Resources.webViewSleepChannel, (event, module, view, isOnlyAsked) => this.onWebView(event, null, t => views.sleepAsync(t, module, view, isOnlyAsked)));
    ipc.handle(Resources.webViewMoveLossesChannel, (event, module, view) => this.onWebView(event, null, t => views.findMoveLossesAsync(t, module, view)));
    ipc.handle(Resources.activeDownloadsChannel, event => this.onWebView(event, false, t => downloads.hasActive(t)));
    ipc.on(Resources.webViewPanesChannel, (event, panes) => this.onWebView(event, false, t => views.keepPanes(t, panes)));
    ipc.on(Resources.webViewKeepChannel, (event, kept) => {
      if (Object.isNull(this.findTrusted(event)))
        event.returnValue = false;
      else
        void views.keepAsync(event.sender.id, kept).then(t => {
          event.returnValue = t;
        });
    });
    ipc.on(Resources.webViewExpectChannel, (event, module, view) => {
      event.returnValue = this.onWebView(event, false, t => views.expect(t, module, view));
    });
    ipc.on(Resources.webViewFocusReleaseChannel, (event, module, view) => this.onWebView(event, false, t => views.releaseFocus(t, module, view)));
    ipc.on(Resources.webViewPressChannel, (event, module, view, press) => this.onWebView(event, false, t => views.press(t, module, view, press)));
    ipc.on(Resources.webViewBoxChannel, (event, module, view, answer) => this.onWebView(event, false, t => views.answerBox(t, module, view, answer)));
    ipc.on(Resources.webViewDismissalChannel, (event, module, view, watch) => this.onWebView(event, false, t => views.watchDismissal(t, module, view, watch)));
    ipc.on(Resources.webViewLinkChannel, (event, module, view, isWatched) => this.onWebView(event, false, t => views.watchLink(t, module, view, isWatched)));
    ipc.on(Resources.webViewShownChannel, (event, module, view, isShown) => this.onWebView(event, false, t => views.setShown(t, module, view, isShown)));
    ipc.on(Resources.webViewSelectedChannel, (event, module, view, isSelected) => this.onWebView(event, false, t => views.setSelected(t, module, view, isSelected)));
    ipc.on(Resources.webViewShortcutsChannel, (event, keys) => this.onWebView(event, false, t => views.setShortcuts(t, keys)));
    ipc.on(Resources.webViewShortcutAnswerChannel, (event, press, hasRun) => this.onWebView(event, false, t => views.answerShortcut(t, press, hasRun)));
  }

  private onWebView(event: IIpcEvent, refused: unknown, run: (windowId: number) => unknown): unknown {
    return Object.isNull(this.findTrusted(event)) ? refused : run(event.sender.id);
  }

  private receiveAppShortcuts(event: IIpcEvent, shortcuts: unknown): void {
    if (!Object.isNull(this.findTrusted(event)))
      this.owners.surface.receiveShortcuts(event.sender.id, shortcuts);
  }

  private actOnWindow(event: IIpcEvent, action: unknown): boolean {
    const open = this.findTrusted(event);
    if (action === WindowAction.NewWindow)
      return !Object.isNull(open) && this.owners.openWindowFrom(open);
    if (action !== WindowAction.Quit)
      return this.owners.controls.actOnWindow(open, action);
    if (Object.isNull(open))
      return false;
    this.owners.quit();
    return true;
  }

  private takeCommand(event: IIpcEvent): JsonObject | null {
    const open = this.findTrusted(event);
    const command = Object.isNull(open) ? null : open.takeCommand();
    return Object.isNull(command) ? null : command.toJson();
  }

  private takeOpenPath(event: IIpcEvent, hasOpener: unknown): string | null {
    const open = this.findTrusted(event);
    return Object.isNull(open) ? null : this.owners.takeOpenPath(open, hasOpener);
  }

  private answerQuit(event: IIpcEvent, choice: unknown, number: unknown): boolean {
    const open = this.findTrusted(event);
    return !Object.isNull(open) && this.owners.answerQuit(open, choice, number);
  }

  private async answerFileOriginStorageAsync(event: IIpcEvent, storage: FileOriginStorage): Promise<void> {
    let entries: readonly StorageEntry[] | null = null;
    try {
      if (!Object.isNull(this.findTrusted(event))) {
        void this.owners.windowStorage.checkAsync();
        entries = await storage.readAsync();
      }
    }
    finally {
      event.returnValue = entries;
    }
  }

  private keepWindowStorage(event: IIpcEvent): void {
    if (!Object.isNull(this.findTrusted(event)))
      void this.owners.windowStorage.keepAsync();
  }

  private answerPage(event: IIpcEvent, page: unknown): void {
    let hasStarted = false;
    try {
      hasStarted = this.startPage(event, page);
    }
    finally {
      event.returnValue = hasStarted;
    }
  }

  private startPage(event: IIpcEvent, page: unknown): boolean {
    if (Object.isNull(this.findTrusted(event)) || !Object.isString(page) || page.length === 0)
      return false;
    const contentsId = event.sender.id;
    const ended = this.windows.startPage(contentsId, page);
    if (!Object.isNull(ended))
      void this.owners.runtime.callAsync(ShellMethods.endFileGrants, new FileGrantsEnded(contentsId, ended.serial).toJson());
    return true;
  }

  private findTrusted(event: IIpcEvent): OpenWindow | null {
    return this.windows.findTrusted(event);
  }
}
