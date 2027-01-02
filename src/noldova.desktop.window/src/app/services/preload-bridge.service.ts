/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, inject } from "@angular/core";

import { ClipboardWriter } from "@noldova/ui.components.angular";
import { nameof } from "@noldova/context.core";
import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import {
  AppShortcut, AppShortcutList, CommandRun, type EditAction, FailureCode, FileGrantsDiscard, type IKeyStroke, KeptText, KeyChord, ShellMethods, WebViewAction,
  WebViewDownload, type WebViewDownloadAction, type WebViewDownloadRules, type WebViewDownloads, WebViewEvent, type WebViewHistoryRules, WebViewInfo, type WebViewMenuAction, WebViewNavigation,
  type WebViewPane, type WebViewPermissionAnswer, WebViewSitePermission, WebViewSleepAnswer, type WebViewToolsDock,
  type WindowAction
} from "@noldova/desktop.protocol";

import { CloseRequestKind } from "../enums/close-request-kind.js";
import { FileSaveOutcome } from "../enums/file-save-outcome.js";
import { MicrophoneState } from "../enums/microphone-state.js";
import type { QuitChoice } from "../enums/quit-choice.js";
import type { UpdateAction } from "../enums/update-action.js";
import { WebViewDismissal } from "../enums/web-view-dismissal.js";
import { WebViewInputKind } from "../enums/web-view-input-kind.js";
import { PreloadBridgeException } from "../exceptions/preload-bridge.exception.js";
import { RuntimeDisconnectedException } from "../exceptions/runtime-disconnected.exception.js";
import { RuntimeRequestException } from "../exceptions/runtime-request.exception.js";
import type { IBrowserFile } from "../interfaces/i-browser-file.js";
import type { IBrowserLink } from "../interfaces/i-browser-link.js";
import type { IFileChoiceOptions } from "../interfaces/i-file-choice-options.js";
import type { IFilePathChoiceOptions } from "../interfaces/i-file-path-choice-options.js";
import type { IFolderChoiceOptions } from "../interfaces/i-folder-choice-options.js";
import type { IFileGrantOptions } from "../interfaces/i-file-grant-options.js";
import type { IHistoryPress } from "../interfaces/i-history-press.js";
import type { IOpenedWebView } from "../interfaces/i-opened-web-view.js";
import type { IPreloadBridge } from "../interfaces/i-preload-bridge.js";
import type { IWebViewDismissed } from "../interfaces/i-web-view-dismissed.js";
import type { IWebViewFound } from "../interfaces/i-web-view-found.js";
import type { IWebViewLink } from "../interfaces/i-web-view-link.js";
import type { IWebViewPoint } from "../interfaces/i-web-view-point.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import { BrowserAssociations } from "../models/browser-associations.js";
import { BuildInfo } from "../models/build-info.js";
import { ClipboardImage } from "../models/clipboard-image.js";
import type { DeveloperToolsLook } from "../models/developer-tools-look.js";
import { FieldMenuRequest } from "../models/field-menu-request.js";
import { InputHold } from "../models/input-hold.js";
import type { IssuedFileGrants } from "../models/issued-file-grants.js";
import { JsonValueCheck } from "../models/json-value-check.js";
import { OtherWindow } from "../models/other-window.js";
import { PageBox } from "../models/page-box.js";
import { QuitQuestion } from "../models/quit-question.js";
import type { SaveFailure } from "../models/save-failure.js";
import { SpellingOffer } from "../models/spelling-offer.js";
import { StartupState } from "../models/startup-state.js";
import { UpdateState } from "../models/update-state.js";
import { WebViewPageCheck } from "../models/web-view-page-check.js";
import type { WindowAppearance } from "../models/window-appearance.js";
import { WindowPoint } from "../models/window-point.js";
import { WindowSaveFailures } from "../models/window-save-failures.js";
import { Resources } from "../../resources.js";
import { FullScreenExitService } from "./full-screen-exit.service.js";
import { IssuedFileGrantsReader } from "./issued-file-grants.reader.js";

@Injectable({ providedIn: "root" })
export class PreloadBridgeService extends ClipboardWriter {
  private readonly bridge: IPreloadBridge = PreloadBridgeService.find();
  private readonly fullScreen: FullScreenExitService = inject(FullScreenExitService);
  private readonly eventListeners: Set<(name: string, payload: JsonValue) => void> = new Set();
  private readonly namedEventListeners: Map<string, Set<(payload: JsonValue) => void>> = new Map();
  private stopEvents: (() => void) | null = null;
  private nextRequest: number = 1;
  private isCopyingImage: boolean = false;

  public get platform(): string {
    return this.bridge.platform;
  }

  public get processor(): string {
    return this.bridge.processor;
  }

  public get initialAppearance(): unknown {
    return this.bridge.appearance;
  }

  public get isMac(): boolean {
    return this.bridge.platform === Resources.macPlatform;
  }

  public get isManyWindows(): boolean {
    return this.bridge.isManyWindows;
  }

  public get isTimingStartup(): boolean {
    return this.bridge.isTimingStartup;
  }

  public get windowKey(): string {
    return this.bridge.windowKey;
  }

  public get canBeTranslucent(): boolean {
    return this.bridge.canBeTranslucent;
  }

  public get isElevated(): boolean {
    return this.bridge.isElevated;
  }

  public notifyReady(appearance: WindowAppearance): void {
    this.bridge.notifyReady(appearance.toJson());
  }

  public notifyAppearance(appearance: WindowAppearance): void {
    this.bridge.notifyAppearance(appearance.toJson());
  }

  public onCloseRequest(listener: (requestId: string, kind: string) => void): () => void {
    return this.bridge.onCloseRequest((t, u) => {
      if (u !== CloseRequestKind.Save && u !== CloseRequestKind.Keep) {
        this.fullScreen.runOutside(() => listener(t, u));
        return;
      }
      this.fullScreen.leave();
      listener(t, u);
    });
  }

  public answerCloseAsync(requestId: string, isSaved: boolean, failures: readonly SaveFailure[]): Promise<boolean> {
    return this.bridge.answerClose(requestId, isSaved, failures.map(t => ({ title: t.title, text: t.text, isKept: t.isKept })));
  }

  public holdCloseAsync(requestId: string): Promise<boolean> {
    return this.bridge.holdClose(requestId);
  }

  public setUnsavedTextAsync(hasUnsavedText: boolean, drafts: readonly string[]): Promise<boolean> {
    return this.bridge.setUnsavedText(hasUnsavedText, drafts);
  }

