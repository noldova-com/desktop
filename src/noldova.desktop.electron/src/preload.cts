/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import electron = require("electron");
import type { IpcRendererEvent } from "electron";

import type { IPreloadChannels } from "./interfaces/i-preload-channels.js";
import type { IPreloadSettings } from "./interfaces/i-preload-settings.js";

class Preload {
  private static readonly SETTINGS_ARGUMENT: string = "--desktop-preload=";
  private static readonly SETTINGS_MISSING: string = "The window was opened without its preload settings.";
  private static readonly SETTINGS_NOT_OBJECT: string = "The window's preload settings are not an object: ";
  private static readonly SETTING_MISSING: string = "The window's preload settings have no valid ";
  private static readonly REPLY_NOT_BOOLEAN: string = "The main process answered with something other than true or false on ";
  private static readonly FILE_REFUSED: string = "A file could not be offered, because its path could not be read: ";
  private static readonly PAGE_BYTES: number = 16;
  private static readonly HEX_RADIX: number = 16;
  private static readonly HEX_WIDTH: number = 2;
  private static readonly HEX_PAD: string = "0";
  private static readonly NO_SEPARATOR: string = "";
  private static readonly PAGE_ELEMENT: string = "webview";
  private static readonly MOVED_CALLBACK: string = "connectedMoveCallback";
  private static readonly STORAGE_MOVED_KEY: string = "desktop.fileOriginStorageMoved";
  private static readonly STORAGE_MOVED: string = "true";
  private static readonly STORAGE_NOT_MOVED: string = "The window's localStorage under file:// couldn't be copied: ";

  private readonly bridge: string;
  private readonly pastedByteLimit: number;
  private readonly appearance: unknown;
  private readonly isManyWindows: boolean;
  private readonly isTimingStartup: boolean;
  private readonly windowKey: string;
  private readonly canBeTranslucent: boolean;
  private readonly isElevated: boolean;
  private readonly channels: ReadonlyMap<string, unknown>;
  private readonly page: string;

