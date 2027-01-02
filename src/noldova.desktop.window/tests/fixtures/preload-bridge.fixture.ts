/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject, JsonValue } from "@noldova/context.json";

import type { IBrowserLink } from "../../src/app/interfaces/i-browser-link";
import type { IPreloadBridge } from "../../src/app/interfaces/i-preload-bridge";
import { WrittenStartupPhase } from "./written-startup-phase";

export class PreloadBridgeFixture implements IPreloadBridge {
  private static readonly NAME: string = "desktop";

  private readonly listeners: Set<(requestId: string, kind: string) => void> = new Set();
  private readonly startupListeners: Set<(state: unknown) => void> = new Set();
  private readonly eventListeners: Set<(name: string, payload: unknown) => void> = new Set();
  private readonly menuListeners: Set<(id: string) => void> = new Set();
  private readonly commandListeners: Set<() => void> = new Set<() => void>();
  private readonly fileDialogListeners: Set<() => void> = new Set<() => void>();
  private readonly quitListeners: Set<(question: unknown) => void> = new Set();
  private readonly updateFailureListeners: Set<(reason: unknown) => void> = new Set();
  private readonly updateListeners: Set<(state: unknown) => void> = new Set();
  private readonly fieldMenuListeners: Set<(request: unknown) => void> = new Set();
  private readonly updateSaveListeners: Set<(requestId: string, moduleIds?: readonly string[]) => void> = new Set();
  private readonly trayListeners: Set<(isAvailable: unknown) => void> = new Set();
  private readonly blockListeners: Set<(isBlocked: unknown) => void> = new Set();
  private readonly fullScreenListeners: Set<(isFullScreen: unknown) => void> = new Set();
  private readonly coveredListeners: Set<(areas: unknown) => void> = new Set();
  private readonly maximizedListeners: Set<(isMaximized: unknown) => void> = new Set();
  private readonly inFrontListeners: Set<(isInFront: unknown) => void> = new Set();
  private readonly microphoneStateListeners: Set<(state: unknown) => void> = new Set();
  private readonly microphoneLevelListeners: Set<(level: unknown) => void> = new Set();
  private readonly otherWindowsListeners: Set<(value: unknown) => void> = new Set();
  private readonly tabsOverListeners: Set<(value: unknown) => void> = new Set();
  private readonly tabsArrivedListeners: Set<(value: unknown) => void> = new Set();
  private readonly webViewListeners: Set<(event: unknown) => void> = new Set();
  private readonly webViewShortcutListeners: Set<(stroke: unknown) => void> = new Set();
  private readonly webViewInputListeners: Set<(input: unknown) => void> = new Set();
  private readonly historyPressListeners: Set<(press: unknown) => void> = new Set();
  private webViewCount: number = 0;