  public keepTextsAsync(texts: readonly JsonObject[], isComplete: boolean, drafts: readonly string[]): Promise<boolean> {
    return this.bridge.keepTexts(texts, isComplete, drafts);
  }

  public async readKeptTextsAsync(moduleId: string): Promise<readonly KeptText[]> {
    const texts = await this.bridge.readKeptTexts(moduleId);
    if (!Array.isArray(texts))
      return [];
    const listed: readonly unknown[] = texts;
    return listed.map(t => KeptText.fromJson(t));
  }

  public forgetKeptTextAsync(moduleId: string, key: string): Promise<boolean> {
    return this.bridge.forgetKeptText(moduleId, key);
  }

  public onUpdateSaveRequest(listener: (requestId: string, moduleIds?: readonly string[]) => void): () => void {
    return this.bridge.onUpdateSaveRequest(listener);
  }

  public answerUpdateSaveAsync(requestId: string, problems: readonly string[]): Promise<boolean> {
    return this.bridge.answerUpdateSave(requestId, problems);
  }

  public answerModuleSaveAsync(requestId: string, failures: readonly SaveFailure[]): Promise<boolean> {
    return this.bridge.answerUpdateSave(requestId, failures.map(t => ({ title: t.title, text: t.text, isKept: t.isKept, isSaving: t.isSaving })));
  }

  public takeSwitchTurnAsync(): Promise<boolean> {
    return this.bridge.takeSwitchTurn();
  }

  public startTurnOffAsync(moduleIds: readonly string[]): Promise<boolean> {
    return this.bridge.startTurnOff(moduleIds);
  }

  public async saveModulesElsewhereAsync(): Promise<readonly WindowSaveFailures[]> {
    const windows = await this.bridge.saveModules();
    if (!Array.isArray(windows))
      throw new PreloadBridgeException();
    return windows.map(t => WindowSaveFailures.fromJson(t));
  }

  public commitSwitchAsync(): Promise<boolean> {
    return this.bridge.commitSwitch();
  }

  public endSwitchTurnAsync(isWritten: boolean): Promise<boolean> {
    return this.bridge.endSwitchTurn(isWritten);
  }

  public noteSwitchApplied(turn: number): void {
    this.bridge.noteSwitchApplied(turn);
  }

  public async readInputHoldAsync(): Promise<InputHold> {
    const reader = JsonReader.fromValue(await this.bridge.readInputHold());
    const turn = reader.readValue("turn");
    return new InputHold(reader.readBoolean("isHeld"), reader.readStringArray("moduleIds"), Object.isNumber(turn) ? turn : null);
  }

  public noteLateText(): void {
    this.bridge.noteLateText();
  }

  public showTurnOff(): void {
    this.bridge.showTurnOff();
  }

  public async readStartupAsync(): Promise<StartupState> {
    return StartupState.fromJson(await this.bridge.readStartup());
  }

  public onStartup(listener: (state: StartupState) => void): () => void {
    return this.bridge.onStartup(t => listener(StartupState.fromJson(t)));
  }

  public actOnStartupAsync(action: string): Promise<boolean> {
    return this.bridge.actOnStartup(action);
  }

  public async readLayoutAsync(): Promise<JsonObject | null> {
    const layout = PreloadBridgeService.readAnswer(await this.bridge.readLayout());
    return Object.isNull(layout) ? null : JsonReader.fromValue(layout).toJson();
  }

  public async writeLayoutAsync(layout: JsonObject, otherwise?: JsonObject, move?: string): Promise<void> {
    PreloadBridgeService.readAnswer(await (Object.isUndefined(otherwise) ? this.bridge.writeLayout(layout) : this.bridge.writeLayout(layout, otherwise, move)));
  }

  public requestAsync(method: string, payload: JsonValue, signal?: AbortSignal): Promise<JsonValue> {
    if (signal?.aborted === true)
      return Promise.reject(new RuntimeRequestException(FailureCode.Cancelled, Resources.requestCancelled));
    const id = this.nextRequest++;
    const settled = new AbortController();
    return new Promise<JsonValue>((resolve, reject) => {
      signal?.addEventListener(Resources.abortEvent, () => {
        this.bridge.cancelRequest(id);
        reject(new RuntimeRequestException(FailureCode.Cancelled, Resources.requestCancelled));
      }, { once: true, signal: settled.signal });
      this.readRequestAsync(method, payload, id).then(answer => {
        settled.abort();
        resolve(answer);
      }, (error: unknown) => {
        settled.abort();
        reject(error);
      });
    });
  }

  public onEvent(listener: (name: string, payload: JsonValue) => void): () => void {
    const entry = (name: string, payload: JsonValue): void => listener(name, payload);
    this.eventListeners.add(entry);
    this.listenToEvents();
    return () => this.stopListening(() => this.eventListeners.delete(entry));
  }

  public onNamedEvent(name: string, listener: (payload: JsonValue) => void): () => void {
    const entry = (payload: JsonValue): void => listener(payload);
    const listeners = this.namedEventListeners.get(name) ?? new Set<(payload: JsonValue) => void>();
    this.namedEventListeners.set(name, listeners.add(entry));
    this.listenToEvents();
    return () => this.stopListening(() => {
      listeners.delete(entry);
      if (listeners.size === 0 && this.namedEventListeners.get(name) === listeners)
        this.namedEventListeners.delete(name);
    });
  }

  public editAsync(action: EditAction): Promise<boolean> {
    return this.bridge.edit(action);
  }

  public setMenuBar(menuBar: JsonObject): void {
    this.bridge.setMenuBar(menuBar);
  }

  public onMenuCommand(listener: (id: string) => void): () => void {
    return this.bridge.onMenuCommand(listener);
  }


  public async readBuildAsync(): Promise<BuildInfo> {
    return BuildInfo.fromJson(await this.bridge.readBuild());
  }

  public writeTextAsync(text: string): Promise<boolean> {
    return this.bridge.copyText(text);
  }

  public override async writeImageAsync(bytes: Uint8Array): Promise<boolean> {
    if (this.isCopyingImage)
      return false;
    this.isCopyingImage = true;
    try {
      const image = await ClipboardImage.readAsync(bytes);
      return !Object.isNull(image) && await this.bridge.copyImage(image);
    }
    finally {
      this.isCopyingImage = false;
    }
  }

