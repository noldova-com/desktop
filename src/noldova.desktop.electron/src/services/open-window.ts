/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import type { CommandRun } from "@noldova/desktop.protocol";

import { CloseRequestKind } from "../enums/close-request-kind.js";
import { WindowStateUnavailableException } from "../exceptions/window-state-unavailable.exception.js";
import type { ICloseGuard } from "../interfaces/i-close-guard.js";
import type { IMainProcessLog } from "../interfaces/i-main-process-log.js";
import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import type { IDisplayHost } from "../interfaces/i-display-host.js";
import type { IQuitPrompt } from "../interfaces/i-quit-prompt.js";
import type { QuitQuestion } from "../models/quit-question.js";
import type { WindowAppearance } from "../models/window-appearance.js";
import { Resources } from "../resources.js";
import { CloseCoordinator } from "./close-coordinator.js";
import { PageFullScreen } from "./page-full-screen.js";
import { UpdateSaveCoordinator } from "./update-save-coordinator.js";
import { WindowBoundsKeeper } from "./window-bounds-keeper.js";
import { WindowErrorLimit } from "./window-error-limit.js";

export class OpenWindow implements IQuitPrompt {
  private readonly log: IMainProcessLog;
  private readonly guard: ICloseGuard;
  private readonly painted: PromiseWithResolvers<boolean> = Promise.withResolvers<boolean>();
  private readonly pagePainted: PromiseWithResolvers<boolean> = Promise.withResolvers<boolean>();
  private readonly openedAt: number = Date.now();
  private closing: Promise<void> | undefined;
  private canClose: boolean = false;
  private isPainted: boolean = false;
  private hasPagePainted: boolean = false;
  private isSettled: boolean = false;
  private isReady: boolean = false;
  private isLoadedAgainOnce: boolean = false;
  private isLoadJudged: boolean = false;
  private isBlankChecked: boolean = false;
  private isInFrontValue: boolean = false;
  private settleTimer: NodeJS.Timeout | undefined;
  private paintTimer: NodeJS.Timeout | undefined;
  private openPath: string | null = null;
  private readonly isWayland: boolean;
  private readonly commands: CommandRun[] = [];
  private onQuestion: (question: QuitQuestion | null) => void = () => undefined;
  private onQuestionShown: () => void = () => undefined;
  private onPageLeft: () => void = () => undefined;

  public readonly window: IMainProcessWindow;
  public readonly key: string;
  public readonly coordinator: CloseCoordinator;
  public readonly updateSaves: UpdateSaveCoordinator;
  public readonly bounds: WindowBoundsKeeper;
  public readonly pageFullScreen: PageFullScreen;
  public readonly errors: WindowErrorLimit = new WindowErrorLimit(Resources.windowErrorBurst, Resources.windowErrorPeriod);
  public appearance: WindowAppearance | null = null;

  public constructor(window: IMainProcessWindow, displays: IDisplayHost, log: IMainProcessLog, guard: ICloseGuard, platform: string, isWayland: boolean = false,
    key: string = Resources.mainWindow) {
    this.window = window;
    this.key = key;
    this.isWayland = isWayland;
    this.log = log;
    this.guard = guard;
    this.coordinator = new CloseCoordinator((t, u) => this.sendCloseRequest(t, u), Resources.closeAnswerTimeout);
    this.coordinator.onTextReported(() => guard.refresh(this));
    this.updateSaves = new UpdateSaveCoordinator(t => this.sendRequest(Resources.updateSaveRequestChannel, t), Resources.closeAnswerTimeout);
    this.bounds = new WindowBoundsKeeper(window, displays, Resources.boundsSaveDelay, log, platform === Resources.windowsPlatform, isWayland);
    this.pageFullScreen = new PageFullScreen(window, this.bounds, platform);
    this.closing = undefined;
    this.settleTimer = undefined;
    this.paintTimer = undefined;
    window.on(Resources.enterFullScreenEvent, () => window.webContents.send(Resources.fullScreenChannel, true));
    window.on(Resources.leaveFullScreenEvent, () => window.webContents.send(Resources.fullScreenChannel, false));
    window.on(Resources.maximizeEvent, () => window.webContents.send(Resources.maximizedChannel, true));
    window.on(Resources.unmaximizeEvent, () => window.webContents.send(Resources.maximizedChannel, false));
    window.on(Resources.focusEvent, () => this.tellInFront(true));
    window.on(Resources.blurEvent, () => this.tellInFront(false));
    window.on(Resources.closeEvent, event => {
      this.pageFullScreen.end();
      if (this.canClose)
        return;
      event.preventDefault();
      this.closing ??= this.closeWhenSavedAsync();
    });
    window.webContents.on(Resources.beforeInputEvent, (event, input) => {
      if (input.type === Resources.keyDownType && input.key === Resources.escapeKey && this.pageFullScreen.end())
        event.preventDefault();
    });
    window.webContents.on(Resources.renderProcessGoneEvent, () => {
      this.isLoadedAgainOnce = true;
      this.leavePage();
    });
    window.webContents.on(Resources.didStartNavigationEvent, t => {
      if (t.isMainFrame && !t.isSameDocument)
        this.leavePage();
    });
    window.once(Resources.closedEvent, () => {
      this.painted.resolve(false);
      this.pagePainted.resolve(false);
      this.stopSettleTimer();
      this.stopPaintTimer();
      this.bounds.cancelSave();
      this.coordinator.release();
      this.updateSaves.release();
    });
  }

