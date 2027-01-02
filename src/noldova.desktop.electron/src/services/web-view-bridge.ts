/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { renameSync, rmSync, rmdirSync } from "node:fs";
import { link, open, rm, rmdir, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { inspect } from "node:util";

import { JsonException, type JsonValue } from "@noldova/context.json";
import {
  type IKeyStroke,
  ShellMethods,
  WebViewAnswered,
  WebViewBlockedPorts,
  WebViewCommand,
  type WebViewDeclaration,
  type WebViewEvent,
  WebViewEventKind,
  WebViewFailure,
  WebViewFailureKind
} from "@noldova/desktop.protocol";

import type { IMainProcessEnvironment } from "../interfaces/i-main-process-environment.js";
import type { IMainProcessOptions } from "../interfaces/i-main-process-options.js";
import { CaughtFailure } from "../models/caught-failure.js";
import { WebViewPoint } from "../models/web-view-point.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import type { FileDialogs } from "./file-dialogs.js";
import type { MainProcessLog } from "./main-process-log.js";
import type { KeyringNotice } from "./keyring-notice.js";
import type { DeveloperToolsPlaceStore } from "./developer-tools-place-store.js";
import { PageFolderReader } from "./page-folder.reader.js";
import type { ProtectedStorage } from "./protected-storage.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import type { ShellOpener } from "./shell-opener.js";
import { SynchronousWait } from "./synchronous-wait.js";
import { WebViewDownloadDialog } from "./web-view-download-dialog.js";
import { WebViewDownloadMark } from "./web-view-download-mark.js";
import { WebViewDownloadRegistry } from "./web-view-download-registry.js";
import type { WebViewEngineFolder } from "./web-view-engine-folder.js";
import { WebViewFileDialog } from "./web-view-file-dialog.js";
import { WebViewFilterCaller } from "./web-view-filter-caller.js";
import { WebViewHost } from "./web-view-host.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";
import { WebViewProfiles } from "./web-view-profiles.js";
import { WebViewSessionStore } from "./web-view-session-store.js";

export class WebViewBridge {
  public readonly host: WebViewHost;
  public readonly downloads: WebViewDownloadRegistry;
  public readonly sessions: WebViewSessionStore;
  private readonly process: IMainProcessEnvironment;
  private readonly isMac: boolean;
  private readonly showApp: () => void;
  private readonly windows: WindowRegistry;
  private readonly runtime: RuntimeCaller;
  private readonly log: MainProcessLog;
  private declarations: Promise<ReadonlyMap<string, WebViewDeclaration>> | undefined;
  private blockedPorts: ReadonlySet<number> | null = null;
  private blockedSerial: number = -1;
  private portsRead: PromiseWithResolvers<void> = Promise.withResolvers();
  private connection: object | null = null;

  public constructor(options: IMainProcessOptions, windows: WindowRegistry, runtime: RuntimeCaller, opener: ShellOpener, engineFolder: WebViewEngineFolder, storage: ProtectedStorage,
    isReady: () => boolean, fileDialogs: FileDialogs, keyring: KeyringNotice, toolsPlace: DeveloperToolsPlaceStore,
    findCommand: (windowId: number, stroke: IKeyStroke) => string | null, noteFocus: (windowId: number) => void) {
    this.process = options.process;
    this.isMac = options.settings.isMac;
    this.showApp = () => options.electron.app.show();
    this.windows = windows;
    this.runtime = runtime;
    this.log = options.log;
    this.declarations = undefined;
    const log = (text: string): void => options.log.write(text);
    const { app, webViews } = options.electron;
    const dialog = new WebViewDownloadDialog(options.electron.dialog, t => windows.find(t));
    const files = new WebViewFileDialog(options.electron.dialog, t => windows.find(t), (open, askAsync) => fileDialogs.askOnceAsync(open, askAsync), new PageFolderReader(log));
    this.downloads = new WebViewDownloadRegistry(opener, new WebViewDownloadMark(options.process, options.process.programs, log),
      { link, open, renameSync, rm, rmSync, rmdir, rmdirSync, stat, statfs, waitSync: SynchronousWait.wait }, t => windows.find(t),
      engineFolder, () => webViews.now(),
      t => webViews.waitAsync(t, new AbortController().signal),
      (windowId, defaultPath) => dialog.askAsync(windowId, defaultPath), (windowId, event) => this.sendEvent(windowId, event),
      t => this.host.tellRuntime(t), log);
    const locateProfiles = (): string => join(app.getPath(Resources.sessionDataPath), Resources.partitionsFolder);
    this.sessions = new WebViewSessionStore(locateProfiles, storage, log);
    const { sites } = options;
    this.host = new WebViewHost(webViews, new WebViewOriginCheck([], () => this.blockedPorts, sites.isOpen, options.process.hasAgents?.() === false, () => this.portsRead.promise, webViews.takesLogins === true), () => this.readDeclarationsAsync(), options.settings.platform,
      (windowId, event) => this.sendEvent(windowId, event), (windowId, stroke, press, isInPopUp, isPairPress) => this.sendShortcut(windowId, stroke, press, isInPopUp, isPairPress),
      (windowId, input) => this.windows.sendTo(windowId, Resources.webViewInputChannel, input), isReady,
      t => void runtime.callAsync(ShellMethods.webViewEvents, t.toJson()), log, t => windows.find(t)?.appearance,
      (windowId, isFullScreen) => this.fillScreen(windowId, isFullScreen), t => WebViewPoint.cornerOf(windows.find(t)?.window.getContentBounds()), this.downloads,
      new WebViewFilterCaller(runtime, log), t => options.spelling.follow(t),
      this.sessions, t => windows.find(t)?.key, (windowId, request) => files.askAsync(windowId, request), sites,
      new WebViewProfiles(locateProfiles, storage, options.settings.platform, log), (isTemporary, show) => void keyring.noteSiteAsync(isTemporary, show),
      toolsPlace, options.electron.screen,
      options.process.readLocalAddressModule(), findCommand, noteFocus, id => this.windows.sendTo(id, Resources.webViewShortcutChannel, null),
      options.electron.browser?.moduleId ?? null);
  }

  public async answerAsync(payload: JsonValue): Promise<void> {
    let command: WebViewCommand;
    try {
      command = WebViewCommand.fromJson(payload);
    }
    catch (error) {
      this.log.write(Resources.formatWebViewCommandInvalid(CaughtFailure.expect(error, JsonException).message));
      return;
    }
    const answer = await this.host.commandAsync(command).catch((error: unknown) => this.fail(command, error));
    await this.runtime.callAsync(ShellMethods.webViewAnswered, answer.toJson());
  }

  public async connectAsync(): Promise<void> {
    const connection = {};
    this.connection = connection;
    this.host.dropClosed();
    const response = await this.runtime.callAsync(ShellMethods.readWebViewBlockedPorts, null);
    if (this.connection !== connection)
      return;
    const payload = response.payload ?? null;
    if (response.hasFailed || Object.isNull(payload)) {
      this.log.write(Resources.formatWebViewPortsUnread(response.failure?.message ?? String(null)));
      this.portsRead.resolve();
      return;
    }
    await this.blockPortsAsync(payload);
  }

  public disconnect(): void {
    this.connection = null;
    this.host.revokePublicNavigation();
    this.host.dropClosed();
    this.blockedPorts = null;
    this.blockedSerial = -1;
    this.portsRead.resolve();
    this.portsRead = Promise.withResolvers();
  }

  public async blockPortsAsync(payload: JsonValue): Promise<void> {
    if (Object.isNull(this.connection))
      return;
    let blocked: WebViewBlockedPorts;
    try {
      blocked = WebViewBlockedPorts.fromJson(payload);
    }
    catch (error) {
      this.log.write(Resources.formatWebViewPortsInvalid(CaughtFailure.expect(error, JsonException).message));
      this.portsRead.resolve();
      return;
    }
    if (blocked.serial <= this.blockedSerial)
      return;
    this.blockedPorts = new Set(blocked.ports);
    this.blockedSerial = blocked.serial;
    this.portsRead.resolve();
    await this.runtime.callAsync(ShellMethods.webViewPortsBlocked, blocked.toJson());
  }

  private sendEvent(windowId: number, event: WebViewEvent): void {
    this.windows.sendTo(windowId, Resources.webViewEventChannel, event.toJson());
    if (event.kind === WebViewEventKind.PictureInPicture && event.details[Resources.isAskedBackField] === true)
      this.comeForward(windowId);
  }

  private comeForward(windowId: number): void {
    const open = this.windows.find(windowId);
    if (Object.isNull(open) || open.window.isFocused())
      return;
    if (this.isMac)
      this.showApp();
    open.comeForward();
  }

  private fillScreen(windowId: number, isFullScreen: boolean): void {
    const full = this.windows.find(windowId)?.pageFullScreen;
    if (isFullScreen)
      full?.enter(() => this.host.leaveFullScreen(windowId), () => this.host.whenPaintedAsync(windowId));
    else
      full?.leave();
  }

  private sendShortcut(windowId: number, stroke: IKeyStroke, press: number, isInPopUp: boolean, isPairPress: boolean): void {
    if (!isPairPress)
      this.windows.find(windowId)?.pageFullScreen.end();
    this.windows.sendTo(windowId, Resources.webViewShortcutChannel, { ...stroke, [Resources.pressField]: press, ...isPairPress ? { [Resources.isPairPressField]: true } : {}, ...isInPopUp ? { [Resources.isInPopUpField]: true } : {} });
  }

  private readDeclarationsAsync(): Promise<ReadonlyMap<string, WebViewDeclaration>> {
    this.declarations ??= this.process.readWebViewsAsync().then(declarations => {
      const module = this.process.readLocalAddressModule();
      if (!Object.isNull(module) && declarations.get(module)?.hasInvalidSavedPageProfile)
        this.log.write(Resources.formatSavedPageProfileInvalid(module));
      return declarations;
    }).catch((error: unknown) => {
      this.log.write(Resources.formatWebViewsUnreadable(String(error)));
      return new Map<string, WebViewDeclaration>();
    });
    return this.declarations;
  }

  private fail(command: WebViewCommand, error: unknown): WebViewAnswered {
    this.log.write(Resources.formatWebViewCommandFailed(command.module, command.action, inspect(error)));
    return new WebViewAnswered(command.call, null, new WebViewFailure(WebViewFailureKind.Unavailable));
  }
}