  public constructor(argv: readonly string[]) {
    const settings = Preload.readSettings(argv);
    this.bridge = Preload.readText(settings, "bridge");
    this.pastedByteLimit = Preload.readCount(settings, "pastedByteLimit");
    this.appearance = settings.get("appearance" satisfies keyof IPreloadSettings) ?? null;
    this.isManyWindows = settings.get("isManyWindows" satisfies keyof IPreloadSettings) === true;
    this.isTimingStartup = settings.get("isTimingStartup" satisfies keyof IPreloadSettings) === true;
    this.windowKey = Preload.readKey(settings);
    this.canBeTranslucent = settings.get("canBeTranslucent" satisfies keyof IPreloadSettings) === true;
    this.isElevated = settings.get("isElevated" satisfies keyof IPreloadSettings) === true;
    this.channels = Preload.toMap(settings.get("channels" satisfies keyof IPreloadSettings), Preload.SETTINGS_ARGUMENT);
    this.page = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(Preload.PAGE_BYTES)),
      t => t.toString(Preload.HEX_RADIX).padStart(Preload.HEX_WIDTH, Preload.HEX_PAD)).join(Preload.NO_SEPARATOR);
  }

  public startPage(): void {
    this.sendSync("page", this.page);
  }

  public takeFileOriginStorage(): void {
    try {
      const storage = globalThis.localStorage;
      if (storage.getItem(Preload.STORAGE_MOVED_KEY) !== null) {
        this.send("windowStorageKept");
        return;
      }
      const entries: unknown = this.sendSync("fileOriginStorage");
      if (!Array.isArray(entries))
        return;
      for (const entry of entries) {
        if (typeof entry !== "object" || entry === null || !("key" in entry) || !("value" in entry))
          continue;
        const { key, value } = entry;
        if (typeof key === "string" && typeof value === "string" && storage.getItem(key) === null)
          storage.setItem(key, value);
      }
      storage.setItem(Preload.STORAGE_MOVED_KEY, Preload.STORAGE_MOVED);
      this.send("windowStorageKept");
    }
    catch (error: unknown) {
      this.send("windowError", null, `${Preload.STORAGE_NOT_MOVED}${String(error)}`);
    }
  }

  public keepMovedPages(): void {
    electron.contextBridge.executeInMainWorld({
      args: [Preload.PAGE_ELEMENT, Preload.MOVED_CALLBACK],
      func: (element: string, callback: string): void => {
        const { prototype } = CustomElementRegistry;
        const define = prototype.define;
        prototype.define = function (name: string, type: CustomElementConstructor, options?: ElementDefinitionOptions): void {
          if (name === element) {
            prototype.define = define;
            Reflect.set(type.prototype, callback, () => undefined);
          }
          define.call(this, name, type, options);
        };
      }
    });
  }

  public expose(): void {
    electron.contextBridge.exposeInMainWorld(this.bridge, {
      platform: process.platform,
      processor: process.arch,
      appearance: this.appearance,
      isManyWindows: this.isManyWindows,
      isTimingStartup: this.isTimingStartup,
      windowKey: this.windowKey,
      canBeTranslucent: this.canBeTranslucent,
      isElevated: this.isElevated,
      notifyReady: (appearance: unknown): void => this.send("ready", appearance),
      notifyAppearance: (appearance: unknown): void => this.send("appearance", appearance),
      onCloseRequest: (listener: (requestId: string, kind: string) => void): (() => void) => this.listen("closeRequest", listener),
      answerClose: (requestId: string, isSaved: boolean, failures: unknown): Promise<boolean> => this.askAsync("closeAnswer", requestId, isSaved, failures),
      holdClose: (requestId: string): Promise<boolean> => this.askAsync("closeHold", requestId),
      setUnsavedText: (value: boolean, drafts: readonly string[]): Promise<boolean> => this.askAsync("setUnsavedText", value, drafts),
      keepTexts: (texts: unknown, isComplete: boolean, drafts: readonly string[]): Promise<boolean> => this.askAsync("keepTexts", texts, isComplete, drafts),
      readKeptTexts: (moduleId: string): Promise<unknown> => this.invokeAsync("readKeptTexts", moduleId),
      forgetKeptText: (moduleId: string, key: string): Promise<boolean> => this.askAsync("forgetKeptText", moduleId, key),
      onUpdateSaveRequest: (listener: (requestId: string, moduleIds?: readonly string[]) => void): (() => void) => this.listen("updateSaveRequest", listener),
      answerUpdateSave: (requestId: string, problems: readonly unknown[]): Promise<boolean> => this.askAsync("updateSaveAnswer", requestId, problems),
      takeSwitchTurn: (): Promise<boolean> => this.askAsync("takeSwitchTurn"),
      startTurnOff: (moduleIds: readonly string[]): Promise<boolean> => this.askAsync("startTurnOff", moduleIds),
      saveModules: (): Promise<unknown> => this.invokeAsync("saveModules"),
      commitSwitch: (): Promise<boolean> => this.askAsync("commitSwitch"),
      endSwitchTurn: (isWritten: boolean): Promise<boolean> => this.askAsync("endSwitchTurn", isWritten),
      noteSwitchApplied: (turn: number): void => this.send("noteSwitchApplied", turn),
      readInputHold: (): Promise<unknown> => this.invokeAsync("readInputHold"),
      noteLateText: (): void => this.send("noteLateText"),
      showTurnOff: (): void => this.send("showTurnOff"),
      readStartup: (): Promise<unknown> => this.invokeAsync("readStartup"),
      onStartup: (listener: (state: unknown) => void): (() => void) => this.listen("startupState", listener),
      actOnStartup: (action: string): Promise<boolean> => this.askAsync("startupAction", action),
      readLayout: (): Promise<unknown> => this.invokeAsync("readLayout"),
      writeLayout: (layout: unknown, otherwise?: unknown, move?: unknown): Promise<unknown> => this.invokeAsync("writeLayout", ...otherwise === undefined ? [layout] : [layout, otherwise, move]),
      request: (method: string, payload: unknown, id?: number): Promise<unknown> => this.invokeAsync("request", method, payload, this.page, id),
      cancelRequest: (id: number): void => this.send("cancelRequest", this.page, id),
      onEvent: (listener: (name: string, payload: unknown) => void): (() => void) => this.listen("runtimeEvent", listener),
      readBuild: (): Promise<unknown> => this.invokeAsync("readBuild"),
      copyText: (text: string): Promise<boolean> => this.askAsync("copyText", text),
      copyImage: (bytes: Uint8Array): Promise<boolean> => this.askAsync("copyImage", bytes),
      openLogFolder: (): Promise<boolean> => this.askAsync("openLogFolder"),
      openBackupsFolder: (): Promise<boolean> => this.askAsync("openBackupsFolder"),
      openLicenses: (): Promise<boolean> => this.askAsync("openLicenses"),
      copyDetails: (text: string): Promise<boolean> => this.askAsync("copyDetails", text),
      openLink: (url: string): Promise<boolean> => this.askAsync("openLink", url),
      showInFolder: (path: string): Promise<unknown> => this.invokeAsync("showInFolder", path),
      openFile: (path: string): Promise<unknown> => this.invokeAsync("openFile", path),
      chooseFolder: (options: unknown): Promise<unknown> => this.invokeAsync("chooseFolder", options),
      chooseFilePath: (options: unknown): Promise<unknown> => this.invokeAsync("chooseFilePath", options),
      saveFile: (name: string, bytes: Uint8Array): Promise<unknown> => this.invokeAsync("saveFile", name, bytes),
      chooseFiles: (moduleId: string, options: unknown): Promise<unknown> => this.invokeAsync("chooseFiles", moduleId, options, this.page),
      grantFiles: (moduleId: string, files: readonly File[], options: unknown): Promise<unknown> => this.grantFilesAsync(moduleId, files, options),
      installCommand: (): Promise<boolean> => this.askAsync("installCommand"),
      readUpdate: (): Promise<unknown> => this.invokeAsync("readUpdate"),
      onUpdate: (listener: (state: unknown) => void): (() => void) => this.listen("updateState", listener),
      actOnUpdate: (action: string): Promise<boolean> => this.askAsync("updateAction", action),
      keepAppearance: (preferences: unknown): void => this.send("keepAppearance", preferences),
      readSpelling: (): Promise<unknown> => this.invokeAsync("readSpelling"),
      keepSpelling: (isChecking: boolean, languages: readonly string[]): void => this.send("spelling", isChecking, languages),
      onFieldMenu: (listener: (request: unknown) => void): (() => void) => this.listen("fieldMenu", listener),
      replaceMisspelling: (text: string): Promise<boolean> => this.askAsync("replaceMisspelling", text),
      addToDictionary: (word: string): Promise<boolean> => this.askAsync("addToDictionary", word),
      edit: (action: string): Promise<boolean> => this.askAsync("edit", action),
      setMenuBar: (menuBar: unknown): void => this.send("menuBar", menuBar),
      onMenuCommand: (listener: (id: string) => void): (() => void) => this.listen("menuCommand", listener),
      onBrowserLinksWaiting: (listener: () => void): (() => void) => this.listen("browserLinksWaiting", listener),
      onCommandWaiting: (listener: () => void): (() => void) => this.listen("commandWaiting", listener),
      onFileDialogOpened: (listener: () => void): (() => void) => this.listen("fileDialogOpened", listener),
      onHoldInput: (listener: (isHeld: boolean, moduleIds: unknown) => void): (() => void) => this.listen("holdInput", listener),
      onApplySwitch: (listener: (turn: number) => void): (() => void) => this.listen("applySwitch", listener),
      onQuitQuestion: (listener: (question: unknown) => void): (() => void) => this.listen("quitQuestion", listener),
      onUpdateFailure: (listener: (reason: string) => void): (() => void) => this.listen("updateFailure", listener),
      notifyQuitShown: (): void => this.send("quitShown"),
      answerQuit: (choice: string, number: number): Promise<boolean> => this.askAsync("quitAnswer", choice, number),
      readTrayAvailable: (): Promise<unknown> => this.invokeAsync("readTrayAvailable"),
      onTrayAvailable: (listener: (isAvailable: boolean) => void): (() => void) => this.listen("trayAvailable", listener),
      readNotificationsBlocked: (): Promise<unknown> => this.invokeAsync("readNotificationsBlocked"),
      onNotificationsBlocked: (listener: (isBlocked: boolean) => void): (() => void) => this.listen("notificationsBlocked", listener),
      openNotificationSettings: (): Promise<boolean> => this.askAsync("openNotificationSettings"),
      readFullScreen: (): Promise<unknown> => this.invokeAsync("readFullScreen"),
      onFullScreen: (listener: (isFullScreen: boolean) => void): (() => void) => this.listen("fullScreen", listener),
      readMaximized: (): Promise<unknown> => this.invokeAsync("readMaximized"),
      onMaximized: (listener: (isMaximized: boolean) => void): (() => void) => this.listen("maximized", listener),
      readInFront: (): Promise<unknown> => this.invokeAsync("readInFront"),
      onInFront: (listener: (isInFront: boolean) => void): (() => void) => this.listen("inFront", listener),
      actOnWindow: (action: string): Promise<unknown> => this.invokeAsync("windowAction", action),
      browserDefaults: (moduleId: string, ask: boolean): Promise<unknown> =>
        this.invokeAsync("browserDefaults", moduleId, ask === true && navigator.userActivation.isActive),
      chooseBrowserFile: (moduleId: string, view: string): Promise<unknown> => this.invokeAsync("chooseBrowserFile", moduleId, view),
      takeBrowserLinks: (moduleId: string): Promise<unknown> => this.invokeAsync("takeBrowserLinks", moduleId),
      readOtherWindows: (): Promise<unknown> => this.invokeAsync("readOtherWindows"),
      onOtherWindows: (listener: (windows: unknown) => void): (() => void) => this.listen("otherWindows", listener),
      moveWindow: (x: number, y: number): Promise<boolean> => this.askAsync("moveWindow", x, y),
      dragTabs: (point: unknown): Promise<boolean> => this.askAsync("dragTabs", point),
      moveTabs: (move: unknown): Promise<boolean> => this.askAsync("moveTabs", move),
      onTabsOver: (listener: (point: unknown) => void): (() => void) => this.listen("tabsOver", listener),
      onTabsArrived: (listener: (arrival: unknown) => void): (() => void) => this.listen("tabsArrived", listener),
      claimTabsArrived: (id: string): Promise<boolean> => this.askAsync("tabsArrivedClaim", id),
      answerTabsArrived: (id: string, layout: unknown): Promise<boolean> => this.askAsync("tabsArrivedAnswer", id, layout),
      takeCommand: (): Promise<unknown> => this.invokeAsync("takeCommand"),
      takeOpenPath: (hasOpener: boolean): Promise<unknown> => this.invokeAsync("takeOpenPath", hasOpener),
      openWebView: (moduleId: string, pane: unknown, profileKey: string, name: string | null, downloads?: unknown, history?: unknown,
        allowInspect?: boolean): Promise<unknown> =>
        this.invokeAsync("webViewOpen", moduleId, pane, profileKey, name, downloads, history, allowInspect),
      listWebViewDownloads: (moduleId: string): Promise<unknown> => this.invokeAsync("webViewDownloads", moduleId),
      actOnWebViewDownload: (moduleId: string, download: string, action: string): Promise<boolean> =>
        this.askAsync("webViewDownloadAct", moduleId, download, action),
      setWebViewDownloads: (moduleId: string, view: string, choice: string): Promise<boolean> => this.askAsync("webViewDownloadsSet", moduleId, view, choice),
      answerWebViewPermission: (moduleId: string, view: string, question: string, answer: string): Promise<boolean> =>
        this.askAsync("webViewPermissionAnswer", moduleId, view, question, answer),
      answerWebViewSecurityKey: (moduleId: string, view: string, request: string, account: string | null): Promise<boolean> =>
        this.askAsync("webViewSecurityKeyAnswer", moduleId, view, request, account),
      readWebViewPermissions: (moduleId: string, profileKey: string): Promise<unknown> => this.invokeAsync("webViewPermissions", moduleId, profileKey),
      setWebViewPermission: (moduleId: string, profileKey: string, choice: unknown): Promise<boolean> => this.askAsync("webViewPermissionSet", moduleId, profileKey, choice),
      clearWebViewPermissions: (moduleId: string, profileKey: string, origin: string | null): Promise<boolean> =>
        this.askAsync("webViewPermissionsClear", moduleId, profileKey, origin),
      answerWebViewAppLink: (moduleId: string, view: string, question: string, isOpened: boolean): Promise<boolean> =>
        this.askAsync("webViewAppLinkAnswer", moduleId, view, question, isOpened),
      muteWebView: (moduleId: string, view: string, isMuted: boolean): Promise<boolean> => this.askAsync("webViewMute", moduleId, view, isMuted),
      openUntrustedWebView: (moduleId: string, view: string, question: string): Promise<boolean> => this.askAsync("webViewUntrustedOpen", moduleId, view, question),
      answerWebViewSignIn: (moduleId: string, view: string, question: string, name: string | null, password: string | null): Promise<boolean> =>
        this.askAsync("webViewSignInAnswer", moduleId, view, question, name, password),
      attachWebView: (moduleId: string, view: string, contentsId: number): Promise<unknown> => this.invokeAsync("webViewAttach", moduleId, view, contentsId),
      navigateWebView: (moduleId: string, view: string, url: string, isOpening: boolean, countsAsPress?: boolean, keepsAsking?: boolean,
        opensLocal?: boolean, pageOrigin?: string | null, form?: string, isTyped?: boolean, linkPress?: string): Promise<unknown> =>
        this.invokeAsync("webViewNavigate", moduleId, view, url, isOpening, countsAsPress, keepsAsking, opensLocal, pageOrigin, form, isTyped, linkPress),
      actOnWebView: (moduleId: string, view: string, action: string): Promise<unknown> => this.invokeAsync("webViewAct", moduleId, view, action),
      actOnWebViewMenu: (moduleId: string, view: string, number: number, action: string, suggestion?: string): Promise<boolean> =>
        this.askAsync("webViewMenuAct", moduleId, view, number, action, suggestion),
      leaveWebViewMenu: (moduleId: string, view: string, number: number): Promise<boolean> => this.askAsync("webViewMenuLeave", moduleId, view, number),
      openDeveloperTools: (moduleId: string, view: string, dock?: string): Promise<boolean> => this.askAsync("developerToolsOpen", moduleId, view, dock),
      closeDeveloperTools: (moduleId: string, view: string): Promise<boolean> => this.askAsync("developerToolsClose", moduleId, view),
      pasteIntoWebView: (moduleId: string, view: string): Promise<boolean> => this.askAsync("webViewPaste", moduleId, view),
      placeDeveloperTools: (moduleId: string, view: string, place: unknown, isAway: boolean): Promise<boolean> =>
        this.askAsync("developerToolsPlace", moduleId, view, place, isAway),
      showDeveloperToolsPart: (moduleId: string, view: string, part: unknown): Promise<boolean> => this.askAsync("developerToolsPart", moduleId, view, part),
      captureDeveloperTools: (moduleId: string, view: string): Promise<unknown> => this.invokeAsync("developerToolsPicture", moduleId, view),
      keepDeveloperToolsShare: (dock: string, share: number): void => this.send("developerToolsShare", dock, share),
      setDeveloperToolsLook: (look: unknown): void => this.send("developerToolsLook", look),
      placeLayer: (name: string, place: unknown): void => this.send("layerPlace", name, place),
      placeMicrophone: (place: unknown): void => this.send("microphonePlace", place),
      stopMicrophone: (): void => this.send("microphoneStop"),
      readMicrophone: (): Promise<unknown> => this.invokeAsync("readMicrophone"),
      onMicrophoneState: (listener: (state: unknown) => void): (() => void) => this.listen("microphoneState", listener),
      onMicrophoneLevel: (listener: (level: unknown) => void): (() => void) => this.listen("microphoneLevel", listener),
      onCoveredAreas: (listener: (areas: unknown) => void): (() => void) => this.listen("coveredAreas", listener),
      zoomWebView: (moduleId: string, view: string, change: unknown): Promise<unknown> => this.invokeAsync("webViewZoom", moduleId, view, change),
      findInWebView: (moduleId: string, view: string, request: unknown): Promise<unknown> => this.invokeAsync("webViewFind", moduleId, view, request),
      closeWebView: (moduleId: string, view: string, keepsSession?: boolean): void => this.send("webViewClose", moduleId, view, keepsSession),
      checkWebViewPage: (moduleId: string, view: string, isLast: boolean): Promise<unknown> => this.invokeAsync("webViewPageCheck", moduleId, view, isLast),
      sleepWebView: (moduleId: string, view: string, isOnlyAsked: boolean): Promise<unknown> => this.invokeAsync("webViewSleep", moduleId, view, isOnlyAsked),
      readWebViewMoveLosses: (moduleId: string, view: string): Promise<unknown> => this.invokeAsync("webViewMoveLosses", moduleId, view),
      hasActiveDownloads: (): Promise<boolean> => this.askAsync("activeDownloads"),
      keepWebViewPanes: (panes: readonly unknown[]): void => this.send("webViewPanes", panes),
      keepWebViews: (views: readonly (readonly [string, string])[]): unknown => this.sendSync("webViewKeep", views),
      expectWebView: (moduleId: string, view: string): unknown => this.sendSync("webViewExpect", moduleId, view),
      setWebViewShortcuts: (keys: readonly string[]): void => this.send("webViewShortcuts", keys),
      setAppShortcuts: (shortcuts: unknown): void => this.send("appShortcuts", shortcuts),
      onWebViewEvent: (listener: (event: unknown) => void): (() => void) => this.listen("webViewEvent", listener),
      onWebViewShortcut: (listener: (stroke: unknown) => void): (() => void) => this.listen("webViewShortcut", listener),
      answerWebViewShortcut: (press: unknown, hasRun: unknown): void => this.send("webViewShortcutAnswer", press, hasRun),
      onWebViewInput: (listener: (input: unknown) => void): (() => void) => this.listen("webViewInput", listener),
      onHistoryPress: (listener: (press: unknown) => void): (() => void) => this.listen("historyPress", listener),
      releaseWebViewFocus: (moduleId: string, view: string): void => this.send("webViewFocusRelease", moduleId, view),
      pressWebView: (moduleId: string, view: string, press: unknown): void => this.send("webViewPress", moduleId, view, press),
      answerWebViewBox: (moduleId: string, view: string, answer: unknown): void => this.send("webViewBox", moduleId, view, answer),
      watchWebViewDismissal: (moduleId: string, view: string, watch: unknown): void => this.send("webViewDismissal", moduleId, view, watch),
      watchWebViewLink: (moduleId: string, view: string, isWatched: unknown): void => this.send("webViewLink", moduleId, view, isWatched),
      setWebViewShown: (moduleId: string, view: string, isShown: unknown): void => this.send("webViewShown", moduleId, view, isShown),
      setWebViewSelected: (moduleId: string, view: string, isSelected: unknown): void => this.send("webViewSelected", moduleId, view, isSelected),
      logModule: (moduleId: string, message: string): void => this.send("moduleLog", moduleId, message),
      logError: (moduleId: string | null, text: string): void => this.send("windowError", moduleId, text),
      writeStartupPhase: (phase: string, at: number): void => this.send("startupPhase", phase, at)
    });
  }

  private static toMap(value: unknown, name: string): ReadonlyMap<string, unknown> {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      throw new TypeError(`${Preload.SETTINGS_NOT_OBJECT}${name}`);
    return new Map<string, unknown>(Object.entries(value));
  }

  private static readSettings(argv: readonly string[]): ReadonlyMap<string, unknown> {
    const argument = argv.find(t => t.startsWith(Preload.SETTINGS_ARGUMENT));
    if (argument === undefined)
      throw new Error(Preload.SETTINGS_MISSING);
    const value: unknown = JSON.parse(argument.slice(Preload.SETTINGS_ARGUMENT.length));
    return Preload.toMap(value, Preload.SETTINGS_ARGUMENT);
  }

  private static readText(values: ReadonlyMap<string, unknown>, name: keyof IPreloadSettings | keyof IPreloadChannels): string {
    const value = values.get(name);
    if (typeof value !== "string" || value.length === 0)
      throw new TypeError(`${Preload.SETTING_MISSING}${name}`);
    return value;
  }

  private static readKey(values: ReadonlyMap<string, unknown>): string {
    const value = values.get("windowKey" satisfies keyof IPreloadSettings);
    if (typeof value !== "string" || value.length === 0)
      throw new TypeError(`${Preload.SETTING_MISSING}windowKey`);
    return value;
  }

  private static readCount(values: ReadonlyMap<string, unknown>, name: keyof IPreloadSettings): number {
    const value = values.get(name);
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
      throw new TypeError(`${Preload.SETTING_MISSING}${name}`);
    return value;
  }

  private channel(name: keyof IPreloadChannels): string {
    return Preload.readText(this.channels, name);
  }

  private send(name: keyof IPreloadChannels, ...values: unknown[]): void {
    electron.ipcRenderer.send(this.channel(name), ...values);
  }

  private sendSync(name: keyof IPreloadChannels, ...values: unknown[]): unknown {
    return electron.ipcRenderer.sendSync(this.channel(name), ...values);
  }

  private invokeAsync(name: keyof IPreloadChannels, ...values: unknown[]): Promise<unknown> {
    return electron.ipcRenderer.invoke(this.channel(name), ...values);
  }

  private async askAsync(name: keyof IPreloadChannels, ...values: unknown[]): Promise<boolean> {
    const reply = await this.invokeAsync(name, ...values);
    if (typeof reply !== "boolean")
      throw new TypeError(`${Preload.REPLY_NOT_BOOLEAN}${this.channel(name)}`);
    return reply;
  }

  private listen<T extends unknown[]>(name: keyof IPreloadChannels, listener: (...values: T) => void): () => void {
    const listened = this.channel(name);
    const handler = (_event: IpcRendererEvent, ...values: T): void => listener(...values);
    electron.ipcRenderer.on(listened, handler);
    return () => electron.ipcRenderer.removeListener(listened, handler);
  }

  private async offerAsync(file: File, take: (size: number) => boolean): Promise<unknown> {
    let path: string;
    try {
      path = electron.webUtils.getPathForFile(file);
    }
    catch (error: unknown) {
      if (!(error instanceof TypeError))
        throw error;
      this.send("windowError", null, `${Preload.FILE_REFUSED}${error.message}`);
      return null;
    }
    if (path.length > 0)
      return { name: file.name, type: file.type, path, size: file.size };
    if (!take(file.size))
      return { name: file.name, type: file.type, size: file.size };
    return { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()), size: file.size };
  }

  private async grantFilesAsync(moduleId: string, files: readonly File[], options: unknown): Promise<unknown> {
    let pasted = 0;
    const take = (size: number): boolean => {
      if (pasted + size > this.pastedByteLimit)
        return false;
      pasted += size;
      return true;
    };
    return this.invokeAsync("grantFiles", moduleId, await Promise.all(Array.from(files, t => this.offerAsync(t, take))), options, this.page);
  }
}

const preload = new Preload(process.argv);
preload.startPage();
preload.takeFileOriginStorage();
preload.keepMovedPages();
preload.expose();