  public openLogFolderAsync(): Promise<boolean> {
    return this.bridge.openLogFolder();
  }

  public openBackupsFolderAsync(): Promise<boolean> {
    return this.bridge.openBackupsFolder();
  }

  public openLicensesAsync(): Promise<boolean> {
    return this.bridge.openLicenses();
  }

  public copyDetailsAsync(text: string): Promise<boolean> {
    return this.bridge.copyDetails(text);
  }

  public openLinkAsync(url: string): Promise<boolean> {
    return this.bridge.openLink(url);
  }

  public async showInFolderAsync(path: string): Promise<string | null> {
    const refusal = await this.bridge.showInFolder(path);
    return Object.isNull(refusal) || Object.isString(refusal) ? refusal : Resources.fileNotShownWithoutReason;
  }

  public async openFileAsync(path: string): Promise<string | null> {
    const refusal = await this.bridge.openFile(path);
    return Object.isNull(refusal) || Object.isString(refusal) ? refusal : Resources.fileNotShownWithoutReason;
  }

  public async chooseFolderAsync(options: IFolderChoiceOptions): Promise<string | null> {
    const folder = await this.bridge.chooseFolder(Object.isUndefined(options.folder) ? {} : { [Resources.folderField]: options.folder });
    return Object.isString(folder) ? folder : null;
  }

  public async chooseFilePathAsync(options: IFilePathChoiceOptions): Promise<string | null> {
    const path = await this.bridge.chooseFilePath({
      ...Object.isUndefined(options.extensions) ? {} : { [Resources.extensionsField]: [...options.extensions] },
      ...Object.isUndefined(options.folder) ? {} : { [Resources.folderField]: options.folder }
    });
    return Object.isString(path) ? path : null;
  }

  public async saveFileAsync(name: string, bytes: Uint8Array): Promise<FileSaveOutcome> {
    const outcome = await this.bridge.saveFile(name, bytes);
    return Object.values(FileSaveOutcome).find(t => t === outcome) ?? FileSaveOutcome.Failed;
  }

  public async chooseFilesAsync(moduleId: string, options: IFileChoiceOptions): Promise<IssuedFileGrants> {
    return IssuedFileGrantsReader.read(await this.bridge.chooseFiles(moduleId, PreloadBridgeService.grantOptions(options, options.multiple)));
  }

  public async grantFilesAsync(moduleId: string, files: readonly File[], options: IFileGrantOptions): Promise<IssuedFileGrants> {
    return IssuedFileGrantsReader.read(await this.bridge.grantFiles(moduleId, files, PreloadBridgeService.grantOptions(options, undefined)));
  }

  public async discardFileGrantsAsync(grants: readonly string[]): Promise<void> {
    for (let start = 0; start < grants.length; start += FileGrantsDiscard.maximumGrants)
      await this.requestAsync(ShellMethods.discardFileGrants.text, new FileGrantsDiscard(grants.slice(start, start + FileGrantsDiscard.maximumGrants)).toJson());
  }

  public installCommandAsync(): Promise<boolean> {
    return this.bridge.installCommand();
  }

  public async readUpdateAsync(): Promise<UpdateState> {
    return UpdateState.fromJson(await this.bridge.readUpdate());
  }

  public onUpdate(listener: (state: UpdateState) => void): () => void {
    return this.bridge.onUpdate(t => listener(UpdateState.fromJson(t)));
  }

  public actOnUpdateAsync(action: UpdateAction): Promise<boolean> {
    return this.bridge.actOnUpdate(action);
  }

  public keepAppearance(preferences: JsonObject): void {
    this.bridge.keepAppearance(preferences);
  }

  public async readSpellingAsync(): Promise<SpellingOffer> {
    return SpellingOffer.fromJson(await this.bridge.readSpelling());
  }

  public keepSpelling(isChecking: boolean, languages: readonly string[]): void {
    this.bridge.keepSpelling(isChecking, languages);
  }

  public onFieldMenu(listener: (request: FieldMenuRequest) => void): () => void {
    return this.bridge.onFieldMenu(t => listener(FieldMenuRequest.fromJson(t)));
  }

  public replaceMisspellingAsync(text: string): Promise<boolean> {
    return this.bridge.replaceMisspelling(text);
  }

  public addToDictionaryAsync(word: string): Promise<boolean> {
    return this.bridge.addToDictionary(word);
  }

  public onBrowserLinksWaiting(listener: () => void): () => void {
    return this.bridge.onBrowserLinksWaiting(listener);
  }

  public async browserDefaultsAsync(moduleId: string, ask: boolean): Promise<BrowserAssociations | null> {
    const answer = await this.bridge.browserDefaults(moduleId, ask);
    if (!Array.isArray(answer) || answer.length !== 2)
      return null;
    return new BrowserAssociations(Object.isBoolean(answer[0]) ? answer[0] : null, Object.isBoolean(answer[1]) ? answer[1] : null);
  }

  public async chooseBrowserFileAsync(moduleId: string, view: string): Promise<IBrowserFile | null> {
    const link = await this.bridge.chooseBrowserFile(moduleId, view);
    return Object.isObject(link) && "address" in link && Object.isString(link.address) && "instance" in link && Object.isString(link.instance)
      ? { address: link.address, instance: link.instance } : null;
  }

  public async takeBrowserLinksAsync(moduleId: string): Promise<readonly IBrowserLink[]> {
    const links = await this.bridge.takeBrowserLinks(moduleId);
    return Array.isArray(links) ? links.filter((link: unknown): link is IBrowserLink =>
      Object.isObject(link) && Object.isString(PreloadBridgeService.memberOf(link, nameof<IBrowserLink>(t => t.address))) &&
      Object.isBoolean(PreloadBridgeService.memberOf(link, nameof<IBrowserLink>(t => t.isStartup))) &&
      (!("instance" in link) || Object.isString(link.instance))) : [];
  }

  public onCommandWaiting(listener: () => void): () => void {
    return this.bridge.onCommandWaiting(listener);
  }

  public onFileDialogOpened(listener: () => void): () => void {
    return this.bridge.onFileDialogOpened(listener);
  }

  public onHoldInput(listener: (hold: InputHold) => void): () => void {
    return this.bridge.onHoldInput((isHeld, moduleIds) => listener(new InputHold(isHeld, PreloadBridgeService.readNames(moduleIds))));
  }

  public onApplySwitch(listener: (turn: number) => void): () => void {
    return this.bridge.onApplySwitch(listener);
  }