  public get isInFront(): boolean {
    return this.isInFrontValue;
  }

  public get isPagePainted(): boolean {
    return this.hasPagePainted;
  }

  public markPainted(): void {
    this.stopPaintTimer();
    if (this.isPainted && !this.hasPagePainted)
      this.log.write(Resources.formatPagePaintedLate((Date.now() - this.openedAt) / Resources.millisecondsPerSecond));
    this.isPainted = true;
    this.hasPagePainted = true;
    this.painted.resolve(true);
    this.pagePainted.resolve(true);
    this.showWhenReady();
  }

  public whenPaintedAsync(): Promise<boolean> {
    return this.painted.promise;
  }

  public giveOpenPath(path: string): void {
    this.openPath = path;
  }

  public takeOpenPath(): string | null {
    const path = this.openPath;
    this.openPath = null;
    return path;
  }

  public giveCommand(command: CommandRun): void {
    this.commands.push(command);
    this.window.webContents.send(Resources.commandWaitingChannel);
  }

  public tellFileDialogOpened(): void {
    this.window.webContents.send(Resources.fileDialogOpenedChannel);
  }

  public takeCommand(): CommandRun | null {
    const command = this.commands.shift();
    return Object.isUndefined(command) ? null : command;
  }

  public whenPagePaintedAsync(): Promise<boolean> {
    return this.pagePainted.promise;
  }

  public watchPageFiles(): void {
    this.window.webContents.on(Resources.didStopLoadingEvent, () => void this.loadIncompleteAgainAsync());
  }

  public showUnpaintedWithin(milliseconds: number): void {
    this.paintTimer = setTimeout(() => this.showUnpainted(milliseconds), milliseconds).unref();
  }

  public showNow(): void {
    this.stopPaintTimer();
    this.isPainted = true;
    this.painted.resolve(true);
    this.settle();
  }

  public settleWithin(milliseconds: number): void {
    this.settleTimer = setTimeout(() => this.settle(), milliseconds);
  }

  public settle(): void {
    this.stopSettleTimer();
    this.isSettled = true;
    this.showWhenReady();
  }

  public focus(): void {
    this.bringForward(false);
  }

  public comeForward(): void {
    this.bringForward(this.isWayland && !this.window.isFocused());
  }

  public show(question: QuitQuestion | null): boolean {
    const isTold = this.tell(Resources.quitQuestionChannel, question?.toJson() ?? null);
    this.onQuestion(isTold ? question : null);
    return isTold;
  }

  public followQuestion(onQuestion: (question: QuitQuestion | null) => void, onQuestionShown: () => void, onPageLeft: () => void): void {
    this.onQuestion = onQuestion;
    this.onQuestionShown = onQuestionShown;
    this.onPageLeft = onPageLeft;
  }

  public markQuestionShown(): void {
    this.onQuestionShown();
  }

  public tellUpdateFailure(reason: string): boolean {
    return this.tell(Resources.updateFailureChannel, reason);
  }

  public askAsync(): Promise<boolean> {
    this.pageFullScreen.end();
    return this.coordinator.requestAsync(CloseRequestKind.Ask);
  }

  public async saveAsync(): Promise<boolean> {
    if (!await this.coordinator.requestAsync(CloseRequestKind.Save))
      return false;
    if (this.window.isDestroyed())
      return true;
    await this.bounds.saveAsync().catch((error: unknown) => this.log.write(error instanceof WindowStateUnavailableException
      ? Resources.formatBoundsLostAtClose(error.message)
      : Resources.formatBoundsUnsaved(String(error))));
    return true;
  }

  public coverAsync(signal: AbortSignal): Promise<boolean> {
    return this.guard.coverAsync(this, signal);
  }