  public platform: string;
  public processor: string = "x64";
  public isManyWindows: boolean = false;
  public isTimingStartup: boolean = false;
  public canBeTranslucent: boolean = true;
  public isElevated: boolean = false;
  public windowKey: string = "main";
  public update: unknown = { kind: "Off", version: null, progress: null, checkedAt: null, reason: null, mustMove: false };
  public readonly updateActions: string[] = [];
  public appearance: unknown = null;
  public readonly keptAppearances: JsonObject[] = [];
  public spelling: Promise<unknown> = Promise.resolve({ languages: [], fallback: null });
  public readonly keptSpellings: (readonly [boolean, readonly string[]])[] = [];
  public readonly replacements: string[] = [];
  public readonly addedWords: string[] = [];
  public readonly appearances: JsonObject[] = [];
  public readonly changes: JsonObject[] = [];
  public readonly answers: string[] = [];
  public readonly holds: string[] = [];
  public readonly unsavedText: boolean[] = [];
  public readonly textCalls: string[] = [];
  public readonly drafts: string[] = [];
  public readonly keepAnswers: Promise<boolean>[] = [];
  public keptTexts: unknown = [];
  public readonly updateSaveAnswers: string[] = [];
  public readonly turnOffCalls: string[] = [];
  public readonly turnAnswers: boolean[] = [];
  public readonly turnOffAnswers: boolean[] = [];
  public readonly commitAnswers: boolean[] = [];
  public moduleSaveProblems: unknown = [];
  public inputHold: Promise<unknown> = Promise.resolve({ isHeld: false, moduleIds: [], turn: null });
  public readonly actions: string[] = [];
  public startup: unknown = { kind: "Ready", details: [] };
  public trayAvailable: Promise<unknown> = Promise.resolve(true);
  public notificationsBlocked: Promise<unknown> = Promise.resolve(false);
  public notificationSettingsOpened: number = 0;
  public fullScreen: Promise<unknown> = Promise.resolve(false);
  public maximized: Promise<unknown> = Promise.resolve(false);
  public inFront: Promise<unknown> = Promise.resolve(true);
  public microphone: Promise<unknown> = Promise.resolve(null);
  public readonly microphonePlaces: (JsonObject | null)[] = [];
  public microphoneStops: number = 0;
  public windowAnswer: unknown = true;
  public openPath: unknown = null;
  public readonly waitingCommands: unknown[] = [];
  public commandTakes: number = 0;
  public readonly openPathTakes: boolean[] = [];
  public layout: unknown = null;
  public readonly requestIds: (number | undefined)[] = [];
  public readonly cancelledIds: number[] = [];
  public readonly requests: [string, JsonValue][] = [];
  public answer: unknown = { payload: null };
  public readonly responses: Map<string, unknown> = new Map<string, unknown>([
    ["desktop.modules", { payload: { modules: [] } }],
    ["desktop.commands", { payload: { commands: [], sequence: 0 } }],
    ["desktop.notifications", { payload: { notifications: [], isDoNotDisturb: false, mutedModules: [], sequence: 0 } }],
    ["desktop.settings", { payload: { definitions: [], entries: [] } }],
    ["desktop.recentCommands", { payload: { ids: [] } }],
    ["desktop.programs", { payload: { programs: [], sequence: 0 } }],
    ["desktop.agentControl", { payload: { isStopped: false, isActing: false } }]
  ]);
  public build: unknown = { productVersion: "1.2.3", fingerprint: "abc123" };
  public readonly copied: string[] = [];
  public readonly copiedDetails: string[] = [];
  public isCopyAccepted: boolean = true;
  public copyFailure: unknown = null;
  public readonly copiedImages: number[][] = [];
  public isImageCopyAccepted: boolean = true;
  public imageCopyHold: Promise<void> = Promise.resolve();
  public logFolderOpens: number = 0;
  public backupsFolderOpens: number = 0;
  public licensesOpens: number = 0;
  public commandInstalls: number = 0;
  public readonly quitAnswers: string[] = [];
  public readonly quitNumbers: number[] = [];
  private readonly applyListeners: Set<(turn: number) => void> = new Set();
  private readonly holdListeners: Set<(isHeld: boolean, moduleIds: unknown) => void> = new Set();
  public readonly saveFailures: unknown[] = [];
  public quitsShown: number = 0;
  public readonly logged: string[] = [];
  public readonly errorsLogged: (readonly [string | null, string])[] = [];
  public readonly startupPhases: WrittenStartupPhase[] = [];
  public logFolderOpened: Promise<boolean> = Promise.resolve(true);
  public backupsFolderOpened: Promise<boolean> = Promise.resolve(true);
  public licensesOpened: Promise<boolean> = Promise.resolve(true);
  public readonly links: string[] = [];
  public isLinkOpened: boolean = true;
  public readonly shownFiles: string[] = [];
  public showRefusal: unknown = null;
  public readonly openedFiles: string[] = [];
  public openRefusal: unknown = null;
  public folder: unknown = null;
  public fileGrants: unknown = null;
  public readonly fileRequests: unknown[][] = [];
  public folderChoices: number = 0;
  public readonly folderOptions: JsonObject[] = [];
  public filePath: unknown = null;
  public readonly filePathChoices: JsonObject[] = [];
  public saveOutcome: unknown = "Saved";
  public readonly saves: [string, number[]][] = [];
  public readonly menuBars: JsonObject[] = [];
  public readonly edits: string[] = [];
  public readonly windowActions: string[] = [];
  public otherWindows: Promise<unknown> = Promise.resolve([]);
  public readonly windowMoves: (readonly [number, number])[] = [];
  public readonly tabPoints: unknown[] = [];
  public readonly tabMoves: unknown[] = [];
  public readonly tabAnswers: (readonly [string, boolean])[] = [];
  public readonly arrivedLayouts: JsonObject[] = [];
  public readonly moveLossReads: string[] = [];
  public moveLosses: unknown = [];
  public isDownloading: boolean = false;
  public isOverOther: boolean = false;
  public areTabsTaken: boolean = true;
  public isStillWaiting: boolean = true;
  public isAnswerInTime: boolean = true;
  public readonly tabClaims: string[] = [];
  public readonly webViewCalls: string[] = [];
  public readonly webViewPanes: string[] = [];
  public readonly webViewPageChecks: string[] = [];
  public readonly webViewsShown: string[] = [];
  public readonly webViewsSelected: string[] = [];
  public readonly webViewKeys: (readonly string[])[] = [];
  public readonly shortcutAnswers: (readonly [unknown, boolean | "waiting" | "closePopUp"])[] = [];
  public readonly appShortcuts: JsonObject[] = [];
  public isWebViewOpened: boolean = true;
  public webViewDownloads: unknown = [];
  public isDownloadActed: boolean = true;
  public isDownloadsSet: boolean = true;
  public webViewPermissions: unknown = [];
  public isPermissionTaken: boolean = true;
  public webViewPartition: unknown = "persist:notes.workspace-1";
  public openedViewKeys: unknown = undefined;
  public isHistoryDeclared: boolean = false;
  public webViewAttached: Promise<unknown> = Promise.resolve({ isAttached: true });
  public webViewWithoutPage: Promise<unknown> = Promise.resolve(true);
  public webViewSleep: Promise<unknown> = Promise.resolve("Asleep");
  public webViewAnswer: unknown = { kind: "Started" };
  public webViewPasteAnswer: boolean = true;
  public developerToolsAnswer: boolean = true;
  public developerToolsPicture: string = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  public readonly developerToolsLooks: JsonObject[] = [];
  public readonly layerPlaces: (readonly [string, JsonObject | null])[] = [];
  public webViewZoom: unknown = 1;
  public webViewFound: Promise<unknown> = Promise.resolve({ matches: 0, active: 0 });

  public constructor(platform: string) {
    this.platform = platform;
  }

  public static install(platform: string = "win32"): PreloadBridgeFixture {
    const bridge = new PreloadBridgeFixture(platform);
    vi.stubGlobal(PreloadBridgeFixture.NAME, bridge);
    return bridge;
  }