  public onQuitQuestion(listener: (question: QuitQuestion | null) => void): () => void {
    return this.bridge.onQuitQuestion(t => this.fullScreen.runOutside(() => listener(Object.isNull(t) ? null : QuitQuestion.fromJson(t))));
  }

  public onUpdateFailure(listener: (reason: string) => void): () => void {
    return this.bridge.onUpdateFailure(t => {
      if (Object.isString(t))
        this.fullScreen.runOutside(() => listener(t));
    });
  }

  public notifyQuitShown(): void {
    this.bridge.notifyQuitShown();
  }

  public answerQuitAsync(choice: QuitChoice, number: number): Promise<boolean> {
    return this.bridge.answerQuit(choice, number);
  }

  public async readTrayAvailableAsync(): Promise<boolean> {
    return await this.bridge.readTrayAvailable() !== false;
  }

  public onTrayAvailable(listener: (isAvailable: boolean) => void): () => void {
    return this.bridge.onTrayAvailable(t => {
      if (Object.isBoolean(t))
        listener(t);
    });
  }

  public async readNotificationsBlockedAsync(): Promise<boolean> {
    return await this.bridge.readNotificationsBlocked() === true;
  }

  public onNotificationsBlocked(listener: (isBlocked: boolean) => void): () => void {
    return this.bridge.onNotificationsBlocked(t => {
      if (Object.isBoolean(t))
        listener(t);
    });
  }

  public openNotificationSettingsAsync(): Promise<boolean> {
    return this.bridge.openNotificationSettings();
  }

  public async readFullScreenAsync(): Promise<boolean> {
    return await this.bridge.readFullScreen() === true;
  }

  public onFullScreen(listener: (isFullScreen: boolean) => void): () => void {
    return this.bridge.onFullScreen(t => {
      if (Object.isBoolean(t))
        listener(t);
    });
  }

  public async readMaximizedAsync(): Promise<boolean> {
    return await this.bridge.readMaximized() === true;
  }

  public onMaximized(listener: (isMaximized: boolean) => void): () => void {
    return this.bridge.onMaximized(t => {
      if (Object.isBoolean(t))
        listener(t);
    });
  }

  public async readInFrontAsync(): Promise<boolean> {
    return await this.bridge.readInFront() === true;
  }

  public onInFront(listener: (isInFront: boolean) => void): () => void {
    return this.bridge.onInFront(t => {
      if (Object.isBoolean(t))
        listener(t);
    });
  }

  public placeMicrophone(place: JsonObject | null): void {
    this.bridge.placeMicrophone(place);
  }

  public stopMicrophone(): void {
    this.bridge.stopMicrophone();
  }

  public async readMicrophoneAsync(): Promise<MicrophoneState> {
    return PreloadBridgeService.readMicrophoneState(await this.bridge.readMicrophone());
  }

  public onMicrophoneState(listener: (state: MicrophoneState) => void): () => void {
    return this.bridge.onMicrophoneState(t => listener(PreloadBridgeService.readMicrophoneState(t)));
  }

  public onMicrophoneLevel(listener: (level: number) => void): () => void {
    return this.bridge.onMicrophoneLevel(t => {
      if (Object.isNumber(t))
        listener(t);
    });
  }

  public async actOnWindowAsync(action: WindowAction): Promise<boolean> {
    return await this.bridge.actOnWindow(action) === true;
  }

  public async readOtherWindowsAsync(): Promise<readonly OtherWindow[]> {
    return OtherWindow.listFrom(await this.bridge.readOtherWindows());
  }

  public onOtherWindows(listener: (windows: readonly OtherWindow[]) => void): () => void {
    return this.bridge.onOtherWindows(t => listener(OtherWindow.listFrom(t)));
  }

  public moveWindowAsync(x: number, y: number): Promise<boolean> {
    return this.bridge.moveWindow(x, y);
  }

  public dragTabsAsync(point: WindowPoint | null, isSet: boolean = false): Promise<boolean> {
    return this.bridge.dragTabs(Object.isNull(point) ? null : { [Resources.xField]: point.x, [Resources.yField]: point.y, [Resources.isSetField]: isSet });
  }

  public moveTabsAsync(move: JsonObject): Promise<boolean> {
    return this.bridge.moveTabs(move);
  }

  public onTabsOver(listener: (point: WindowPoint | null, isSet: boolean) => void): () => void {
    return this.bridge.onTabsOver(t => {
      const reader = Object.isNull(t) ? null : JsonReader.fromValue(t);
      listener(Object.isNull(reader) ? null : WindowPoint.from(reader), reader?.readBoolean(Resources.isSetField) ?? false);
    });
  }

  public onTabsArrived(reserve: (arrival: JsonReader) => (() => void) | null, takeAsync: (arrival: JsonReader, answerAsync: (layout: JsonObject | null) => Promise<boolean>) => Promise<void>): () => void {
    return this.bridge.onTabsArrived(t => {
      void this.takeArrivedAsync(JsonReader.fromValue(t), reserve, takeAsync);
    });
  }

  public async takeCommandAsync(): Promise<CommandRun | null> {
    const command = await this.bridge.takeCommand();
    return Object.isNull(command) ? null : CommandRun.fromJson(command);
  }

  public async takeOpenPathAsync(hasOpener: boolean): Promise<string | null> {
    const path = await this.bridge.takeOpenPath(hasOpener);
    return Object.isString(path) && !String.isNullOrWhitespace(path) ? path : null;
  }

  public async openWebViewAsync(moduleId: string, pane: WebViewPane, profileKey: string, name: string | null,
    downloads: WebViewDownloadRules, history: WebViewHistoryRules, allowsDeveloperTools: boolean = false): Promise<IOpenedWebView | null> {
    const answer = await this.bridge.openWebView(moduleId, pane.toJson(), profileKey, name, downloads.toJson(), history.toJson(), allowsDeveloperTools);
    if (Object.isNull(answer))
      return null;
    const json = JsonReader.fromValue(answer);
    const view = WebViewInfo.fromJson(json.readObject(Resources.webViewViewField).toJson());
    const partition = json.readString(Resources.webViewPartitionField);
    const keys = json.hasField(Resources.webViewKeysField) ? json.readStringArray(Resources.webViewKeysField).map(t => KeyChord.parse(t)) : [];
    const movesHistory = json.hasField(Resources.webViewHistoryField) && json.readBoolean(Resources.webViewHistoryField);
    if (!String.isNullOrWhitespace(partition))
      return { view, partition, keys, history: movesHistory };
    this.bridge.closeWebView(moduleId, view.id, true);
    return null;
  }

