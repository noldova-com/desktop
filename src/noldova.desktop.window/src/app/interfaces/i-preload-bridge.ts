/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject, JsonValue } from "@noldova/context.json";

export interface IPreloadBridge {
  readonly platform: string;
  readonly processor: string;
  readonly appearance: unknown;
  readonly isManyWindows: boolean;
  readonly isTimingStartup: boolean;
  readonly windowKey: string;
  readonly canBeTranslucent: boolean;
  readonly isElevated: boolean;

  notifyReady(appearance: JsonObject): void;
  notifyAppearance(appearance: JsonObject): void;
  onCloseRequest(listener: (requestId: string, kind: string) => void): () => void;
  answerClose(requestId: string, isSaved: boolean, failures: unknown): Promise<boolean>;
  holdClose(requestId: string): Promise<boolean>;

  setUnsavedText(hasUnsavedText: boolean): Promise<boolean>;
  keepTexts(texts: unknown, isComplete: boolean): Promise<boolean>;
  readKeptTexts(moduleId: string): Promise<unknown>;
  forgetKeptText(moduleId: string, key: string): Promise<boolean>;
  onUpdateSaveRequest(listener: (requestId: string) => void): () => void;
  answerUpdateSave(requestId: string, problems: readonly string[]): Promise<boolean>;
  readStartup(): Promise<unknown>;
  onStartup(listener: (state: unknown) => void): () => void;
  actOnStartup(action: string): Promise<boolean>;
  readLayout(): Promise<unknown>;
  writeLayout(layout: JsonObject, otherwise?: JsonObject, move?: string): Promise<unknown>;
  request(method: string, payload: JsonValue, id: number): Promise<unknown>;
  cancelRequest(id: number): void;
  onEvent(listener: (name: string, payload: unknown) => void): () => void;
  readBuild(): Promise<unknown>;
  copyText(text: string): Promise<boolean>;
  copyImage(bytes: Uint8Array): Promise<boolean>;
  openLogFolder(): Promise<boolean>;
  openBackupsFolder(): Promise<boolean>;
  openLicenses(): Promise<boolean>;
  copyDetails(text: string): Promise<boolean>;
  openLink(url: string): Promise<boolean>;
  showInFolder(path: string): Promise<unknown>;
  openFile(path: string): Promise<unknown>;
  chooseFolder(options: JsonObject): Promise<unknown>;
  chooseFilePath(options: JsonObject): Promise<unknown>;
  saveFile(name: string, bytes: Uint8Array): Promise<unknown>;
  chooseFiles(moduleId: string, options: JsonObject): Promise<unknown>;
  grantFiles(moduleId: string, files: readonly File[], options: JsonObject): Promise<unknown>;
  installCommand(): Promise<boolean>;
  readUpdate(): Promise<unknown>;
  onUpdate(listener: (state: unknown) => void): () => void;
  actOnUpdate(action: string): Promise<boolean>;
  keepAppearance(preferences: JsonObject): void;
  readSpelling(): Promise<unknown>;
  keepSpelling(isChecking: boolean, languages: readonly string[]): void;
  onFieldMenu(listener: (request: unknown) => void): () => void;
  replaceMisspelling(text: string): Promise<boolean>;
  addToDictionary(word: string): Promise<boolean>;
  edit(action: string): Promise<boolean>;
  setMenuBar(menuBar: JsonObject): void;
  onMenuCommand(listener: (id: string) => void): () => void;
  onBrowserLinksWaiting(listener: () => void): () => void;
  browserDefaults(moduleId: string, ask: boolean): Promise<unknown>;
  chooseBrowserFile(moduleId: string, view: string): Promise<unknown>;
  takeBrowserLinks(moduleId: string): Promise<unknown>;
  onCommandWaiting(listener: () => void): () => void;
  onFileDialogOpened(listener: () => void): () => void;
  onQuitQuestion(listener: (question: unknown) => void): () => void;
  onUpdateFailure(listener: (reason: unknown) => void): () => void;
  notifyQuitShown(): void;
  answerQuit(choice: string): Promise<boolean>;
  readTrayAvailable(): Promise<unknown>;
  onTrayAvailable(listener: (isAvailable: unknown) => void): () => void;
  readNotificationsBlocked(): Promise<unknown>;
  onNotificationsBlocked(listener: (isBlocked: unknown) => void): () => void;
  openNotificationSettings(): Promise<boolean>;
  readFullScreen(): Promise<unknown>;
  onFullScreen(listener: (isFullScreen: unknown) => void): () => void;
  readMaximized(): Promise<unknown>;
  onMaximized(listener: (isMaximized: unknown) => void): () => void;
  readInFront(): Promise<unknown>;
  onInFront(listener: (isInFront: unknown) => void): () => void;
  placeMicrophone(place: JsonObject | null): void;
  stopMicrophone(): void;
  readMicrophone(): Promise<unknown>;
  onMicrophoneState(listener: (state: unknown) => void): () => void;
  onMicrophoneLevel(listener: (level: unknown) => void): () => void;
  actOnWindow(action: string): Promise<unknown>;
  readOtherWindows(): Promise<unknown>;
  onOtherWindows(listener: (windows: unknown) => void): () => void;
  moveWindow(x: number, y: number): Promise<boolean>;
  dragTabs(point: unknown): Promise<boolean>;
  moveTabs(move: unknown): Promise<boolean>;
  onTabsOver(listener: (point: unknown) => void): () => void;
  onTabsArrived(listener: (arrival: unknown) => void): () => void;
  claimTabsArrived(id: string): Promise<boolean>;
  answerTabsArrived(id: string, layout: JsonObject | null): Promise<boolean>;
  takeCommand(): Promise<unknown>;
  takeOpenPath(hasOpener: boolean): Promise<unknown>;
  openWebView(moduleId: string, pane: JsonObject, profileKey: string, name: string | null, downloads: JsonObject, history: JsonObject,
    allowInspect: boolean): Promise<unknown>;
  listWebViewDownloads(moduleId: string): Promise<unknown>;
  actOnWebViewDownload(moduleId: string, download: string, action: string): Promise<boolean>;
  setWebViewDownloads(moduleId: string, view: string, choice: string): Promise<boolean>;
  answerWebViewPermission(moduleId: string, view: string, question: string, answer: string): Promise<boolean>;
  answerWebViewSecurityKey(moduleId: string, view: string, request: string, account: string | null): Promise<boolean>;
  readWebViewPermissions(moduleId: string, profileKey: string): Promise<unknown>;
  setWebViewPermission(moduleId: string, profileKey: string, choice: unknown): Promise<boolean>;
  clearWebViewPermissions(moduleId: string, profileKey: string, origin: string | null): Promise<boolean>;
  attachWebView(moduleId: string, view: string, contentsId: number): Promise<unknown>;
  navigateWebView(moduleId: string, view: string, url: string, isOpening: boolean, countsAsPress: boolean, keepsAsking: boolean, opensLocal: boolean,
    pageOrigin?: string | null, form?: string): Promise<unknown>;
  actOnWebView(moduleId: string, view: string, action: string): Promise<unknown>;
  actOnWebViewMenu(moduleId: string, view: string, number: number, action: string, suggestion?: string): Promise<boolean>;
  leaveWebViewMenu(moduleId: string, view: string, number: number): Promise<boolean>;
  openDeveloperTools(moduleId: string, view: string, dock?: string): Promise<boolean>;
  placeDeveloperTools(moduleId: string, view: string, place: unknown, isAway: boolean): Promise<boolean>;
  showDeveloperToolsPart(moduleId: string, view: string, part: unknown): Promise<boolean>;
  captureDeveloperTools(moduleId: string, view: string): Promise<unknown>;
  keepDeveloperToolsShare(dock: string, share: number): void;
  closeDeveloperTools(moduleId: string, view: string): Promise<boolean>;
  pasteIntoWebView(moduleId: string, view: string): Promise<boolean>;
  setDeveloperToolsLook(look: JsonObject): void;
  placeLayer(name: string, place: JsonObject | null): void;
  onCoveredAreas(listener: (areas: unknown) => void): () => void;
  zoomWebView(moduleId: string, view: string, change: string | number | JsonObject | null): Promise<unknown>;
  findInWebView(moduleId: string, view: string, request: string | JsonObject): Promise<unknown>;
  closeWebView(moduleId: string, view: string, keepsSession: boolean): void;
  checkWebViewPage(moduleId: string, view: string, isLast: boolean): Promise<unknown>;
  sleepWebView(moduleId: string, view: string, isOnlyAsked: boolean): Promise<unknown>;
  readWebViewMoveLosses(moduleId: string, view: string): Promise<unknown>;
  hasActiveDownloads(): Promise<boolean>;
  keepWebViewPanes(panes: readonly JsonObject[]): void;
  keepWebViews(views: readonly (readonly [string, string])[]): unknown;
  expectWebView(moduleId: string, view: string): unknown;
  setWebViewShortcuts(keys: readonly string[]): void;
  setAppShortcuts(shortcuts: JsonObject): void;
  onWebViewEvent(listener: (event: unknown) => void): () => void;
  onWebViewShortcut(listener: (stroke: unknown) => void): () => void;
  answerWebViewShortcut(press: unknown, hasRun: boolean): void;
  onWebViewInput(listener: (input: unknown) => void): () => void;
  onHistoryPress(listener: (press: unknown) => void): () => void;
  releaseWebViewFocus(moduleId: string, view: string): void;
  pressWebView(moduleId: string, view: string, press: JsonObject): void;
  answerWebViewBox(moduleId: string, view: string, answer: JsonObject): void;
  watchWebViewDismissal(moduleId: string, view: string, watch: number | null): void;
  watchWebViewLink(moduleId: string, view: string, isWatched: boolean): void;
  setWebViewShown(moduleId: string, view: string, isShown: boolean): void;
  logModule(moduleId: string, message: string): void;
  logError(moduleId: string | null, text: string): void;
  writeStartupPhase(phase: string, at: number): void;
}