  public static installValue(value: unknown): void {
    vi.stubGlobal(PreloadBridgeFixture.NAME, value);
  }

  public static remove(): void {
    vi.unstubAllGlobals();
  }

  public get listenerCount(): number {
    return this.listeners.size + this.startupListeners.size + this.eventListeners.size + this.menuListeners.size + this.updateListeners.size;
  }

  public get eventListenerCount(): number {
    return this.eventListeners.size;
  }

  public get fieldMenuListenerCount(): number {
    return this.fieldMenuListeners.size;
  }

  public get maximizedListenerCount(): number {
    return this.maximizedListeners.size;
  }

  public get inFrontListenerCount(): number {
    return this.inFrontListeners.size;
  }

  public get closeListenerCount(): number {
    return this.listeners.size;
  }

  public get updateSaveListenerCount(): number {
    return this.updateSaveListeners.size;
  }

  public notifyReady(appearance: JsonObject): void {
    this.appearances.push(appearance);
  }

  public notifyAppearance(appearance: JsonObject): void {
    this.changes.push(appearance);
  }

  public onCloseRequest(listener: (requestId: string, kind: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public answerClose(requestId: string, isSaved: boolean, failures: unknown): Promise<boolean> {
    this.answers.push(`${requestId}:${isSaved}`);
    this.saveFailures.push(failures);
    return Promise.resolve(true);
  }

  public holdClose(requestId: string): Promise<boolean> {
    this.holds.push(requestId);
    return Promise.resolve(true);
  }

  public setUnsavedText(value: boolean, drafts: readonly string[]): Promise<boolean> {
    this.unsavedText.push(value);
    this.drafts.push(drafts.join(","));
    return Promise.resolve(true);
  }

  public keepTexts(texts: unknown, isComplete: boolean, drafts: readonly string[]): Promise<boolean> {
    this.drafts.push(`keep ${drafts.join(",")}`);
    this.textCalls.push(`keep ${JSON.stringify(texts)} ${isComplete}`);
    return this.keepAnswers.shift() ?? Promise.resolve(true);
  }

  public readKeptTexts(moduleId: string): Promise<unknown> {
    this.textCalls.push(`read ${moduleId}`);
    return Promise.resolve(this.keptTexts);
  }

  public forgetKeptText(moduleId: string, key: string): Promise<boolean> {
    this.textCalls.push(`forget ${moduleId} ${key}`);
    return Promise.resolve(true);
  }

  public onUpdateSaveRequest(listener: (requestId: string, moduleIds?: readonly string[]) => void): () => void {
    this.updateSaveListeners.add(listener);
    return () => this.updateSaveListeners.delete(listener);
  }

  public answerUpdateSave(requestId: string, problems: readonly unknown[]): Promise<boolean> {
    this.updateSaveAnswers.push(`${requestId}:${problems.map(t => Object.isString(t) ? t : JSON.stringify(t)).join("|")}`);
    return Promise.resolve(true);
  }

  public takeSwitchTurn(): Promise<boolean> {
    this.turnOffCalls.push("turn");
    return Promise.resolve(this.turnAnswers.shift() ?? true);
  }

  public startTurnOff(moduleIds: readonly string[]): Promise<boolean> {
    this.turnOffCalls.push(`start ${moduleIds.join(",")}`);
    return Promise.resolve(this.turnOffAnswers.shift() ?? true);
  }

  public saveModules(): Promise<unknown> {
    this.turnOffCalls.push("save");
    return Promise.resolve(this.moduleSaveProblems);
  }

  public commitSwitch(): Promise<boolean> {
    this.turnOffCalls.push("commit");
    return Promise.resolve(this.commitAnswers.shift() ?? true);
  }

  public endSwitchTurn(isWritten: boolean): Promise<boolean> {
    this.turnOffCalls.push(`end ${isWritten}`);
    return Promise.resolve(true);
  }

  public noteSwitchApplied(turn: number): void {
    this.turnOffCalls.push(`applied ${turn}`);
  }

  public readInputHold(): Promise<unknown> {
    return this.inputHold;
  }

  public noteLateText(): void {
    this.turnOffCalls.push("late text");
  }

  public showTurnOff(): void {
    this.turnOffCalls.push("show");
  }

  public readStartup(): Promise<unknown> {
    return Promise.resolve(this.startup);
  }

  public onStartup(listener: (state: unknown) => void): () => void {
    this.startupListeners.add(listener);
    return () => this.startupListeners.delete(listener);
  }

  public actOnStartup(action: string): Promise<boolean> {
    this.actions.push(action);
    return Promise.resolve(true);
  }

  public readLayout(): Promise<unknown> {
    return Promise.resolve({ payload: this.layout });
  }

  public writeLayout(layout: JsonObject, _otherwise?: JsonObject, _move?: string): Promise<unknown> {
    this.layout = layout;
    return Promise.resolve({ payload: null });
  }

  public request(method: string, payload: JsonValue, id?: number): Promise<unknown> {
    this.requests.push([method, payload]);
    this.requestIds.push(id);
    return Promise.resolve(this.responses.has(method) ? this.responses.get(method) : this.answer);
  }

  public cancelRequest(id: number): void {
    this.cancelledIds.push(id);
  }

  public onEvent(listener: (name: string, payload: unknown) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  public readBuild(): Promise<unknown> {
    return Promise.resolve(this.build);
  }

  public copyText(text: string): Promise<boolean> {
    if (!Object.isNull(this.copyFailure))
      return Promise.reject(this.copyFailure);
    if (this.isCopyAccepted)
      this.copied.push(text);
    return Promise.resolve(this.isCopyAccepted);
  }

  public async copyImage(bytes: Uint8Array): Promise<boolean> {
    if (this.isImageCopyAccepted)
      this.copiedImages.push([...bytes]);
    await this.imageCopyHold;
    return this.isImageCopyAccepted;
  }

  public keepAppearance(preferences: JsonObject): void {
    this.keptAppearances.push(preferences);
  }

  public readSpelling(): Promise<unknown> {
    return this.spelling;
  }

  public keepSpelling(isChecking: boolean, languages: readonly string[]): void {
    this.keptSpellings.push([isChecking, languages]);
  }

  public onFieldMenu(listener: (request: unknown) => void): () => void {
    this.fieldMenuListeners.add(listener);
    return () => this.fieldMenuListeners.delete(listener);
  }

  public replaceMisspelling(text: string): Promise<boolean> {
    this.replacements.push(text);
    return Promise.resolve(true);
  }

  public addToDictionary(word: string): Promise<boolean> {
    this.addedWords.push(word);
    return Promise.resolve(true);
  }

  public publishFieldMenu(request: unknown): void {
    for (const listener of this.fieldMenuListeners)
      listener(request);
  }

  public copyDetails(text: string): Promise<boolean> {
    if (this.isCopyAccepted)
      this.copiedDetails.push(text);
    return Promise.resolve(this.isCopyAccepted);
  }

  public openLogFolder(): Promise<boolean> {
    this.logFolderOpens++;
    return this.logFolderOpened;
  }

  public openBackupsFolder(): Promise<boolean> {
    this.backupsFolderOpens++;
    return this.backupsFolderOpened;
  }

  public openLicenses(): Promise<boolean> {
    this.licensesOpens++;
    return this.licensesOpened;
  }

  public openLink(url: string): Promise<boolean> {
    this.links.push(url);
    return Promise.resolve(this.isLinkOpened);
  }

  public showInFolder(path: string): Promise<unknown> {
    this.shownFiles.push(path);
    return Promise.resolve(this.showRefusal);
  }

  public openFile(path: string): Promise<unknown> {
    this.openedFiles.push(path);
    return Promise.resolve(this.openRefusal);
  }

  public saveFile(name: string, bytes: Uint8Array): Promise<unknown> {
    this.saves.push([name, [...bytes]]);
    return Promise.resolve(this.saveOutcome);
  }

  public chooseFiles(moduleId: string, options: JsonObject): Promise<unknown> {
    this.fileRequests.push(["chooseFiles", moduleId, options]);
    return Promise.resolve(this.fileGrants);
  }

  public grantFiles(moduleId: string, files: readonly File[], options: JsonObject): Promise<unknown> {
    this.fileRequests.push(["grantFiles", moduleId, files.map(t => t.name), options]);
    return Promise.resolve(this.fileGrants);
  }

  public chooseFolder(options: JsonObject): Promise<unknown> {
    this.folderChoices++;
    this.folderOptions.push(options);
    return Promise.resolve(this.folder);
  }

  public chooseFilePath(options: JsonObject): Promise<unknown> {
    this.filePathChoices.push(options);
    return Promise.resolve(this.filePath);
  }

  public installCommand(): Promise<boolean> {
    this.commandInstalls++;
    return Promise.resolve(true);
  }

  public readUpdate(): Promise<unknown> {
    return Promise.resolve(this.update);
  }

  public onUpdate(listener: (state: unknown) => void): () => void {
    this.updateListeners.add(listener);
    return () => this.updateListeners.delete(listener);
  }

  public actOnUpdate(action: string): Promise<boolean> {
    this.updateActions.push(action);
    return Promise.resolve(true);
  }

  public publishUpdate(state: unknown): void {
    for (const listener of this.updateListeners)
      listener(state);
  }

  public edit(action: string): Promise<boolean> {
    this.edits.push(action);
    return Promise.resolve(true);
  }

  public setMenuBar(menuBar: JsonObject): void {
    this.menuBars.push(menuBar);
  }

  public onMenuCommand(listener: (id: string) => void): () => void {
    this.menuListeners.add(listener);
    return () => this.menuListeners.delete(listener);
  }

  public chooseMenuCommand(id: string): void {
    for (const listener of this.menuListeners)
      listener(id);
  }

  public readonly browserListeners: Set<() => void> = new Set();
  public readonly browserLinks: IBrowserLink[] = [];

  public onBrowserLinksWaiting(listener: () => void): () => void {
    this.browserListeners.add(listener);
    return () => this.browserListeners.delete(listener);
  }

  public readonly browserRequests: boolean[] = [];

  public browserDefaults(moduleId: string, ask: boolean): Promise<unknown> {
    this.browserRequests.push(ask);
    return Promise.resolve(moduleId === "browser" ? [true, ask ? null : false] : null);
  }

  public chooseBrowserFile(_moduleId: string, _view: string): Promise<unknown> {
    return Promise.resolve(null);
  }

  public takeBrowserLinks(moduleId: string): Promise<unknown> {
    return Promise.resolve(moduleId === "browser" ? this.browserLinks.splice(0) : []);
  }

  public onCommandWaiting(listener: () => void): () => void {
    this.commandListeners.add(listener);
    return () => this.commandListeners.delete(listener);
  }

  public onFileDialogOpened(listener: () => void): () => void {
    this.fileDialogListeners.add(listener);
    return () => this.fileDialogListeners.delete(listener);
  }

  public onHoldInput(listener: (isHeld: boolean, moduleIds: unknown) => void): () => void {
    this.holdListeners.add(listener);
    return () => this.holdListeners.delete(listener);
  }

  public holdInput(isHeld: boolean, moduleIds: unknown = []): void {
    for (const listener of this.holdListeners)
      listener(isHeld, moduleIds);
  }

  public onApplySwitch(listener: (turn: number) => void): () => void {
    this.applyListeners.add(listener);
    return () => this.applyListeners.delete(listener);
  }

  public applySwitch(turn: number): void {
    for (const listener of this.applyListeners)
      listener(turn);
  }

  public onQuitQuestion(listener: (question: unknown) => void): () => void {
    this.quitListeners.add(listener);
    return () => this.quitListeners.delete(listener);
  }

  public onUpdateFailure(listener: (reason: unknown) => void): () => void {
    this.updateFailureListeners.add(listener);
    return () => this.updateFailureListeners.delete(listener);
  }

  public tellUpdateFailure(reason: unknown): void {
    for (const listener of this.updateFailureListeners)
      listener(reason);
  }

  public notifyQuitShown(): void {
    this.quitsShown++;
  }

  public answerQuit(choice: string, number: number): Promise<boolean> {
    this.quitNumbers.push(number);
    this.quitAnswers.push(choice);
    return Promise.resolve(true);
  }

  public readTrayAvailable(): Promise<unknown> {
    return this.trayAvailable;
  }

  public onTrayAvailable(listener: (isAvailable: unknown) => void): () => void {
    this.trayListeners.add(listener);
    return () => this.trayListeners.delete(listener);
  }

  public changeTrayAvailable(isAvailable: unknown): void {
    for (const listener of this.trayListeners)
      listener(isAvailable);
  }

  public readNotificationsBlocked(): Promise<unknown> {
    return this.notificationsBlocked;
  }

  public onNotificationsBlocked(listener: (isBlocked: unknown) => void): () => void {
    this.blockListeners.add(listener);
    return () => this.blockListeners.delete(listener);
  }

  public changeNotificationsBlocked(isBlocked: unknown): void {
    for (const listener of this.blockListeners)
      listener(isBlocked);
  }

  public openNotificationSettings(): Promise<boolean> {
    this.notificationSettingsOpened++;
    return Promise.resolve(true);
  }

  public readFullScreen(): Promise<unknown> {
    return this.fullScreen;
  }

  public onFullScreen(listener: (isFullScreen: unknown) => void): () => void {
    this.fullScreenListeners.add(listener);
    return () => this.fullScreenListeners.delete(listener);
  }

  public changeFullScreen(isFullScreen: unknown): void {
    for (const listener of this.fullScreenListeners)
      listener(isFullScreen);
  }

  public readMaximized(): Promise<unknown> {
    return this.maximized;
  }

  public onMaximized(listener: (isMaximized: unknown) => void): () => void {
    this.maximizedListeners.add(listener);
    return () => this.maximizedListeners.delete(listener);
  }

  public readInFront(): Promise<unknown> {
    return this.inFront;
  }

  public onInFront(listener: (isInFront: unknown) => void): () => void {
    this.inFrontListeners.add(listener);
    return () => this.inFrontListeners.delete(listener);
  }

  public placeMicrophone(place: JsonObject | null): void {
    this.microphonePlaces.push(place);
  }

  public stopMicrophone(): void {
    this.microphoneStops++;
  }

  public readMicrophone(): Promise<unknown> {
    return this.microphone;
  }

  public onMicrophoneState(listener: (state: unknown) => void): () => void {
    this.microphoneStateListeners.add(listener);
    return () => this.microphoneStateListeners.delete(listener);
  }

  public onMicrophoneLevel(listener: (level: unknown) => void): () => void {
    this.microphoneLevelListeners.add(listener);
    return () => this.microphoneLevelListeners.delete(listener);
  }

  public changeMicrophone(state: unknown): void {
    for (const listener of this.microphoneStateListeners)
      listener(state);
  }

  public hearMicrophone(level: unknown): void {
    for (const listener of this.microphoneLevelListeners)
      listener(level);
  }

  public changeInFront(isInFront: unknown): void {
    for (const listener of this.inFrontListeners)
      listener(isInFront);
  }

  public changeMaximized(isMaximized: unknown): void {
    for (const listener of this.maximizedListeners)
      listener(isMaximized);
  }

  public actOnWindow(action: string): Promise<unknown> {
    this.windowActions.push(action);
    return Promise.resolve(this.windowAnswer);
  }

  public readOtherWindows(): Promise<unknown> {
    return this.otherWindows;
  }

  public onOtherWindows(listener: (windows: unknown) => void): () => void {
    this.otherWindowsListeners.add(listener);
    return () => this.otherWindowsListeners.delete(listener);
  }

  public changeOtherWindows(windows: unknown): void {
    for (const listener of this.otherWindowsListeners)
      listener(windows);
  }

  public moveWindow(x: number, y: number): Promise<boolean> {
    this.windowMoves.push([x, y]);
    return Promise.resolve(true);
  }

  public hasActiveDownloads(): Promise<boolean> {
    return Promise.resolve(this.isDownloading);
  }

  public readWebViewMoveLosses(moduleId: string, view: string): Promise<unknown> {
    this.moveLossReads.push(`${moduleId}/${view}`);
    return Promise.resolve(this.moveLosses);
  }

  public dragTabs(point: unknown): Promise<boolean> {
    this.tabPoints.push(point);
    return Promise.resolve(this.isOverOther && point !== null);
  }

  public moveTabs(move: unknown): Promise<boolean> {
    this.tabMoves.push(move);
    return Promise.resolve(this.areTabsTaken);
  }

  public onTabsOver(listener: (point: unknown) => void): () => void {
    this.tabsOverListeners.add(listener);
    return () => this.tabsOverListeners.delete(listener);
  }

  public dragTabsOver(point: unknown): void {
    for (const listener of this.tabsOverListeners)
      listener(point);
  }

  public onTabsArrived(listener: (arrival: unknown) => void): () => void {
    this.tabsArrivedListeners.add(listener);
    return () => this.tabsArrivedListeners.delete(listener);
  }

  public bringTabs(arrival: unknown): void {
    for (const listener of this.tabsArrivedListeners)
      listener(arrival);
  }

  public claimTabsArrived(id: string): Promise<boolean> {
    this.tabClaims.push(id);
    return Promise.resolve(this.isStillWaiting);
  }

  public answerTabsArrived(id: string, layout: JsonObject | null): Promise<boolean> {
    this.tabAnswers.push([id, !Object.isNull(layout)]);
    if (!Object.isNull(layout))
      this.arrivedLayouts.push(layout);
    return Promise.resolve(!Object.isNull(layout) && this.isAnswerInTime);
  }

  public takeCommand(): Promise<unknown> {
    this.commandTakes++;
    const command = this.waitingCommands.shift();
    return Promise.resolve(Object.isUndefined(command) ? null : command);
  }

  public takeOpenPath(hasOpener: boolean): Promise<unknown> {
    this.openPathTakes.push(hasOpener);
    const path = this.openPath;
    this.openPath = null;
    return Promise.resolve(path);
  }

  public openWebView(moduleId: string, pane: JsonObject, profileKey: string, name: string | null, downloads: JsonObject, history: JsonObject,
    allowInspect: boolean): Promise<unknown> {
    const { startAddress, startsMuted, ...rules } = history;
    const choice = `${downloads["choice"] === "Refuse" ? String.empty : ` downloads ${Object.values(downloads).join(" ")}`}${Object.values(history).some(t => t !== null && t !== false) ? ` history ${Object.values(rules).join(" ")}${Object.isNullOrUndefined(startAddress) ? String.empty : ` starting at ${String(startAddress)}`}${startsMuted === true ? " muted" : String.empty}` : String.empty}`;
    this.webViewCalls.push(`open ${moduleId} ${JSON.stringify(pane)} ${profileKey}${Object.isNull(name) ? String.empty : ` as ${name}`}${choice}${allowInspect ? " with developer tools" : String.empty}`);
    if (!this.isWebViewOpened)
      return Promise.resolve(null);
    this.webViewCount += 1;
    return Promise.resolve({ view: { id: String(this.webViewCount), module: moduleId, pane, profileKey }, partition: this.webViewPartition, ...Object.isUndefined(this.openedViewKeys) ? {} : { keys: this.openedViewKeys },
      ...this.isHistoryDeclared ? { history: true } : {} });
  }

  public listWebViewDownloads(moduleId: string): Promise<unknown> {
    this.webViewCalls.push(`downloads ${moduleId}`);
    return Promise.resolve(this.webViewDownloads);
  }

  public actOnWebViewDownload(moduleId: string, download: string, action: string): Promise<boolean> {
    this.webViewCalls.push(`download ${moduleId} ${download} ${action}`);
    return Promise.resolve(this.isDownloadActed);
  }

  public setWebViewDownloads(moduleId: string, view: string, choice: string): Promise<boolean> {
    this.webViewCalls.push(`set-downloads ${moduleId} ${view} ${choice}`);
    return Promise.resolve(this.isDownloadsSet);
  }

  public answerWebViewPermission(moduleId: string, view: string, question: string, answer: string): Promise<boolean> {
    this.webViewCalls.push(`permission ${moduleId} ${view} ${question} ${answer}`);
    return Promise.resolve(this.isPermissionTaken);
  }

  public answerWebViewSecurityKey(moduleId: string, view: string, request: string, account: string | null): Promise<boolean> {
    this.webViewCalls.push(`security-key ${moduleId} ${view} ${request} ${account}`);
    return Promise.resolve(true);
  }

  public readWebViewPermissions(moduleId: string, profileKey: string): Promise<unknown> {
    this.webViewCalls.push(`permissions ${moduleId} ${profileKey}`);
    return Promise.resolve(this.webViewPermissions);
  }

  public setWebViewPermission(moduleId: string, profileKey: string, choice: unknown): Promise<boolean> {
    this.webViewCalls.push(`set-permission ${moduleId} ${profileKey} ${JSON.stringify(choice)}`);
    return Promise.resolve(this.isPermissionTaken);
  }

  public clearWebViewPermissions(moduleId: string, profileKey: string, origin: string | null): Promise<boolean> {
    this.webViewCalls.push(`clear-permissions ${moduleId} ${profileKey} ${origin}`);
    return Promise.resolve(this.isPermissionTaken);
  }

  public answerWebViewAppLink(moduleId: string, view: string, question: string, isOpened: boolean): Promise<boolean> {
    this.webViewCalls.push(`app-link ${moduleId} ${view} ${question} ${isOpened}`);
    return Promise.resolve(true);
  }

  public muteWebView(moduleId: string, view: string, isMuted: boolean): Promise<boolean> {
    this.webViewCalls.push(`mute ${moduleId} ${view} ${isMuted}`);
    return Promise.resolve(true);
  }

  public openUntrustedWebView(moduleId: string, view: string, question: string): Promise<boolean> {
    this.webViewCalls.push(`untrusted ${moduleId} ${view} ${question}`);
    return Promise.resolve(true);
  }

  public answerWebViewSignIn(moduleId: string, view: string, question: string, name: string | null, password: string | null): Promise<boolean> {
    this.webViewCalls.push(`sign-in ${moduleId} ${view} ${question} ${name} ${password}`);
    return Promise.resolve(true);
  }

  public attachWebView(moduleId: string, view: string, contentsId: number): Promise<unknown> {
    this.webViewCalls.push(`attach ${moduleId} ${view} ${contentsId}`);
    return this.webViewAttached;
  }

  public navigateWebView(moduleId: string, view: string, url: string, isOpening: boolean, countsAsPress: boolean, keepsAsking: boolean, opensLocal: boolean,
    pageOrigin?: string | null, form?: string, isTyped?: boolean, linkPress?: string): Promise<unknown> {
    this.webViewCalls.push(`${isOpening ? "open-navigate" : "navigate"} ${moduleId} ${view} ${url}${countsAsPress ? " pressed" : String.empty}${keepsAsking ? " asking" : String.empty}${opensLocal ? " local" : String.empty}${Object.isUndefined(pageOrigin) ? String.empty : ` of ${pageOrigin}`}${Object.isUndefined(form) ? String.empty : ` with ${form}`}${isTyped === true ? " typed" : String.empty}${Object.isUndefined(linkPress) ? String.empty : ` link ${linkPress}`}`);
    return Promise.resolve(this.webViewAnswer);
  }

  public actOnWebView(moduleId: string, view: string, action: string): Promise<unknown> {
    this.webViewCalls.push(`act ${moduleId} ${view} ${action}`);
    return Promise.resolve(this.webViewAnswer);
  }

  public actOnWebViewMenu(moduleId: string, view: string, number: number, action: string, suggestion?: string): Promise<boolean> {
    this.webViewCalls.push(`menu ${moduleId} ${view} ${number} ${action} ${suggestion ?? "none"}`);
    return Promise.resolve(true);
  }

  public leaveWebViewMenu(moduleId: string, view: string, number: number): Promise<boolean> {
    this.webViewCalls.push(`leave menu ${moduleId} ${view} ${number}`);
    return Promise.resolve(true);
  }

  public openDeveloperTools(moduleId: string, view: string, dock?: string): Promise<boolean> {
    this.webViewCalls.push(["open-developer-tools", moduleId, view, ...dock === undefined ? [] : [dock]].join(" "));
    return Promise.resolve(this.developerToolsAnswer);
  }

  public placeDeveloperTools(moduleId: string, view: string, place: unknown, isAway: boolean): Promise<boolean> {
    this.webViewCalls.push(`place-developer-tools ${moduleId} ${view} ${JSON.stringify(place)} ${isAway}`);
    return Promise.resolve(true);
  }

  public showDeveloperToolsPart(moduleId: string, view: string, part: unknown): Promise<boolean> {
    this.webViewCalls.push(`part-developer-tools ${moduleId} ${view} ${JSON.stringify(part)}`);
    return Promise.resolve(true);
  }

  public captureDeveloperTools(moduleId: string, view: string): Promise<unknown> {
    this.webViewCalls.push(`capture-developer-tools ${moduleId} ${view}`);
    return Promise.resolve(this.developerToolsPicture);
  }

  public keepDeveloperToolsShare(dock: string, share: number): void {
    this.webViewCalls.push(`keep-developer-tools ${dock} ${share}`);
  }

  public closeDeveloperTools(moduleId: string, view: string): Promise<boolean> {
    this.webViewCalls.push(`close-developer-tools ${moduleId} ${view}`);
    return Promise.resolve(this.developerToolsAnswer);
  }

  public pasteIntoWebView(moduleId: string, view: string): Promise<boolean> {
    this.webViewCalls.push(`paste ${moduleId} ${view}`);
    return Promise.resolve(this.webViewPasteAnswer);
  }

  public setDeveloperToolsLook(look: JsonObject): void {
    this.developerToolsLooks.push(look);
  }

  public placeLayer(name: string, place: JsonObject | null): void {
    this.layerPlaces.push([name, place]);
  }

  public onCoveredAreas(listener: (areas: unknown) => void): () => void {
    this.coveredListeners.add(listener);
    return () => this.coveredListeners.delete(listener);
  }

  public cover(...areas: readonly JsonObject[]): void {
    for (const listener of this.coveredListeners)
      listener({ areas });
  }

  public zoomWebView(moduleId: string, view: string, change: string | number | JsonObject | null): Promise<unknown> {
    this.webViewCalls.push(`zoom ${moduleId} ${view} ${Object.isPlainObject(change) ? JSON.stringify(change) : String(change)}`);
    return Promise.resolve(this.webViewZoom);
  }

  public findInWebView(moduleId: string, view: string, request: string | JsonObject): Promise<unknown> {
    this.webViewCalls.push(`find ${moduleId} ${view} ${JSON.stringify(request)}`);
    return this.webViewFound;
  }

  public closeWebView(moduleId: string, view: string, keepsSession: boolean): void {
    this.webViewCalls.push(`close ${moduleId} ${view}${keepsSession ? " keeping its session" : String.empty}`);
  }

  public checkWebViewPage(moduleId: string, view: string, isLast: boolean): Promise<unknown> {
    this.webViewPageChecks.push(`${isLast ? "last check" : "check"} ${moduleId} ${view}`);
    return this.webViewWithoutPage;
  }

  public sleepWebView(moduleId: string, view: string, isOnlyAsked: boolean): Promise<unknown> {
    this.webViewCalls.push(`sleep ${moduleId} ${view} ${isOnlyAsked}`);
    return this.webViewSleep;
  }

  public keepWebViewPanes(panes: readonly JsonObject[]): void {
    this.webViewPanes.push(JSON.stringify(panes));
  }

  public keepWebViews(views: readonly (readonly [string, string])[]): unknown {
    this.webViewCalls.push(`keep ${views.map(([moduleId, view]) => `${moduleId} ${view}`).join(", ")}`);
    return true;
  }

  public expectWebView(moduleId: string, view: string): unknown {
    this.webViewCalls.push(`expect ${moduleId} ${view}`);
    return true;
  }

  public setWebViewShortcuts(keys: readonly string[]): void {
    this.webViewKeys.push(keys);
  }

  public setAppShortcuts(shortcuts: JsonObject): void {
    this.appShortcuts.push(shortcuts);
  }

  public onWebViewEvent(listener: (event: unknown) => void): () => void {
    this.webViewListeners.add(listener);
    return () => this.webViewListeners.delete(listener);
  }

  public publishWebViewEvent(event: unknown): void {
    for (const listener of this.webViewListeners)
      listener(event);
  }

  public onWebViewShortcut(listener: (stroke: unknown) => void): () => void {
    this.webViewShortcutListeners.add(listener);
    return () => this.webViewShortcutListeners.delete(listener);
  }

  public publishWebViewShortcut(stroke: unknown): void {
    for (const listener of this.webViewShortcutListeners)
      listener(stroke);
  }

  public answerWebViewShortcut(press: unknown, hasRun: boolean | "waiting" | "closePopUp"): void {
    this.shortcutAnswers.push([press, hasRun]);
  }

  public onWebViewInput(listener: (input: unknown) => void): () => void {
    this.webViewInputListeners.add(listener);
    return () => this.webViewInputListeners.delete(listener);
  }

  public publishWebViewInput(input: unknown): void {
    for (const listener of this.webViewInputListeners)
      listener(input);
  }

  public onHistoryPress(listener: (press: unknown) => void): () => void {
    this.historyPressListeners.add(listener);
    return () => this.historyPressListeners.delete(listener);
  }

  public publishHistoryPress(press: unknown): void {
    for (const listener of this.historyPressListeners)
      listener(press);
  }

  public releaseWebViewFocus(moduleId: string, view: string): void {
    this.webViewCalls.push(`release ${moduleId} ${view}`);
  }

  public pressWebView(moduleId: string, view: string, press: JsonObject): void {
    this.webViewCalls.push(`press ${moduleId} ${view} ${JSON.stringify(press)}`);
  }

  public answerWebViewBox(moduleId: string, view: string, answer: JsonObject): void {
    this.webViewCalls.push(`box ${moduleId} ${view} ${JSON.stringify(answer)}`);
  }

  public watchWebViewDismissal(moduleId: string, view: string, watch: number | null): void {
    this.webViewCalls.push(`dismissal ${moduleId} ${view} ${String(watch)}`);
  }

  public watchWebViewLink(moduleId: string, view: string, isWatched: boolean): void {
    this.webViewCalls.push(`link ${moduleId} ${view} ${String(isWatched)}`);
  }

  public setWebViewShown(moduleId: string, view: string, isShown: boolean): void {
    this.webViewsShown.push(`${moduleId} ${view} ${String(isShown)}`);
  }

  public setWebViewSelected(moduleId: string, view: string, isSelected: boolean): void {
    this.webViewsSelected.push(`${moduleId} ${view} ${String(isSelected)}`);
  }

  public logModule(moduleId: string, message: string): void {
    this.logged.push(`${moduleId}: ${message}`);
  }

  public logError(moduleId: string | null, text: string): void {
    this.errorsLogged.push([moduleId, text]);
  }

  public writeStartupPhase(phase: string, at: number): void {
    this.startupPhases.push(new WrittenStartupPhase(phase, at));
  }

  public askToQuit(question: unknown): void {
    for (const listener of this.quitListeners)
      listener(question);
  }

  public publishCommandWaiting(): void {
    for (const listener of this.commandListeners)
      listener();
  }

  public publishFileDialogOpened(): void {
    for (const listener of this.fileDialogListeners)
      listener();
  }

  public publishEvent(name: string, payload: unknown): void {
    for (const listener of this.eventListeners)
      listener(name, payload);
  }

  public publishStartup(state: unknown): void {
    for (const listener of this.startupListeners)
      listener(state);
  }

  public requestUpdateSave(requestId: string, moduleIds?: readonly string[]): void {
    for (const listener of this.updateSaveListeners)
      listener(requestId, moduleIds);
  }

  public requestClose(requestId: string, kind: string = "Close"): void {
    for (const listener of this.listeners)
      listener(requestId, kind);
  }
}