  public async readWebViewDownloadsAsync(moduleId: string): Promise<readonly WebViewDownload[]> {
    const answer = await this.bridge.listWebViewDownloads(moduleId);
    return Array.isArray(answer) ? answer.map(t => WebViewDownload.fromJson(t)) : [];
  }

  public actOnWebViewDownloadAsync(moduleId: string, id: string, action: WebViewDownloadAction): Promise<boolean> {
    return this.bridge.actOnWebViewDownload(moduleId, id, action);
  }

  public setWebViewDownloadsAsync(moduleId: string, view: string, choice: WebViewDownloads): Promise<boolean> {
    return this.bridge.setWebViewDownloads(moduleId, view, choice);
  }

  public answerWebViewSecurityKeyAsync(moduleId: string, view: string, request: string, account: string | null): Promise<boolean> {
    return this.bridge.answerWebViewSecurityKey(moduleId, view, request, account);
  }

  public answerWebViewPermissionAsync(moduleId: string, view: string, question: string, answer: WebViewPermissionAnswer): Promise<boolean> {
    return this.bridge.answerWebViewPermission(moduleId, view, question, answer);
  }

  public async readWebViewPermissionsAsync(moduleId: string, profileKey: string): Promise<readonly WebViewSitePermission[]> {
    const answer = await this.bridge.readWebViewPermissions(moduleId, profileKey);
    return Array.isArray(answer) ? answer.map(t => WebViewSitePermission.fromJson(t)) : [];
  }

  public setWebViewPermissionAsync(moduleId: string, profileKey: string, choice: WebViewSitePermission): Promise<boolean> {
    return this.bridge.setWebViewPermission(moduleId, profileKey, choice.toJson());
  }

  public clearWebViewPermissionsAsync(moduleId: string, profileKey: string, origin: string | null): Promise<boolean> {
    return this.bridge.clearWebViewPermissions(moduleId, profileKey, origin);
  }

  public answerWebViewAppLinkAsync(moduleId: string, view: string, question: string, isOpened: boolean): Promise<boolean> {
    return this.bridge.answerWebViewAppLink(moduleId, view, question, isOpened);
  }

  public muteWebViewAsync(moduleId: string, view: string, isMuted: boolean): Promise<boolean> {
    return this.bridge.muteWebView(moduleId, view, isMuted);
  }

  public openUntrustedWebViewAsync(moduleId: string, view: string, question: string): Promise<boolean> {
    return this.bridge.openUntrustedWebView(moduleId, view, question);
  }

  public answerWebViewSignInAsync(moduleId: string, view: string, question: string, name: string | null, password: string | null): Promise<boolean> {
    return this.bridge.answerWebViewSignIn(moduleId, view, question, name, password);
  }

  public async attachWebViewAsync(moduleId: string, view: string, contentsId: number): Promise<boolean> {
    const answer = await this.bridge.attachWebView(moduleId, view, contentsId);
    try {
      return JsonReader.fromValue(answer).readBoolean(Resources.webViewIsAttachedField);
    }
    catch {
      return false;
    }
  }

  public async navigateWebViewAsync(moduleId: string, view: string, url: string, isOpening: boolean, countsAsPress: boolean, keepsAsking: boolean, opensLocal: boolean,
    pageOrigin?: string | null, form?: string, isTyped: boolean = false, linkPress?: string): Promise<WebViewNavigation | null> {
    const answer = await this.bridge.navigateWebView(moduleId, view, url, isOpening, countsAsPress, keepsAsking, opensLocal, pageOrigin, form, isTyped, linkPress);
    return Object.isNull(answer) ? null : WebViewNavigation.fromJson(answer);
  }

  public actOnWebViewMenuAsync(moduleId: string, view: string, number: number, action: WebViewMenuAction, suggestion?: string): Promise<boolean> {
    return this.bridge.actOnWebViewMenu(moduleId, view, number, action, suggestion);
  }

  public leaveWebViewMenuAsync(moduleId: string, view: string, number: number): Promise<boolean> {
    return this.bridge.leaveWebViewMenu(moduleId, view, number);
  }

  public async actOnWebViewAsync(moduleId: string, view: string, action: WebViewAction): Promise<WebViewNavigation | null> {
    const answer = await this.bridge.actOnWebView(moduleId, view, action);
    return Object.isNull(answer) ? null : WebViewNavigation.fromJson(answer);
  }

  public openDeveloperToolsAsync(moduleId: string, view: string, dock?: WebViewToolsDock): Promise<boolean> {
    return this.bridge.openDeveloperTools(moduleId, view, dock);
  }

  public placeDeveloperToolsAsync(moduleId: string, view: string, place: DOMRectReadOnly | null, isAway: boolean, hasKeyboard: boolean): Promise<boolean> {
    return this.bridge.placeDeveloperTools(moduleId, view, PreloadBridgeService.placeToJson(place, hasKeyboard), isAway);
  }

  public showDeveloperToolsPartAsync(moduleId: string, view: string, part: DOMRectReadOnly | null): Promise<boolean> {
    return this.bridge.showDeveloperToolsPart(moduleId, view, PreloadBridgeService.placeToJson(part, false));
  }

  public async captureDeveloperToolsAsync(moduleId: string, view: string): Promise<string | null> {
    const picture = await this.bridge.captureDeveloperTools(moduleId, view);
    return Object.isString(picture) && picture.length > 0 ? picture : null;
  }

  public keepDeveloperToolsShare(dock: WebViewToolsDock, share: number): void {
    this.bridge.keepDeveloperToolsShare(dock, share);
  }

  public closeDeveloperToolsAsync(moduleId: string, view: string): Promise<boolean> {
    return this.bridge.closeDeveloperTools(moduleId, view);
  }

  public pasteIntoWebViewAsync(moduleId: string, view: string): Promise<boolean> {
    return this.bridge.pasteIntoWebView(moduleId, view);
  }

  public setDeveloperToolsLook(look: DeveloperToolsLook): void {
    this.bridge.setDeveloperToolsLook(look.toJson());
  }

  public placeLayer(name: string, place: JsonObject | null): void {
    this.bridge.placeLayer(name, place);
  }