  public closeNow(): void {
    if (this.window.isDestroyed())
      return;
    this.canClose = true;
    this.window.close();
  }

  private tellInFront(isInFront: boolean): void {
    this.isInFrontValue = isInFront;
    if (!this.window.isDestroyed())
      this.window.webContents.send(Resources.inFrontChannel, isInFront);
  }

  private tell(channel: string, value: JsonValue): boolean {
    if (this.window.isDestroyed() || this.window.webContents.isCrashed())
      return false;
    if (!Object.isNull(value))
      this.pageFullScreen.end();
    this.window.webContents.send(channel, value);
    return true;
  }

  private bringForward(isShownAgain: boolean): void {
    if (!this.isReady)
      return;
    if (this.window.isMinimized())
      this.window.restore();
    if (isShownAgain) {
      this.window.hide();
      this.window.show();
    }
    this.window.focus();
  }

  private showUnpainted(milliseconds: number): void {
    const contents = this.window.webContents;
    const isLoading = contents.isLoading();
    this.log.write(Resources.formatWindowShownUnpainted(milliseconds / Resources.millisecondsPerSecond, isLoading, contents.isCrashed()));
    this.showNow();
    if (isLoading)
      contents.on(Resources.didStopLoadingEvent, () => void this.loadBlankAgainAsync(milliseconds));
    else
      void this.loadBlankAgainAsync(milliseconds);
  }

  private async loadIncompleteAgainAsync(): Promise<void> {
    const contents = this.window.webContents;
    if (this.isLoadJudged || this.window.isDestroyed() || contents.isCrashed())
      return;
    this.isLoadJudged = true;
    const isIncomplete = await contents.executeJavaScript(Resources.lostPageFileScript).catch(() => false);
    if (isIncomplete !== true || this.isLoadedAgainOnce || this.window.isDestroyed())
      return;
    this.isLoadedAgainOnce = true;
    this.log.write(Resources.formatIncompletePageLoadedAgain((Date.now() - this.openedAt) / Resources.millisecondsPerSecond));
    contents.reload();
  }

  private async loadBlankAgainAsync(milliseconds: number): Promise<void> {
    const contents = this.window.webContents;
    if (this.isBlankChecked || this.isLoadedAgainOnce || this.hasPagePainted || this.window.isDestroyed() || contents.isCrashed())
      return;
    this.isBlankChecked = true;
    const isBlank = await contents.executeJavaScript(Resources.blankPageScript).catch(() => false);
    if (isBlank !== true || this.isLoadedAgainOnce || this.hasPagePainted || this.window.isDestroyed())
      return;
    this.isLoadedAgainOnce = true;
    this.log.write(Resources.formatBlankPageLoadedAgain((Date.now() - this.openedAt) / Resources.millisecondsPerSecond));
    this.paintTimer = setTimeout(() => {
      this.paintTimer = undefined;
      this.log.write(Resources.formatPageStillUnpainted(milliseconds / Resources.millisecondsPerSecond));
    }, milliseconds).unref();
    contents.reload();
  }

  private leavePage(): void {
    this.coordinator.release();
    this.onPageLeft();
  }

  private stopPaintTimer(): void {
    if (!Object.isUndefined(this.paintTimer))
      clearTimeout(this.paintTimer);
    this.paintTimer = undefined;
  }

  private stopSettleTimer(): void {
    if (!Object.isUndefined(this.settleTimer))
      clearTimeout(this.settleTimer);
    this.settleTimer = undefined;
  }

  private showWhenReady(): void {
    if (!this.isPainted || !this.isSettled || this.window.isDestroyed())
      return;
    this.isReady = true;
    if (!this.window.isVisible())
      this.bounds.show();
  }

  private async closeWhenSavedAsync(): Promise<void> {
    const canClose = await this.guard.canCloseAsync(this) && await this.askAsync()
      && await this.guard.saveToCloseAsync(this, () => this.saveAsync(), () => this.coordinator.failures);
    this.closing = undefined;
    if (canClose)
      this.closeNow();
  }

  private sendCloseRequest(requestId: string, kind: CloseRequestKind): boolean {
    return (this.isPainted || this.coordinator.hasUnsavedText) && this.sendRequest(Resources.closeRequestChannel, requestId, kind);
  }

  private sendRequest(channel: string, requestId: string, ...values: readonly string[]): boolean {
    if (this.window.isDestroyed() || this.window.webContents.isCrashed())
      return false;
    this.window.webContents.send(channel, requestId, ...values);
    return true;
  }
}