  public onCoveredAreas(listener: (areas: readonly DOMRectReadOnly[]) => void): () => void {
    return this.bridge.onCoveredAreas(t => {
      const areas = JsonReader.fromValue(t).readObjectArray(Resources.areasField);
      listener(areas.map(u => {
        const x = u.readNumber(Resources.xField);
        const y = u.readNumber(Resources.yField);
        return new DOMRectReadOnly(x, y, u.readNumber(Resources.widthField), u.readNumber(Resources.heightField));
      }));
    });
  }

  public async zoomWebViewAsync(moduleId: string, view: string, change: string | number | JsonObject | null): Promise<number | null> {
    const factor = await this.bridge.zoomWebView(moduleId, view, change);
    return Object.isNumber(factor) && Number.isFinite(factor) ? factor : null;
  }

  public async findInWebViewAsync(moduleId: string, view: string, request: string | JsonObject): Promise<IWebViewFound | null> {
    const found = await this.bridge.findInWebView(moduleId, view, request);
    try {
      const json = JsonReader.fromValue(found);
      if (json.hasField(Resources.webViewIsTimedOutField) && json.readBoolean(Resources.webViewIsTimedOutField))
        return { matches: 0, active: 0, isTimedOut: true, isEnded: false };
      if (json.hasField(Resources.webViewIsEndedField) && json.readBoolean(Resources.webViewIsEndedField))
        return { matches: 0, active: 0, isTimedOut: false, isEnded: true };
      return { matches: json.readInteger(Resources.webViewMatchesField), active: json.readInteger(Resources.webViewActiveField), isTimedOut: false, isEnded: false };
    }
    catch {
      return null;
    }
  }

  public closeWebView(moduleId: string, view: string, keepsSession: boolean): void {
    this.bridge.closeWebView(moduleId, view, keepsSession);
  }

  public async checkWebViewPageAsync(moduleId: string, view: string, isLast: boolean): Promise<WebViewPageCheck> {
    return WebViewPageCheck.fromAnswer(await this.bridge.checkWebViewPage(moduleId, view, isLast));
  }

  public hasActiveDownloadsAsync(): Promise<boolean> {
    return this.bridge.hasActiveDownloads();
  }

  public async readWebViewMoveLossesAsync(moduleId: string, view: string): Promise<readonly WebViewSleepAnswer[]> {
    const answer = await this.bridge.readWebViewMoveLosses(moduleId, view);
    return Array.isArray(answer) ? answer.map(t => Object.values(WebViewSleepAnswer).find(u => u === t) ?? WebViewSleepAnswer.Unclear) : [];
  }

  public async sleepWebViewAsync(moduleId: string, view: string, isOnlyAsked: boolean): Promise<WebViewSleepAnswer | null> {
    const answer = await this.bridge.sleepWebView(moduleId, view, isOnlyAsked);
    return Object.values(WebViewSleepAnswer).find(t => t === answer) ?? null;
  }

  public keepWebViewPanes(panes: readonly JsonObject[]): void {
    this.bridge.keepWebViewPanes(panes);
  }

  public keepWebViews(views: readonly (readonly [string, string])[]): void {
    this.bridge.keepWebViews(views);
  }

  public expectWebView(moduleId: string, view: string): void {
    this.bridge.expectWebView(moduleId, view);
  }

  public setWebViewShortcuts(keys: readonly KeyChord[]): void {
    this.bridge.setWebViewShortcuts(keys.map(t => t.text));
  }

  public setAppShortcuts(shortcuts: readonly (readonly [KeyChord, string])[]): void {
    this.bridge.setAppShortcuts(new AppShortcutList(shortcuts.map(([key, command]) => new AppShortcut(key.first, Object.isNull(key.second) ? command : null, false))).toJson());
  }

  public onWebViewEvent(listener: (event: WebViewEvent) => void): () => void {
    return this.bridge.onWebViewEvent(t => {
      const event = PreloadBridgeService.readWebViewEvent(t);
      if (!Object.isNull(event))
        listener(event);
    });
  }

  public onWebViewShortcut(dispatch: (event: KeyboardEvent, isInPopUp: boolean) => boolean | "waiting" | "closePopUp", cancel: () => void = () => undefined): () => void {
    return this.bridge.onWebViewShortcut(t => {
      if (Object.isNull(t))
        return cancel();
      const event = PreloadBridgeService.readKeyStroke(t);
      const answer = (): void => {
        let hasRun: boolean | "waiting" | "closePopUp" = false;
        try {
          hasRun = !Object.isNull(event) && dispatch(event, PreloadBridgeService.isInPopUp(t));
        }
        finally {
          this.bridge.answerWebViewShortcut(PreloadBridgeService.readPress(t), hasRun);
        }
      };
      if (!Object.isNull(event) && JsonReader.fromValue(t).hasField(Resources.isPairPressField))
        answer();
      else
        this.fullScreen.runOutside(answer);
    });
  }

  public onWebViewInput(listener: (input: IWebViewInput) => void): () => void {
    return this.bridge.onWebViewInput(t => {
      const input = PreloadBridgeService.readWebViewInput(t);
      if (!Object.isNull(input))
        listener(input);
    });
  }

  public onHistoryPress(listener: (press: IHistoryPress) => void): () => void {
    return this.bridge.onHistoryPress(t => {
      const press = PreloadBridgeService.readHistoryPress(t);
      if (!Object.isNull(press))
        listener(press);
    });
  }

  public releaseWebViewFocus(moduleId: string, view: string): void {
    this.bridge.releaseWebViewFocus(moduleId, view);
  }

  public pressWebView(moduleId: string, view: string, press: JsonObject): void {
    this.bridge.pressWebView(moduleId, view, press);
  }

  public answerWebViewBox(moduleId: string, view: string, answer: JsonObject): void {
    this.bridge.answerWebViewBox(moduleId, view, answer);
  }

  public watchWebViewDismissal(moduleId: string, view: string, watch: number | null): void {
    this.bridge.watchWebViewDismissal(moduleId, view, watch);
  }

  public watchWebViewLink(moduleId: string, view: string, isWatched: boolean): void {
    this.bridge.watchWebViewLink(moduleId, view, isWatched);
  }

  public setWebViewShown(moduleId: string, view: string, isShown: boolean): void {
    this.bridge.setWebViewShown(moduleId, view, isShown);
  }

  public setWebViewSelected(moduleId: string, view: string, isSelected: boolean): void {
    this.bridge.setWebViewSelected(moduleId, view, isSelected);
  }

  public logModule(moduleId: string, message: string): void {
    this.bridge.logModule(moduleId, message);
  }

  public logError(moduleId: string | null, text: string): void {
    this.bridge.logError(moduleId, text);
  }

  public writeStartupPhase(phase: string, at: number): void {
    this.bridge.writeStartupPhase(phase, at);
  }

  private listenToEvents(): void {
    this.stopEvents ??= this.bridge.onEvent((name, payload) => this.receiveEvent(name, payload));
  }

  private stopListening(remove: () => void): void {
    remove();
    if (this.eventListeners.size > 0 || this.namedEventListeners.size > 0)
      return;
    this.stopEvents?.();
    this.stopEvents = null;
  }

  private receiveEvent(name: string, payload: unknown): void {
    const listeners = [...this.eventListeners];
    const named = [...this.namedEventListeners.get(name) ?? []];
    if (listeners.length === 0 && named.length === 0)
      return;
    const value = JsonReader.toJsonValue(payload);
    for (const listener of listeners)
      listener(name, value);
    for (const listener of named)
      listener(value);
  }

  private static readWebViewEvent(value: unknown): WebViewEvent | null {
    try {
      return WebViewEvent.fromJson(value);
    }
    catch {
      return null;
    }
  }

  private static readPress(value: unknown): JsonValue {
    try {
      return JsonReader.fromValue(value).readValue(Resources.webViewPressField);
    }
    catch {
      return null;
    }
  }

  private static isInPopUp(value: unknown): boolean {
    return JsonReader.fromValue(value).hasField(Resources.webViewInPopUpField);
  }

  private static readKeyStroke(value: unknown): KeyboardEvent | null {
    try {
      const json = JsonReader.fromValue(value);
      return new KeyboardEvent(Resources.keyDownEvent, {
        key: json.readString(nameof<IKeyStroke>(t => t.key)),
        code: json.readString(nameof<IKeyStroke>(t => t.code)),
        ctrlKey: json.readBoolean(nameof<IKeyStroke>(t => t.ctrlKey)),
        altKey: json.readBoolean(nameof<IKeyStroke>(t => t.altKey)),
        shiftKey: json.readBoolean(nameof<IKeyStroke>(t => t.shiftKey)),
        metaKey: json.readBoolean(nameof<IKeyStroke>(t => t.metaKey)),
        cancelable: true
      });
    }
    catch {
      return null;
    }
  }

  private static readMicrophoneState(value: unknown): MicrophoneState {
    return Object.values(MicrophoneState).find(t => t === value) ?? MicrophoneState.Unavailable;
  }

  private static readHistoryPress(value: unknown): IHistoryPress | null {
    try {
      const json = JsonReader.fromValue(value);
      return {
        action: json.readOneOf(nameof<IHistoryPress>(t => t.action), [WebViewAction.Back, WebViewAction.Forward]),
        x: json.readNumber(nameof<IHistoryPress>(t => t.x)),
        y: json.readNumber(nameof<IHistoryPress>(t => t.y))
      };
    }
    catch {
      return null;
    }
  }

  private static readWebViewInput(value: unknown): IWebViewInput | null {
    try {
      const json = JsonReader.fromValue(value);
      const kind = json.readOneOf(nameof<IWebViewInput>(t => t.kind), Object.values(WebViewInputKind));
      return {
        module: json.readString(nameof<IWebViewInput>(t => t.module)),
        view: json.readString(nameof<IWebViewInput>(t => t.view)),
        kind,
        ...kind === WebViewInputKind.Dismissed ? { dismissal: PreloadBridgeService.readWebViewDismissed(json.readObject(nameof<IWebViewInput>(t => t.dismissal))) } : {},
        ...kind === WebViewInputKind.Link ? { link: PreloadBridgeService.readWebViewLink(json.readNullableObject(nameof<IWebViewInput>(t => t.link))) } : {},
        ...kind === WebViewInputKind.SitesHeld ? { offersDebianPackage: json.readBoolean(nameof<IWebViewInput>(t => t.offersDebianPackage)) } : {},
        ...kind === WebViewInputKind.Box ? { box: PageBox.fromJson(json.readObject(nameof<IWebViewInput>(t => t.box))) } : {},
        ...kind === WebViewInputKind.BoxEnded ? { id: json.readInteger(nameof<IWebViewInput>(t => t.id)) } : {},
        ...kind === WebViewInputKind.Swipe ? { action: PreloadBridgeService.readSwipe(json) } : {}
      };
    }
    catch {
      return null;
    }
  }

  private static readSwipe(json: JsonReader): WebViewAction | null {
    const field = nameof<IWebViewInput>(t => t.action);
    return Object.isNull(json.readNullableString(field)) ? null : json.readOneOf(field, [WebViewAction.Back, WebViewAction.Forward]);
  }

  private static readWebViewLink(json: JsonReader | null): IWebViewLink | null {
    if (Object.isNull(json))
      return null;
    const pointer = json.readNullableObject(nameof<IWebViewLink>(t => t.pointer));
    return {
      address: json.readString(nameof<IWebViewLink>(t => t.address)),
      pointer: Object.isNull(pointer) ? null : { x: pointer.readNumber(nameof<IWebViewPoint>(t => t.x)), y: pointer.readNumber(nameof<IWebViewPoint>(t => t.y)) }
    };
  }

  private static readWebViewDismissed(json: JsonReader): IWebViewDismissed {
    return {
      watch: json.readInteger(nameof<IWebViewDismissed>(t => t.watch)),
      reason: json.readOneOf(nameof<IWebViewDismissed>(t => t.reason), Object.values(WebViewDismissal))
    };
  }

  private static grantOptions(options: IFileGrantOptions, multiple: boolean | undefined): JsonObject {
    return {
      ...Object.isUndefined(options.lifetime) ? {} : { [Resources.lifetimeField]: options.lifetime },
      ...Object.isUndefined(multiple) ? {} : { [Resources.multipleField]: multiple }
    };
  }

  private async takeArrivedAsync(arrival: JsonReader, reserve: (arrival: JsonReader) => (() => void) | null,
    takeAsync: (arrival: JsonReader, answerAsync: (layout: JsonObject | null) => Promise<boolean>) => Promise<void>): Promise<void> {
    const id = arrival.readString(Resources.idField);
    const release = reserve(arrival);
    if (Object.isNull(release)) {
      await this.bridge.answerTabsArrived(id, null);
      return;
    }
    try {
      if (await this.bridge.claimTabsArrived(id))
        await takeAsync(arrival, t => this.bridge.answerTabsArrived(id, t));
    }
    finally {
      release();
    }
  }

  private async readRequestAsync(method: string, payload: JsonValue, id: number): Promise<JsonValue> {
    return PreloadBridgeService.readAnswer(await this.bridge.request(method, payload, id));
  }

  private static readAnswer(value: unknown): JsonValue {
    if (JsonValueCheck.isJsonObject(value) && !Object.hasOwn(value, Resources.failureField)) {
      const payload = value[Resources.payloadField];
      if (!Object.isUndefined(payload))
        return payload;
    }
    return PreloadBridgeService.readCopiedAnswer(value);
  }

  private static readCopiedAnswer(value: unknown): JsonValue {
    const answer = JsonReader.fromValue(value);
    if (!answer.hasField(Resources.failureField))
      return answer.readValue(Resources.payloadField);
    const failure = answer.readObject(Resources.failureField);
    const code = failure.readString(Resources.codeField);
    if (code === FailureCode.Disconnected)
      throw new RuntimeDisconnectedException(failure.readString(Resources.messageField));
    throw new RuntimeRequestException(
      code,
      failure.readString(Resources.messageField),
      failure.hasField(Resources.detailsField) ? failure.readObject(Resources.detailsField).toJson() : undefined);
  }

  private static find(): IPreloadBridge {
    const bridge: unknown = PreloadBridgeService.memberOf(globalThis, Resources.bridgeName);
    if (!PreloadBridgeService.isBridge(bridge))
      throw new PreloadBridgeException();
    return bridge;
  }

  private static isBridge(value: unknown): value is IPreloadBridge {
    return Object.isObject(value) &&
      Object.isString(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.platform))) &&
      Object.isString(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.processor))) &&
      Object.isBoolean(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.isManyWindows))) &&
      Object.isBoolean(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.isTimingStartup))) &&
      Object.isString(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.windowKey))) &&
      Object.isBoolean(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.canBeTranslucent))) &&
      Object.isBoolean(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.isElevated))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.notifyReady))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.notifyAppearance))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onCloseRequest))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerClose))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.holdClose))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setUnsavedText))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.keepTexts))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readKeptTexts))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.forgetKeptText))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onUpdateSaveRequest))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerUpdateSave))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.takeSwitchTurn))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.startTurnOff))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.saveModules))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.commitSwitch))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.endSwitchTurn))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.noteSwitchApplied))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readInputHold))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.noteLateText))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.showTurnOff))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readStartup))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onStartup))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.actOnStartup))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readLayout))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.writeLayout))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.request))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.cancelRequest))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onEvent))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readBuild))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.copyText))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.copyImage))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openLogFolder))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openBackupsFolder))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openLicenses))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.copyDetails))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openLink))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.showInFolder))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openFile))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.chooseFolder))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.chooseFilePath))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.saveFile))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.chooseFiles))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.grantFiles))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.installCommand))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readUpdate))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onUpdate))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.actOnUpdate))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.keepAppearance))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readSpelling))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.keepSpelling))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onFieldMenu))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.replaceMisspelling))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.addToDictionary))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onBrowserLinksWaiting))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.browserDefaults))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.chooseBrowserFile))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.takeBrowserLinks))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onCommandWaiting))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onFileDialogOpened))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onHoldInput))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onApplySwitch))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onQuitQuestion))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onUpdateFailure))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.notifyQuitShown))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerQuit))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readTrayAvailable))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onTrayAvailable))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readNotificationsBlocked))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onNotificationsBlocked))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openNotificationSettings))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readFullScreen))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onFullScreen))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readMaximized))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onMaximized))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readInFront))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onInFront))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.placeMicrophone))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.stopMicrophone))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readMicrophone))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onMicrophoneState))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onMicrophoneLevel))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.actOnWindow))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readOtherWindows))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onOtherWindows))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.moveWindow))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.dragTabs))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.moveTabs))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onTabsOver))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onTabsArrived))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.claimTabsArrived))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerTabsArrived))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.takeCommand))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.takeOpenPath))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setWebViewDownloads))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerWebViewPermission))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerWebViewSecurityKey))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readWebViewPermissions))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setWebViewPermission))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.clearWebViewPermissions))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerWebViewAppLink))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.muteWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openUntrustedWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerWebViewSignIn))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.attachWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.navigateWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.actOnWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.actOnWebViewMenu))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.leaveWebViewMenu))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.openDeveloperTools))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.closeDeveloperTools))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.placeDeveloperTools))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.showDeveloperToolsPart))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.captureDeveloperTools))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.keepDeveloperToolsShare))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.pasteIntoWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setDeveloperToolsLook))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.placeLayer))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onCoveredAreas))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.zoomWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.findInWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.closeWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.checkWebViewPage))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.sleepWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.readWebViewMoveLosses))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.hasActiveDownloads))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.keepWebViewPanes))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.keepWebViews))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.expectWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setWebViewShortcuts))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setAppShortcuts))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onWebViewEvent))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onWebViewShortcut))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerWebViewShortcut))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onWebViewInput))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.onHistoryPress))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.releaseWebViewFocus))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.pressWebView))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.answerWebViewBox))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.watchWebViewDismissal))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.watchWebViewLink))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setWebViewShown))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.setWebViewSelected))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.logModule))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.logError))) &&
      Object.isFunction(PreloadBridgeService.memberOf(value, nameof<IPreloadBridge>(t => t.writeStartupPhase)));
  }

  private static placeToJson(place: DOMRectReadOnly | null, hasKeyboard: boolean): JsonObject | null {
    return Object.isNull(place) ? null : {
      [Resources.xField]: place.x,
      [Resources.yField]: place.y,
      [Resources.widthField]: place.width,
      [Resources.heightField]: place.height,
      [Resources.hasKeyboardField]: hasKeyboard
    };
  }

  private static readNames(value: unknown): readonly string[] {
    const names: readonly unknown[] = Array.isArray(value) ? value : [null];
    if (!names.every(t => Object.isString(t)))
      throw new PreloadBridgeException();
    return names;
  }

  private static memberOf(value: object, name: string): unknown {
    return PreloadBridgeService.hasMember(value, name) ? value[name] : undefined;
  }

  private static hasMember(value: object, name: string): value is Record<string, unknown> {
    return name in value;
  }
}
