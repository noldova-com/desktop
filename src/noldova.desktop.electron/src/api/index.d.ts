/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

/// <reference types="node" />

import type { SpawnSyncOptions, SpawnSyncReturns } from "node:child_process";
import type { Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import type { Writable } from "node:stream";

import type {
  AppDetailsOptions, BrowserWindowConstructorOptions, CustomScheme, KeyboardInputEvent, MenuItemConstructorOptions, MessageBoxOptions, MessageBoxReturnValue, MouseInputEvent, NativeImage, NavigationEntry, NotificationConstructorOptions,
  OpenDialogOptions, OpenDialogReturnValue, Point, Rectangle, RenderProcessGoneDetails, SaveDialogOptions, SaveDialogReturnValue, Task, TitleBarOverlayOptions, WindowOpenHandlerResponse
} from "electron";
import { type CancellationToken, type Logger, type ProgressInfo, Provider, type ResolvedUpdateFileInfo, type UpdateInfo } from "electron-updater";

import { type ArgumentException, Exception, type ExceptionOptions } from "@noldova/context.exceptions";
import type { JsonException, JsonObject, JsonValue } from "@noldova/context.json";
import type { CommandRun, Event, Failure, FileGrant, KeptText, LauncherEntry, Notification, NotificationBroadcast, QualifiedName, QuitAnswer, Response, RuntimeHandover, StopPolicy, UpdateProcess, WebViewDeclaration, WebViewKeyAccount, WebViewPermission, WebViewToolsDock, WindowStateKey, WorkReport } from "@noldova/desktop.protocol";
import {
  type AttachOptions, type BackupSpaceException, type ConnectionException, type DataDirectory, type DiagnosticRedactor, type Installation, type IProcessStarter,
  type IRuntimeClientListener, type IWindowsProcessApi,
  LaunchException, type LaunchSettings, type LeftoverRuntime, type ProcessPresence, type ProductTrayItem, type RunningTerminalHost, type StartExplanation, type SystemCommand, type UpdateBarrier, type UpdateBarrierStatus
} from "@noldova/desktop.runtime";

export { LinkPolicy } from "@noldova/desktop.protocol";

/**
 * Where starting or attaching to the runtime stands, as the window shows it.
 */
export declare enum StartupStateKind {
  /**
   * The main process is starting or attaching to the runtime.
   */
  Connecting = "Connecting",

  /**
   * The main process waits for a runtime that is still closing, or doesn't answer, to give up the data directory.
   */
  Closing = "Closing",

  /**
   * The data directory holds data from before the shell; the person may move it aside.
   */
  PreShellData = "PreShellData",

  /**
   * An older build's runtime has work in progress; the person chooses to wait for it or stop it.
   */
  WorkInProgress = "WorkInProgress",

  /**
   * The main process waits for an older build's work to finish.
   */
  WaitingForWork = "WaitingForWork",

  /**
   * A newer build's runtime owns the data directory and this build cannot start it.
   */
  NewerBuild = "NewerBuild",

  /**
   * A runtime that doesn't answer holds the data directory; the person may end it when it could be confirmed.
   */
  LeftoverRuntime = "LeftoverRuntime",

  /**
   * The folder with the runtime's key can't be made private to the person's account, so nothing started; the person may show the data directory.
   */
  KeyFolderNotPrivate = "KeyFolderNotPrivate",

  /**
   * The folder with the runtime's key, or the data directory around it, belongs to another account, so nothing started; the person may show that folder.
   */
  KeyFolderOfAnotherAccount = "KeyFolderOfAnotherAccount",

  /**
   * The runtime could not be started or reached; the person may try again.
   */
  Failed = "Failed",

  /**
   * Noldova Desktop Sample is saving the window's work and closing for an update.
   */
  Updating = "Updating",

  /**
   * The main process is connected to the runtime.
   */
  Ready = "Ready"
}

/**
 * What the person's fingers do as they scroll with a trackpad, as macOS tells it.
 */
export declare enum ScrollPhase {
  /**
   * The fingers begin a scroll.
   */
  Begin = "Begin",

  /**
   * The fingers leave the trackpad.
   */
  Lift = "Lift",

  /**
   * The system takes the fingers for another gesture, so their scroll doesn't count, or they only rested on the trackpad, which begins none.
   */
  Cancel = "Cancel",

  /**
   * The scroll goes on by itself after the fingers left.
   */
  Coast = "Coast",

  /**
   * The scroll that went on by itself is over.
   */
  End = "End"
}

/**
 * What became of a file a window part asked to save, as the main process answers it.
 */
export declare enum FileSaveOutcome {
  /**
   * The bytes were written to the file the person chose.
   */
  Saved = "Saved",

  /**
   * The person cancelled the save dialog, or the window closed while it was open; nothing was written.
   */
  Cancelled = "Cancelled",

  /**
   * The request was refused or the file could not be written; the main process's log says why.
   */
  Failed = "Failed"
}

/**
 * The person's answer when quitting while work is in progress, as the window sends it.
 */
export declare enum QuitChoice {
  /**
   * Wait for the work to finish, then quit.
   */
  Wait = "Wait",

  /**
   * Stop the work and quit.
   */
  Stop = "Stop",

  /**
   * Keep Noldova Desktop Sample open.
   */
  Cancel = "Cancel",

  /**
   * Quit at once, or close the window at once, without waiting for what isn't saved; the answer to a {@link QuitNotice}.
   */
  QuitNow = "QuitNow"
}

/**
 * What installing the command on the macOS PATH did.
 */
export declare enum PathCommandOutcome {
  /**
   * The link now points to the command inside the app.
   */
  Installed = "Installed",

  /**
   * The link already pointed to the command inside this app, so nothing changed.
   */
  AlreadyInstalled = "AlreadyInstalled",

  /**
   * A file that is not a link has the link's name; it is left alone.
   */
  Occupied = "Occupied",

  /**
   * This build has no command to link, as in a development start.
   */
  Missing = "Missing",

  /**
   * The person cancelled the system's administrator prompt.
   */
  Cancelled = "Cancelled"
}

/**
 * What a close request asks of a window's page.
 */
export declare enum CloseRequestKind {
  /**
   * The window is closing: ask the documents that have a close check whether they may close, then save.
   */
  Close = "Close",

  /**
   * The app is quitting: only ask the documents that have a close check whether they may close; nothing saves.
   */
  Ask = "Ask",

  /**
   * The app is quitting and its documents were asked already: only save.
   */
  Save = "Save",

  /**
   * The app is about to end: only keep the unsaved texts on the device and answer whether none would be lost.
   */
  Keep = "Keep"
}

/**
 * How quitting goes on after the question about work in progress.
 */
export declare enum QuitOutcome {
  /**
   * Quit, stopping the runtime only if it is idle; no work is in progress, it finished, or it could not be read.
   */
  Quit = "Quit",

  /**
   * Quit, stopping the runtime's work and the runtime.
   */
  StopWork = "StopWork",

  /**
   * Stop quitting; Noldova Desktop Sample stays open.
   */
  Stay = "Stay"
}

/**
 * What came of asking the runtime to stop.
 */
export declare enum StopResult {
  /**
   * The runtime stopped, was already gone, or goes on for another client.
   */
  Stopped = "Stopped",

  /**
   * It refused under `StopPolicy.IfIdle`, because work is in progress.
   */
  Working = "Working",

  /**
   * The request was withdrawn before the runtime acted on it, so nothing stopped.
   */
  Withdrawn = "Withdrawn"
}

/**
 * What becomes of an error a window's page reports, under its {@link WindowErrorLimit}.
 */
export declare enum WindowErrorAdmission {
  /**
   * Write the error to the log.
   */
  Write = "Write",

  /**
   * Leave the error out, and write once that the rest of the period's errors are left out.
   */
  Notice = "Notice",

  /**
   * Leave the error out without a word; the notice was already written.
   */
  Drop = "Drop"
}

/**
 * What an IP address reaches, as a web view's origin check judges it.
 */
export declare enum WebAddressKind {
  /**
   * An address on the internet.
   */
  Public = "Public",

  /**
   * This machine: `127.0.0.0/8` or `::1`.
   */
  Loopback = "Loopback",

  /**
   * The local network: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, the shared address space `100.64.0.0/10`, or `fc00::/7`.
   */
  Private = "Private",

  /**
   * A link-local address, `169.254.0.0/16` or `fe80::/10`, which is never allowed.
   */
  LinkLocal = "LinkLocal",

  /**
   * An unspecified address, `0.0.0.0/8` or `::`, which is never allowed.
   */
  Unspecified = "Unspecified"
}

/**
 * Who holds an Electron profile's single-instance lock, as {@link IProfileFolderHost.findHolderAsync} finds it.
 */
export declare enum ProfileHolder {
  /**
   * No other instance: nothing answers on the lock.
   */
  None = "None",

  /**
   * Another instance, which answers on the lock or keeps its file open.
   */
  OtherInstance = "OtherInstance",

  /**
   * It can't be told, as when the profile can't be read.
   */
  Unknown = "Unknown"
}

/**
 * How the main process failed, for {@link MainProcessRecovery}.
 */
export declare enum MainProcessFailureKind {
  /**
   * An exception it did not catch.
   */
  UncaughtException = "UncaughtException",

  /**
   * A rejection it did not handle.
   */
  UnhandledRejection = "UnhandledRejection"
}

/**
 * A window that can show the question about work in progress.
 */
export interface IQuitPrompt {
  /**
   * Shows the question, or takes it away.
   *
   * @param question The question, or `null` to take it away.
   * @returns Whether the window can show it.
   * @example
   * ```ts
   * import type { IQuitPrompt } from "@noldova/desktop.electron";
   *
   * export function dismiss(prompt: IQuitPrompt): boolean {
   *   return prompt.show(null);
   * }
   * ```
   */
  show(question: QuitQuestion | null): boolean;

  /**
   * Tells the person that an update failed after they chose to install it, with a way to try again.
   *
   * @param reason Why the update failed, as the person reads it.
   * @returns Whether the window can tell them.
   * @example
   * ```ts
   * import type { IQuitPrompt } from "@noldova/desktop.electron";
   *
   * export function tell(prompt: IQuitPrompt): boolean {
   *   return prompt.tellUpdateFailure("Another update of Noldova Desktop Sample is under way.");
   * }
   * ```
   */
  tellUpdateFailure(reason: string): boolean;
}

/**
 * Asks the person about the work in progress before an update, and keeps their choice while the update is prepared.
 */
export interface IUpdateWorkAsker {
  /**
   * What the person has chosen so far: `Wait` from when they chose to wait, `Stop` or `Cancel` once they chose it, also
   * while the update is being prepared; `null` while they have chosen nothing.
   */
  readonly choice: QuitChoice | null;

  /**
   * Asks about the work, or goes on waiting for it when the person already chose to wait.
   *
   * @param work The work in progress, each named with its data directory.
   * @param readWorkAsync Reads the work again while the person waits; a runtime that has gone leaves the list.
   * @param waitForChangeAsync Resolves once the work may have changed since the last reading, at once when a change
   * came meanwhile, or rejects when the signal aborts.
   * @returns A promise of the choice: `Stop`, `Cancel`, or `Wait` once the person waited until no work was left.
   * @throws Error Rejected with the error of a reading that fails while the person waits.
   * @example
   * ```ts
   * import type { IUpdateWorkAsker, QuitChoice } from "@noldova/desktop.electron";
   *
   * export function askAsync(asker: IUpdateWorkAsker, readWorkAsync: () => Promise<readonly string[]>): Promise<QuitChoice> {
   *   return asker.askAsync(["Indexing the project (/work/data)"], readWorkAsync, () => Promise.resolve());
   * }
   * ```
   */
  askAsync(work: readonly string[], readWorkAsync: () => Promise<readonly string[]>, waitForChangeAsync: (signal: AbortSignal) => Promise<void>): Promise<QuitChoice>;

  /**
   * Takes the question away once the work is being stopped; asking again shows it again.
   *
   * @example
   * ```ts
   * import type { IUpdateWorkAsker } from "@noldova/desktop.electron";
   *
   * export function end(asker: IUpdateWorkAsker): void {
   *   asker.withdraw();
   * }
   * ```
   */
  withdraw(): void;
}

/**
 * Decides whether a window may close.
 */
export interface ICloseGuard {
  /**
   * Decides whether the window may close: another window stays open, or Noldova Desktop Sample keeps running without windows. When
   * it is the last window and Noldova Desktop Sample cannot keep running, the guard quits Noldova Desktop Sample instead and keeps the window open
   * until the quit closes it.
   *
   * @param prompt The closing window.
   * @returns A promise of whether the window may close.
   * @example
   * ```ts
   * import type { ICloseGuard, IQuitPrompt } from "@noldova/desktop.electron";
   *
   * export function mayCloseAsync(guard: ICloseGuard, prompt: IQuitPrompt): Promise<boolean> {
   *   return guard.canCloseAsync(prompt);
   * }
   * ```
   */
  canCloseAsync(prompt: IQuitPrompt): Promise<boolean>;

  /**
   * Saves a window that may close, and tells the person why when it takes longer than two seconds or fails.
   *
   * @param prompt The closing window.
   * @param saveAsync Asks the window's page to save and resolves whether it did.
   * @param listFailures Lists what the page couldn't save, once `saveAsync` resolved `false`.
   * @returns A promise of whether the window closes: it saved, or the person chose to close it now.
   * @example
   * ```ts
   * import type { ICloseGuard, OpenWindow } from "@noldova/desktop.electron";
   *
   * export function saveToCloseAsync(guard: ICloseGuard, open: OpenWindow): Promise<boolean> {
   *   return guard.saveToCloseAsync(open, () => open.saveAsync(), () => open.coordinator.failures);
   * }
   * ```
   */
  saveToCloseAsync(prompt: IQuitPrompt, saveAsync: () => Promise<boolean>, listFailures: () => readonly SaveFailure[]): Promise<boolean>;

  /**
   * Tells the person again why the window isn't closed yet, once what would be lost changed while they are told.
   *
   * @param prompt The window whose page reported whether it has unsaved text.
   * @example
   * ```ts
   * import type { ICloseGuard, IQuitPrompt } from "@noldova/desktop.electron";
   *
   * export function reported(guard: ICloseGuard, prompt: IQuitPrompt): void {
   *   guard.refresh(prompt);
   * }
   * ```
   */
  refresh(prompt: IQuitPrompt): void;

  /**
   * Whether the person is already told why the window isn't closed yet, so that no second question about the same close opens.
   *
   * @param prompt The closing window.
   * @param signal Ends the wait when the second question is no longer needed.
   * @returns A promise of `false` at once when nothing is told, or of `true` once the notice ended or the signal aborted.
   * @example
   * ```ts
   * import type { ICloseGuard, IQuitPrompt } from "@noldova/desktop.electron";
   *
   * export function isCoveredAsync(guard: ICloseGuard, prompt: IQuitPrompt): Promise<boolean> {
   *   return guard.coverAsync(prompt, new AbortController().signal);
   * }
   * ```
   */
  coverAsync(prompt: IQuitPrompt, signal: AbortSignal): Promise<boolean>;
}

/**
 * What {@link QuitWatch} asks of the main process while a quit or a close waits.
 */
export interface IQuitWatchHost {
  /**
   * Whether the person is being asked something else, such as by a document, so that the wait is theirs, or the app is ending already.
   *
   * @returns Whether the watch keeps quiet for now.
   * @example
   * ```ts
   * import type { IQuitWatchHost } from "@noldova/desktop.electron";
   *
   * export function isQuiet(host: IQuitWatchHost): boolean {
   *   return host.isLeftToPerson();
   * }
   * ```
   */
  isLeftToPerson(): boolean;

  /**
   * Describes why the quit or the close waits.
   *
   * @returns What the person reads.
   * @example
   * ```ts
   * import type { IQuitWatchHost } from "@noldova/desktop.electron";
   *
   * export function titleOf(host: IQuitWatchHost): string {
   *   return host.describeWait().title;
   * }
   * ```
   */
  describeWait(): QuitNotice;

  /**
   * Describes what couldn't be saved.
   *
   * @param failures What couldn't be saved.
   * @returns What the person reads.
   * @example
   * ```ts
   * import { type IQuitWatchHost, type QuitNotice, SaveFailure } from "@noldova/desktop.electron";
   *
   * export function describe(host: IQuitWatchHost): QuitNotice {
   *   return host.describeFailures([new SaveFailure("Notes couldn't save", "The disk is full.")]);
   * }
   * ```
   */
  describeFailures(failures: readonly SaveFailure[]): QuitNotice;

  /**
   * Gives a question its number, by which an answer says which question the person saw.
   *
   * @returns A number that no earlier question had.
   * @example
   * ```ts
   * import type { IQuitWatchHost } from "@noldova/desktop.electron";
   *
   * export function next(host: IQuitWatchHost): number {
   *   return host.numberQuestion();
   * }
   * ```
   */
  numberQuestion(): number;

  /**
   * Finds the open window that tells the person, without opening one.
   *
   * @returns The window, or `null` when none can show it.
   * @example
   * ```ts
   * import "@noldova/context.core";
   * import type { IQuitWatchHost } from "@noldova/desktop.electron";
   *
   * export function hasWindow(host: IQuitWatchHost): boolean {
   *   return !Object.isNull(host.findPrompt());
   * }
   * ```
   */
  findPrompt(): IQuitPrompt | null;

  /**
   * Tells the person in a message box of the main process's own.
   *
   * @param notice What the person reads.
   * @param signal Takes the box away.
   * @returns A promise of `QuitNow` or `Cancel`; of `Cancel` when the box was taken away.
   * @example
   * ```ts
   * import type { IQuitWatchHost, QuitChoice } from "@noldova/desktop.electron";
   *
   * export function askAsync(host: IQuitWatchHost): Promise<QuitChoice> {
   *   return host.askWithoutWindowAsync(host.describeWait(), new AbortController().signal);
   * }
   * ```
   */
  askWithoutWindowAsync(notice: QuitNotice, signal: AbortSignal): Promise<QuitChoice>;
}

/**
 * What {@link QuitFlow} asks of the main process as Noldova Desktop Sample closes windows and quits.
 */
export interface IQuitHost {
  /**
   * Whether Noldova Desktop Sample has decided to quit and is closing its windows.
   *
   * @returns Whether Noldova Desktop Sample is exiting.
   * @example
   * ```ts
   * import type { IQuitHost } from "@noldova/desktop.electron";
   *
   * export function isQuitting(host: IQuitHost): boolean {
   *   return host.isExiting();
   * }
   * ```
   */
  isExiting(): boolean;

  /**
   * Whether Noldova Desktop Sample keeps running when its last window closes: on macOS, and while the tray icon really shows.
   *
   * @returns Whether Noldova Desktop Sample keeps running without windows.
   * @example
   * ```ts
   * import type { IQuitHost } from "@noldova/desktop.electron";
   *
   * export function staysInBackground(host: IQuitHost): boolean {
   *   return host.keepsRunningWithoutWindows();
   * }
   * ```
   */
  keepsRunningWithoutWindows(): boolean;

  /**
   * Whether a window is the last one open.
   *
   * @param prompt The window.
   * @returns Whether no other window is open.
   * @example
   * ```ts
   * import type { IQuitHost, IQuitPrompt } from "@noldova/desktop.electron";
   *
   * export function closesLast(host: IQuitHost, prompt: IQuitPrompt): boolean {
   *   return host.isLast(prompt);
   * }
   * ```
   */
  isLast(prompt: IQuitPrompt): boolean;

  /**
   * Asks the open windows' documents that have a close check whether they may close, one window at a time, stopping
   * at the first window that stays open; nothing saves.
   *
   * @returns A promise of `null` when every window's documents may close, or of the window that stays open and why.
   * @example
   * ```ts
   * import type { IQuitHost, QuitRefusal } from "@noldova/desktop.electron";
   *
   * export function askAsync(host: IQuitHost): Promise<QuitRefusal | null> {
   *   return host.askAllAsync();
   * }
   * ```
   */
  askAllAsync(): Promise<QuitRefusal | null>;

  /**
   * Asks every open window to save, without asking its documents again.
   *
   * @returns A promise of `null` when every window saved, or of the windows that keep Noldova Desktop Sample open and why.
   * @example
   * ```ts
   * import type { IQuitHost, QuitRefusal } from "@noldova/desktop.electron";
   *
   * export function saveAsync(host: IQuitHost): Promise<QuitRefusal | null> {
   *   return host.saveAllAsync();
   * }
   * ```
   */
  saveAllAsync(): Promise<QuitRefusal | null>;

  /**
   * Asks every open window to keep its unsaved texts on the device as they are now and to answer whether none would be lost, and
   * lets no window take input until {@link IQuitHost.stay}. Only these answers count from then on.
   *
   * @param isNow Whether the person chose to quit now, which waits a few seconds at most for an answer.
   * @returns A promise that settles once every window answered or its time is over.
   * @example
   * ```ts
   * import type { IQuitHost } from "@noldova/desktop.electron";
   *
   * export function askAsync(host: IQuitHost): Promise<void> {
   *   return host.askLastTextsAsync(true);
   * }
   * ```
   */
  askLastTextsAsync(isNow: boolean): Promise<void>;

  /**
   * Asks the runtime to stop unless another client uses it, which keeps it running with its work.
   *
   * @param policy How the runtime treats work in progress when no other client uses it.
   * @param withdrawn Takes the request back, once the person is told that text would be lost or ended the quit; the runtime then doesn't act on it any more.
   * @param ended Ends the wait for the runtime to end, once the person ended the quit or quits now.
   * @returns A promise of what came of it.
   * @example
   * ```ts
   * import { StopPolicy } from "@noldova/desktop.protocol";
   * import { type IQuitHost, StopResult } from "@noldova/desktop.electron";
   *
   * export async function isBusyAsync(host: IQuitHost): Promise<boolean> {
   *   const { signal } = new AbortController();
   *   return await host.stopAsync(StopPolicy.IfIdle, signal, signal) === StopResult.Working;
   * }
   * ```
   */
  stopAsync(policy: StopPolicy, withdrawn: AbortSignal, ended: AbortSignal): Promise<StopResult>;

  /**
   * Goes on as before the quit, because the person cancelled it, with windows that take input again; a runtime that ended meanwhile is started again.
   *
   * @example
   * ```ts
   * import type { IQuitHost } from "@noldova/desktop.electron";
   *
   * export function cancelled(host: IQuitHost): void {
   *   host.stay();
   * }
   * ```
   */
  stay(): void;

  /**
   * Finds the window that asks the question about work in progress, opening one when none is open.
   *
   * @returns A promise of the window once its page has painted, or `null` when it closed first.
   * @example
   * ```ts
   * import type { IQuitHost, IQuitPrompt } from "@noldova/desktop.electron";
   *
   * export function findAsync(host: IQuitHost): Promise<IQuitPrompt | null> {
   *   return host.findPromptAsync();
   * }
   * ```
   */
  findPromptAsync(): Promise<IQuitPrompt | null>;

  /**
   * Asks the application to quit, which starts {@link QuitFlow.quitAsync}.
   * @example
   * ```ts
   * import type { IQuitHost } from "@noldova/desktop.electron";
   *
   * export function startQuitting(host: IQuitHost): void {
   *   host.quit();
   * }
   * ```
   */
  quit(): void;

  /**
   * Closes every window without asking again and quits the application.
   * @example
   * ```ts
   * import type { IQuitHost } from "@noldova/desktop.electron";
   *
   * export function end(host: IQuitHost): void {
   *   host.exit();
   * }
   * ```
   */
  exit(): void;

  /**
   * Ends the runtime with the processes it started and quits the application, waiting a few seconds at most.
   *
   * @returns A promise that settles once the application was asked to exit.
   * @example
   * ```ts
   * import type { IQuitHost } from "@noldova/desktop.electron";
   *
   * export function endNowAsync(host: IQuitHost): Promise<void> {
   *   return host.exitNowAsync();
   * }
   * ```
   */
  exitNowAsync(): Promise<void>;

  /**
   * Creates the watch that tells the person why a quit or a close isn't done yet.
   *
   * @param prompt The closing window, or `null` for a quit.
   * @returns The watch, not started yet.
   * @example
   * ```ts
   * import type { IQuitHost, QuitWatch } from "@noldova/desktop.electron";
   *
   * export function watchQuit(host: IQuitHost): QuitWatch {
   *   const watch = host.watch(null);
   *   watch.start();
   *   return watch;
   * }
   * ```
   */
  watch(prompt: IQuitPrompt | null): QuitWatch;
}

/**
 * Why a quit stopped, and the windows whose own answers stopped it.
 */
export declare class QuitRefusal {
  /**
   * What the main process answers the runtime.
   */
  public readonly answer: QuitAnswer;

  /**
   * The windows that stay open. {@link QuitFlow.canCloseAsync} refuses only their closes made while the quit was asking.
   */
  public readonly windows: readonly IQuitPrompt[];

  /**
   * What the windows' pages couldn't save; empty when they kept Noldova Desktop Sample open for another reason.
   */
  public readonly failures: readonly SaveFailure[];

  /**
   * Creates the refusal.
   *
   * @param answer What the main process answers the runtime.
   * @param windows The windows that stay open.
   * @param failures What the windows' pages couldn't save; nothing by default.
   * @example
   * ```ts
   * import { type IQuitPrompt, QuitRefusal } from "@noldova/desktop.electron";
   * import { QuitAnswer } from "@noldova/desktop.protocol";
   *
   * export function refuse(prompt: IQuitPrompt): QuitRefusal {
   *   return new QuitRefusal(QuitAnswer.SaveFailed, [prompt]);
   * }
   * ```
   */
  public constructor(answer: QuitAnswer, windows: readonly IQuitPrompt[], failures?: readonly SaveFailure[]);
}

/**
 * Something a window's page couldn't save as the window closed, as the person reads it.
 */
export declare class SaveFailure {
  /**
   * What couldn't save.
   */
  public readonly title: string;

  /**
   * Why it couldn't.
   */
  public readonly text: string;

  /**
   * Whether all of the module's unsaved text is kept on the device, so ending it now doesn't lose it.
   */
  public readonly isKept: boolean;

  /**
   * Whether it was still saving when the time to save was over, so nothing failed yet.
   */
  public readonly isSaving: boolean;

  /**
   * Creates the failure.
   *
   * @param title What couldn't save.
   * @param text Why it couldn't.
   * @param isKept Whether all of the module's unsaved text is kept on the device; `false` by default.
   * @param isSaving Whether it was still saving when the time to save was over; `false` by default.
   * @example
   * ```ts
   * import { SaveFailure } from "@noldova/desktop.electron";
   *
   * export const failure: SaveFailure = new SaveFailure("Notes couldn't save", "The disk is full.");
   * ```
   */
  public constructor(title: string, text: string, isKept?: boolean, isSaving?: boolean);

  /**
   * Reads the failures a page sends with its answer: the first ones, each text cut at 1,000 characters.
   *
   * @param value What the page sent.
   * @param limit How many failures to read; five when left out.
   * @returns The failures; none when the value isn't a list of them.
   * @example
   * ```ts
   * import { SaveFailure } from "@noldova/desktop.electron";
   *
   * export const failures: readonly SaveFailure[] = SaveFailure.listFrom([{ title: "Notes couldn't save", text: "The disk is full.", isKept: false }]);
   * ```
   */
  public static listFrom(value: unknown, limit?: number): readonly SaveFailure[];
}

/**
 * One module's unsaved text, kept on the device.
 */
export declare class KeptModuleText {
  /**
   * The module's id.
   */
  public readonly moduleId: string;

  /**
   * The text.
   */
  public readonly text: KeptText;

  /**
   * The key of the window that kept it.
   */
  public readonly windowKey: string;

  /**
   * Creates the entry.
   *
   * @param moduleId The module's id.
   * @param text The text.
   * @param windowKey The key of the window that kept it.
   * @example
   * ```ts
   * import { KeptModuleText } from "@noldova/desktop.electron";
   * import { KeptText } from "@noldova/desktop.protocol";
   *
   * export const kept: KeptModuleText = new KeptModuleText("notes", new KeptText("plan", "Your note “Plan”", "Ship it."), "main");
   * ```
   */
  public constructor(moduleId: string, text: KeptText, windowKey: string);

  /**
   * Reads the entry from its JSON form.
   *
   * @param value The parsed JSON value.
   * @returns The entry.
   * @throws JsonException synchronously when the value isn't a valid entry.
   * @example
   * ```ts
   * import { KeptModuleText } from "@noldova/desktop.electron";
   *
   * export const kept: KeptModuleText = KeptModuleText.fromJson({ module: "notes", window: "main", text: { key: "plan", name: "Your note", text: "Ship it.", hasFiles: false } });
   * ```
   */
  public static fromJson(value: unknown): KeptModuleText;

  /**
   * Reads what a window's page sent, which doesn't name the window.
   *
   * @param value The `module` and `text` fields.
   * @param windowKey The window's key.
   * @returns The entry.
   * @throws JsonException synchronously when the value isn't a valid entry.
   * @example
   * ```ts
   * import { KeptModuleText } from "@noldova/desktop.electron";
   *
   * export const kept: KeptModuleText = KeptModuleText.fromPage({ module: "notes", text: { key: "plan", name: "Your note", text: "Ship it.", hasFiles: false } }, "main");
   * ```
   */
  public static fromPage(value: unknown, windowKey: string): KeptModuleText;

  /**
   * Whether this is a module's text under a key, whichever window kept it.
   *
   * @param moduleId The module's id.
   * @param key The key.
   * @returns Whether both are the same.
   * @example
   * ```ts
   * import type { KeptModuleText } from "@noldova/desktop.electron";
   *
   * export function isPlan(kept: KeptModuleText): boolean {
   *   return kept.isFor("notes", "plan");
   * }
   * ```
   */
  public isFor(moduleId: string, key: string): boolean;

  /**
   * Writes the entry in its JSON form.
   *
   * @returns The `module`, `window` and `text` fields.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { KeptModuleText } from "@noldova/desktop.electron";
   *
   * export function write(kept: KeptModuleText): JsonObject {
   *   return kept.toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Why Noldova Desktop Sample or a window isn't closed yet, as the person reads it, with the choice to end it now.
 */
export declare class QuitNotice {
  /**
   * The title.
   */
  public readonly title: string;

  /**
   * The text, one paragraph each.
   */
  public readonly paragraphs: readonly string[];

  /**
   * The text of the button that quits, or closes the window, now.
   */
  public readonly quitText: string;

  /**
   * Whether ending it now loses something that isn't saved, which makes Cancel the button that Enter presses.
   */
  public readonly losesText: boolean;

  /**
   * A name for each loss the person hasn't agreed to yet, for the app alone: no form for the window has it.
   */
  public readonly losses: readonly string[];

  /**
   * Creates the notice.
   *
   * @param title The title.
   * @param paragraphs The text, one paragraph each.
   * @param quitText The text of the button that ends it now.
   * @param losesText Whether ending it now loses something that isn't saved.
   * @param losses A name for each loss the person hasn't agreed to yet; none when left out.
   * @example
   * ```ts
   * import { QuitNotice } from "@noldova/desktop.electron";
   *
   * export const notice: QuitNotice = new QuitNotice("Notes couldn't save", ["The disk is full."], "Quit now", true);
   * ```
   */
  public constructor(title: string, paragraphs: readonly string[], quitText: string, losesText: boolean, losses?: readonly string[]);

  /**
   * Describes a quit or a close that waits because Noldova Desktop Sample is busy.
   *
   * @param isQuit Whether Noldova Desktop Sample quits, rather than one window closing.
   * @param losesText Whether a page reported text that is neither saved nor kept on the device.
   * @param kept The unsaved texts kept on the device; the notice names the first five.
   * @returns The notice.
   * @example
   * ```ts
   * import { QuitNotice } from "@noldova/desktop.electron";
   *
   * export const notice: QuitNotice = QuitNotice.ofWait(true, false, []);
   * ```
   */
  public static ofWait(isQuit: boolean, losesText: boolean, kept: readonly KeptModuleText[], losses?: readonly string[]): QuitNotice;

  /**
   * Describes a quit that waits because it would lose text that isn't saved and can't be kept on the device.
   *
   * @param windows The names of the windows with such text, or none when only one window is open.
   * @param kept The unsaved texts that are kept on the device.
   * @param losses A name for each loss the person hasn't agreed to yet; none when left out.
   * @returns The notice, whose button quits anyway.
   * @example
   * ```ts
   * import { QuitNotice } from "@noldova/desktop.electron";
   *
   * export const notice: QuitNotice = QuitNotice.ofLoss(["Release notes"], []);
   * ```
   */
  public static ofLoss(windows: readonly string[], kept: readonly KeptModuleText[], losses?: readonly string[]): QuitNotice;

  /**
   * Describes a quit or a close that stopped because something couldn't be saved.
   *
   * @param isQuit Whether Noldova Desktop Sample quits, rather than one window closing.
   * @param losesUnsavedText Whether a page reported text that is neither saved nor kept on the device; the notice warns then, also when every failure lost nothing.
   * @param failures What couldn't be saved.
   * @param kept The unsaved texts kept on the device; the notice names the first five.
   * @returns The notice, under the failure's own title when there's one.
   * @example
   * ```ts
   * import { QuitNotice, SaveFailure } from "@noldova/desktop.electron";
   *
   * export const notice: QuitNotice = QuitNotice.ofFailures(true, false, [new SaveFailure("Notes couldn't save", "The disk is full.")], []);
   * ```
   */
  public static ofFailures(
    isQuit: boolean, losesUnsavedText: boolean, failures: readonly SaveFailure[], kept: readonly KeptModuleText[], losses?: readonly string[]): QuitNotice;

  /**
   * Returns the form the window receives.
   *
   * @returns The `title`, `paragraphs`, `quitText` and `losesText` fields.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QuitNotice } from "@noldova/desktop.electron";
   *
   * export const json: JsonObject = QuitNotice.ofWait(true, false).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The question a window shows about work in progress when the person quits.
 */
export declare class QuitQuestion {
  /**
   * The work in progress, as the person reads it.
   */
  public readonly descriptions: readonly string[];

  /**
   * Whether the person chose to wait and Noldova Desktop Sample quits when the work finishes.
   */
  public readonly isWaiting: boolean;

  /**
   * Whether Noldova Desktop Sample asks before it stops for an update rather than before it quits.
   */
  public readonly isUpdate: boolean;

  /**
   * Why Noldova Desktop Sample or the window isn't closed yet, shown in place of the work, or `null` for the question about work.
   */
  public readonly notice: QuitNotice | null;

  /**
   * The number of the question, by which an answer says which one the person saw.
   */
  public readonly number: number;

  /**
   * Creates the question.
   *
   * @param descriptions The work in progress.
   * @param isWaiting Whether the person chose to wait.
   * @param isUpdate Whether Noldova Desktop Sample asks before it stops for an update.
   * @param notice Why it isn't closed yet, or `null`, the default, for the question about work.
   * @param number The number of the question, by which an answer says which one the person saw; 0 when left out.
   * @example
   * ```ts
   * import { QuitQuestion } from "@noldova/desktop.electron";
   *
   * export const question: QuitQuestion = new QuitQuestion(["Indexing the project"], false, false);
   * ```
   */
  public constructor(descriptions: readonly string[], isWaiting: boolean, isUpdate: boolean, notice?: QuitNotice | null, number?: number);

  /**
   * Returns the form the window receives.
   *
   * @returns The `descriptions`, `isWaiting` and `isUpdate` fields, and `notice` when it has one.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { QuitQuestion } from "@noldova/desktop.electron";
   *
   * export const json: JsonObject = new QuitQuestion([], true, false).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Stops every process of the installation before an update replaces its files, then calls the updater's handoff:
 * it asks about work in progress, holds the launch barrier, has every runtime's clients save, stops every runtime and
 * verifies by process id and start that each process has exited.
 */
export declare class UpdateStop {
  /**
   * Creates the update stop.
   *
   * @param installation The installation whose record and launch barrier it uses.
   * @param presence Finds processes in the process table.
   * @param connectAsync Connects to the runtime of a recorded data directory as the client `update`, without starting
   * one, calling the first callback each time the runtime reports a change of its work or disconnects, and the second
   * once the runtime runs on after an update given up, or disconnects; resolves `null` when the directory is not in use
   * by this installation.
   * @param asker Asks the person about the work in progress, listed by data directory, and can read it again to
   * keep the list current while the person waits for it, waiting between readings for a runtime's change: the wait
   * ends at once for a change that came since the last one ended, and rejects when its signal aborts.
   * @param processId The coordinating main process's process id.
   * @param productVersion The coordinating main process's product version.
   * @param now Reads the current time, in milliseconds.
   * @param wait Resolves after the given number of milliseconds; the signal, when given, ends the wait early once nothing
   * waits for it anymore.
   * @param restart Starts the replaced AppImage once this main process has exited, or `null` when the main process does not run
   * from an AppImage.
   * @param log Records a barrier that could not be removed after the update stopped, even when tried again a second
   * later.
   * @param backUpAsync Backs up the databases of a recorded data directory once its runtime has exited;
   * `UpdateBackup.createAsync` of `@noldova/desktop.runtime` by default.
   * @param requireSpaceAsync Checks, before the first copy, that each drive has the space for all the databases it gets a
   * copy of; `UpdateBackup.requireSpaceAsync` of `@noldova/desktop.runtime` by default.
   * @param requireListedAsync Checks, before anything stops, that the update waits for every terminal host it has to in a
   * recorded data directory, as `UpdateTargetConnector.requireListedAsync` does; checks nothing by default.
   * @example
   * ```ts
   * import { setTimeout as delay } from "node:timers/promises";
   *
   * import { AppImageRestart, UpdateStop, UpdateWorkQuestion } from "@noldova/desktop.electron";
   * import { ChildProcessStarter, type Installation, ProcessPresence } from "@noldova/desktop.runtime";
   *
   * export function create(installation: Installation, errorFile: string): UpdateStop {
   *   const restart = AppImageRestart.find(process.platform, process.env, process.execPath, process.argv.slice(1), new ChildProcessStarter(), process.pid, errorFile);
   *   return new UpdateStop(
   *     installation, ProcessPresence.create(process.platform), () => Promise.resolve(null), new UpdateWorkQuestion(() => Promise.resolve(null)),
   *     process.pid, "0.2.0", Date.now, (t, signal) => delay(t, undefined, { signal }), restart, console.error);
   * }
   * ```
   */
  public constructor(
    installation: Installation,
    presence: Pick<ProcessPresence, "stampAsync" | "isRunningAsync">,
    connectAsync: (dataDirectory: string, onChange: () => void, onResumed: () => void) => Promise<IUpdateTarget | null>,
    asker: IUpdateWorkAsker,
    processId: number,
    productVersion: string,
    now: () => number,
    wait: (milliseconds: number, signal?: AbortSignal) => Promise<void>,
    restart: AppImageRestart | null,
    log: (text: string) => void,
    backUpAsync?: (dataDirectory: string) => Promise<unknown>,
    requireSpaceAsync?: (dataDirectories: readonly string[]) => Promise<void>,
    requireListedAsync?: (dataDirectory: string, processes: readonly UpdateProcess[]) => Promise<void>);

  /**
   * Stops the installation for an update and calls the handoff. It asks about work in progress, holds the launch barrier
   * as `Preparing` and asks each runtime `desktop.update`, so no new work starts. When the person chose Stop,
   * `desktop.stop` then stops all work, also what started since they answered. Otherwise it stops only idle runtimes:
   * when work started since the last reading, it releases the barrier, waits up to 10 seconds for the runtimes to run
   * on, and asks, or waits, again. It waits for every runtime and every process they listed except the main processes to exit, for as
   * long as a runtime's stop may take: the default `ProcessSettings.stopLimit` plus 10 seconds, 28 seconds. It
   * backs up the databases of every recorded data directory, one after another, sets the barrier to `Closing`, waits up to 10 seconds for the other main processes, those the runtimes listed and
   * those recorded in the installation that still run, then sets it to `HandedOff`. From an AppImage, it then starts the
   * restart before the handoff, and ends the restart when the handoff fails. Every connection closes when it
   * ends. When the handoff names the process that took over, the barrier records it, so the barrier holds while that
   * process runs; when that process cannot be found or the record cannot be written, the barrier stays without it, and
   * a record that cannot be written is logged and reported in the result.
   *
   * @param version The version being installed.
   * @param handOffAsync The updater's handoff, which starts what replaces the application's files and resolves that
   * process's id, or `null` when the platform does not give one.
   * @returns A promise of the result: handed off once the handoff has run, with whether the barrier records the
   * process that took over, or cancelled when the person cancelled at the question about work, with nothing changed.
   * @throws {UpdateStopException} Rejected with the reason when another update holds the barrier, a runtime
   * refused or something did not save, a process or main process did not exit in time, or a data
   * directory's databases could not be backed up, with the backup's failure as its cause; any other
   * failure, as of reading the process table, starting the AppImage restart or the handoff, gives the reason that the
   * update stopped on an unexpected error, with the failure as its cause. The barrier it held is removed first, so
   * every surviving runtime and main process resumes. Once the handoff has run, the barrier stays.
   * @throws {UpdateHandoffException} Rejected as the handoff rejected it, after the same cleanup.
   * @example
   * ```ts
   * import type { UpdateStop, UpdateStopResult } from "@noldova/desktop.electron";
   *
   * export function restartAsync(stop: UpdateStop, handOffAsync: () => Promise<number | null>): Promise<UpdateStopResult> {
   *   return stop.runAsync("0.3.0", handOffAsync);
   * }
   * ```
   */
  public runAsync(version: string, handOffAsync: () => Promise<number | null>): Promise<UpdateStopResult>;
}

/**
 * How an {@link UpdateStop} ended without failing: handed off, or cancelled at the question about work.
 */
export declare class UpdateStopResult {
  /**
   * Whether the handoff ran; `false` when the person cancelled at the question about work.
   */
  public readonly isHandedOff: boolean;

  /**
   * Whether the barrier holds all the handoff gave it: `false` when cancelled, or when the handoff named a running
   * process that the barrier could not be rewritten to record, so the barrier does not hold while that process runs;
   * `true` otherwise, also when the handoff named no process or one that could not be found.
   */
  public readonly isHandoffRecorded: boolean;

  private constructor();

  /**
   * The result of a stop the person cancelled at the question about work.
   *
   * @returns The result.
   * @example
   * ```ts
   * import { UpdateStopResult } from "@noldova/desktop.electron";
   *
   * export const result: UpdateStopResult = UpdateStopResult.cancelled();
   * ```
   */
  public static cancelled(): UpdateStopResult;

  /**
   * The result of a stop whose handoff ran.
   *
   * @param isHandoffRecorded Whether the barrier holds all the handoff gave it.
   * @returns The result.
   * @example
   * ```ts
   * import { UpdateStopResult } from "@noldova/desktop.electron";
   *
   * export const result: UpdateStopResult = UpdateStopResult.handedOff(true);
   * ```
   */
  public static handedOff(isHandoffRecorded: boolean): UpdateStopResult;
}

/**
 * Connects an {@link UpdateStop} to the runtime of a data directory in the installation's record, as the client
 * `update`. A directory without discovery that no runtime owns, or whose discovery names another program, is skipped.
 * A directory owned without discovery has a runtime that is still starting: the connector waits up to 15 seconds for
 * its discovery, skips the directory when the ownership ends first and fails the update when the time runs out. It
 * attaches without starting a runtime or taking over another build's, and identifies the runtime by the process id its
 * discovery names.
 */
export declare class UpdateTargetConnector {
  /**
   * Creates the connector.
   *
   * @param installationFolder The installation's folder.
   * @param locate Gives the folder of the installation a program belongs to, as `Installation.locate` does.
   * @param createLauncher Creates the launcher of a data directory.
   * @param presence Identifies the runtime's process.
   * @param now Reads the current time, in milliseconds.
   * @param wait Resolves after the given number of milliseconds.
   * @param listHostsAsync Lists the terminal hosts that run in a data directory; `RunningTerminalHost.listAsync` of
   * `@noldova/desktop.runtime` by default.
   * @param platform The platform, as `process.platform` names it, the running one by default.
   * @example
   * ```ts
   * import { setTimeout as delay } from "node:timers/promises";
   *
   * import { type IRuntimeLauncher, UpdateTargetConnector } from "@noldova/desktop.electron";
   * import { type DataDirectory, ProcessPresence } from "@noldova/desktop.runtime";
   *
   * export function create(createLauncher: (dataDirectory: DataDirectory) => IRuntimeLauncher): UpdateTargetConnector {
   *   return new UpdateTargetConnector("/home/person/.config/Noldova Desktop Sample/installations/0123456789abcdef", () => "/home/person/.config/Noldova Desktop Sample/installations/0123456789abcdef",
   *     createLauncher, ProcessPresence.create("linux"), Date.now, t => delay(t));
   * }
   * ```
   */
  public constructor(
    installationFolder: string,
    locate: (program: string) => string,
    createLauncher: (dataDirectory: DataDirectory) => IRuntimeLauncher,
    presence: Pick<ProcessPresence, "stampAsync">,
    now: () => number,
    wait: (milliseconds: number) => Promise<void>,
    listHostsAsync?: (dataDirectory: DataDirectory) => Promise<readonly RunningTerminalHost[]>,
    platform?: string);

  /**
   * Connects to the data directory's runtime; where none runs but the
   * installation's terminal host still holds lasting pseudo-terminals there,
   * it starts the runtime, so the update can end them.
   *
   * @param root The data directory's root.
   * @param onChange Called each time the runtime publishes `desktop.work` and when the connection ends.
   * @param onResumed Called when the runtime publishes `desktop.updateEnded`, so it runs on, and when the connection ends.
   * @returns A promise of the runtime, its process and the connection, or `null` when the directory is skipped or its
   * runtime stopped before the connection.
   * @throws {UpdateStopException} Rejected with a readable reason when the runtime cannot be reached or its process
   * cannot be identified; the connection is then closed.
   * @example
   * ```ts
   * import type { IUpdateTarget, UpdateTargetConnector } from "@noldova/desktop.electron";
   *
   * export function connectAsync(connector: UpdateTargetConnector): Promise<IUpdateTarget | null> {
   *   return connector.connectAsync("/home/person/.noldova-desktop", () => undefined, () => undefined);
   * }
   * ```
   */
  public connectAsync(root: string, onChange: () => void, onResumed: () => void): Promise<IUpdateTarget | null>;

  /**
   * Requires that every terminal host of this build that the installation runs in the data directory is among the processes the
   * update waits for, and on Windows that none of another version runs there.
   *
   * @param root The data directory's root.
   * @param processes The processes the update waits for.
   * @returns A promise that resolves when it is so.
   * @throws {UpdateStopException} Rejected with a readable reason when it isn't, or can't be known.
   * @example
   * ```ts
   * import type { UpdateTargetConnector } from "@noldova/desktop.electron";
   *
   * export function requireAsync(connector: UpdateTargetConnector): Promise<void> {
   *   return connector.requireListedAsync("/home/person/.noldova-desktop", []);
   * }
   * ```
   */
  public requireListedAsync(root: string, processes: readonly UpdateProcess[]): Promise<void>;
}

/**
 * The Linux handoff of an update: replaces the AppImage file in place with the downloaded one, keeping its location,
 * its name and its permissions, so its launchers still start it. The download is copied to a file with a unique name
 * beside the AppImage, created only when no file has that name, given the AppImage's permissions and flushed to disk,
 * and then renamed over the AppImage, so the AppImage is always either the old version or the whole new one; the
 * folder is then flushed to disk too, and a flush that fails is logged, since the AppImage is already replaced. Before
 * the copy, the copies an earlier replacement of that AppImage left behind are removed: only the files named
 * `.<AppImage name>.<UUID>.part`, the name a replacement gives its copy. It runs only as the handoff, while the
 * update's launch barrier holds, so no other replacement of the AppImage runs. A link to the AppImage is followed and
 * the file it names is replaced. The download is kept, and on any failure the copy is removed and the AppImage is
 * left as it was. No process takes the handoff; {@link AppImageRestart} starts the new version once the main process has
 * exited.
 */
export declare class AppImageReplacement {
  /**
   * Creates the replacement of an AppImage file.
   *
   * @param image The AppImage file, or a link to it.
   * @param log Writes a line to the main process's log, such as a folder that could not be flushed to disk after the replacement.
   * @example
   * ```ts
   * import { AppImageReplacement } from "@noldova/desktop.electron";
   *
   * export const replacement: AppImageReplacement = new AppImageReplacement("/home/person/Applications/Noldova Desktop Sample.AppImage", console.log);
   * ```
   */
  public constructor(image: string, log: (text: string) => void);

  /**
   * Why the AppImage can't be replaced, read now: the AppImage, after its links, can't be found, or its folder can't be
   * written; `null` when it can. The main process reads it once, before it checks for updates, so an update it could never
   * install is refused before anything downloads or stops.
   *
   * @example
   * ```ts
   * import type { AppImageReplacement } from "@noldova/desktop.electron";
   *
   * export function canReplace(replacement: AppImageReplacement): boolean {
   *   return replacement.refusal === null;
   * }
   * ```
   */
  public get refusal(): string | null;

  /**
   * Replaces the AppImage with the downloaded file.
   *
   * @param download The downloaded and validated AppImage of the new version.
   * @returns A promise that resolves once the AppImage has been replaced.
   * @throws {UpdateHandoffException} Rejected with the reason when the AppImage cannot be read, its folder cannot be
   * written, or the download cannot be copied or put in its place; the AppImage is then left as it was.
   * @example
   * ```ts
   * import { AppImageReplacement } from "@noldova/desktop.electron";
   *
   * export function handOffAsync(image: string, download: string): Promise<void> {
   *   return new AppImageReplacement(image, console.log).replaceAsync(download);
   * }
   * ```
   */
  public replaceAsync(download: string): Promise<void>;
}

/**
 * Hands a ready update over to what installs it, once every process of the installation has stopped: the step
 * `UpdateStop.runAsync` runs last. Each platform's handoff first hashes the downloaded file again and refuses one whose
 * SHA-512 no longer matches the ready record.
 */
export interface IUpdateHandoff {
  /**
   * Why this copy of Noldova Desktop Sample can never install an update, known before anything is downloaded or stopped, or
   * `null` when it can. The update controller then shows the update as failed with this reason instead of downloading
   * it or offering Restart to update.
   *
   * @example
   * ```ts
   * import type { IUpdateHandoff } from "@noldova/desktop.electron";
   *
   * export function canInstall(handoff: IUpdateHandoff): boolean {
   *   return handoff.refusal === null;
   * }
   * ```
   */
  readonly refusal: string | null;

  /**
   * Whether installing the update may need an administrator's password on macOS, because this account can't write
   * the app or its folder. Restart to update then says so and asks to continue before anything is stopped.
   *
   * @example
   * ```ts
   * import type { IUpdateHandoff } from "@noldova/desktop.electron";
   *
   * export function asksForPassword(handoff: IUpdateHandoff): boolean {
   *   return handoff.needsAdministrator;
   * }
   * ```
   */
  readonly needsAdministrator: boolean;

  /**
   * Hands the update over.
   *
   * @param record The ready update.
   * @returns A promise of the id of the process that takes the update over, or `null` when none does.
   * @throws {UpdateHandoffException} Rejected with the reason when the update cannot be handed over; nothing is installed.
   * @example
   * ```ts
   * import type { IUpdateHandoff, UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export function handOffAsync(handoff: IUpdateHandoff, record: UpdateReadyRecord): Promise<number | null> {
   *   return handoff.handOffAsync(record);
   * }
   * ```
   */
  handOffAsync(record: UpdateReadyRecord): Promise<number | null>;

  /**
   * Removes what an earlier handoff of the installation left behind. The main process calls it at start, before its
   * updater.
   *
   * @returns A promise that resolves once that is removed or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { IUpdateHandoff } from "@noldova/desktop.electron";
   *
   * export function tidyAsync(handoff: IUpdateHandoff): Promise<void> {
   *   return handoff.clearAsync();
   * }
   * ```
   */
  clearAsync(): Promise<void>;
}

/**
 * The part of Electron's `autoUpdater`, Squirrel.Mac, that stages a macOS update.
 */
export interface INativeUpdater {
  /**
   * Points Squirrel.Mac at the feed it fetches the update from.
   *
   * @param options The feed's address and the headers each request to it carries.
   * @example
   * ```ts
   * import type { INativeUpdater } from "@noldova/desktop.electron";
   *
   * export function point(updater: INativeUpdater): void {
   *   updater.setFeedURL({ url: "http://127.0.0.1:8080", headers: {} });
   * }
   * ```
   */
  setFeedURL(options: { readonly url: string; readonly headers: Record<string, string> }): void;

  /**
   * Asks Squirrel.Mac to fetch the update from the feed {@link INativeUpdater.setFeedURL} set and stage it.
   *
   * @example
   * ```ts
   * import type { INativeUpdater } from "@noldova/desktop.electron";
   *
   * export function stage(updater: INativeUpdater): void {
   *   updater.checkForUpdates();
   * }
   * ```
   */
  checkForUpdates(): void;

  /**
   * Listens for an event: `update-downloaded` once the update is staged, `error` with the failure.
   *
   * @param event The event's name.
   * @param listener Receives the event's values.
   * @returns The updater.
   * @example
   * ```ts
   * import type { INativeUpdater } from "@noldova/desktop.electron";
   *
   * export function onStaged(updater: INativeUpdater, run: () => void): void {
   *   updater.on("update-downloaded", run);
   * }
   * ```
   */
  on(event: string, listener: (...values: unknown[]) => void): unknown;

  /**
   * Listens for the next occurrence of an event only.
   *
   * @param event The event's name.
   * @param listener Receives the event's values.
   * @returns The updater.
   * @example
   * ```ts
   * import type { INativeUpdater } from "@noldova/desktop.electron";
   *
   * export function onFailure(updater: INativeUpdater, run: (error: unknown) => void): void {
   *   updater.once("error", run);
   * }
   * ```
   */
  once(event: string, listener: (...values: unknown[]) => void): unknown;

  /**
   * Stops listening for an event.
   *
   * @param event The event's name.
   * @param listener A listener given to {@link INativeUpdater.on}.
   * @returns The updater.
   * @example
   * ```ts
   * import type { INativeUpdater } from "@noldova/desktop.electron";
   *
   * export function offStaged(updater: INativeUpdater, run: () => void): void {
   *   updater.removeListener("update-downloaded", run);
   * }
   * ```
   */
  removeListener(event: string, listener: (...values: unknown[]) => void): unknown;

  /**
   * Quits the application, so the ShipIt process installs the staged update, and has it start the new version.
   *
   * @throws {Error} When Squirrel.Mac has no staged update to install.
   * @example
   * ```ts
   * import type { INativeUpdater } from "@noldova/desktop.electron";
   *
   * export function install(updater: INativeUpdater): void {
   *   updater.quitAndInstall();
   * }
   * ```
   */
  quitAndInstall(): void;
}

/**
 * The ShipIt process Squirrel.Mac starts, as the launchd job `<bundle id>.ShipIt`, once it has staged an update; it
 * installs the update when the main process quits.
 */
export interface IShipItProcess {
  /**
   * Finds the job's process.
   *
   * @returns A promise of its process id, or `null` when none runs.
   * @example
   * ```ts
   * import type { IShipItProcess } from "@noldova/desktop.electron";
   *
   * export function findAsync(shipIt: IShipItProcess): Promise<number | null> {
   *   return shipIt.findAsync();
   * }
   * ```
   */
  findAsync(): Promise<number | null>;

  /**
   * Removes the job from the person's launchd domain, so quitting installs nothing; a job in the system domain stays
   * and still installs the update at the next quit.
   *
   * @returns A promise that resolves once the job is removed.
   * @example
   * ```ts
   * import type { IShipItProcess } from "@noldova/desktop.electron";
   *
   * export function removeAsync(shipIt: IShipItProcess): Promise<void> {
   *   return shipIt.removeAsync();
   * }
   * ```
   */
  removeAsync(): Promise<void>;

  /**
   * Removes the job only when it is listed without a process, as a finished install leaves it.
   *
   * @returns A promise that resolves once such a job is removed, or at once when there is none.
   * @example
   * ```ts
   * import type { IShipItProcess } from "@noldova/desktop.electron";
   *
   * export function tidyAsync(shipIt: IShipItProcess): Promise<void> {
   *   return shipIt.removeStoppedAsync();
   * }
   * ```
   */
  removeStoppedAsync(): Promise<void>;
}

/**
 * The Windows handoff of an update. It copies the downloaded installer into a new folder of its own under
 * `handoff` in the installation's folder, restricted to the current user, with a copy that fails when the file
 * exists. It then holds the copy open with read sharing only, so it can be read and started but not written,
 * renamed or deleted, hashes it again and gives it to the installer's start, which checks its publisher and starts
 * it. The installer reads its own file after it has started, so the copy stays held until this main process exits; a
 * failure lets it go and removes its folder. A later start removes the `handoff` folder, which a running installer
 * keeps in place.
 */
export declare class InstallerHandoff implements IUpdateHandoff {
  /**
   * Always `false`: this handoff never needs macOS's administrator's password.
   *
   * @example
   * ```ts
   * import type { InstallerHandoff } from "@noldova/desktop.electron";
   *
   * export function asksForPassword(handoff: InstallerHandoff): boolean {
   *   return handoff.needsAdministrator;
   * }
   * ```
   */
  public readonly needsAdministrator: boolean;

  /**
   * Always `null`: whether the installer may run is known only once it is copied and its publisher checked.
   *
   * @example
   * ```ts
   * import type { InstallerHandoff } from "@noldova/desktop.electron";
   *
   * export function canInstall(handoff: InstallerHandoff): boolean {
   *   return handoff.refusal === null;
   * }
   * ```
   */
  public readonly refusal: string | null;

  /**
   * Creates the handoff.
   *
   * @param installationFolder The installation's folder.
   * @param protectAsync Restricts a new folder to the current user.
   * @param files Holds a file open for reading and closes it, as `WindowsProcessApi` does.
   * @param startAsync Checks the installer's publisher and starts it, resolving to its process id.
   * @param log Records a failed attempt's folder that cannot be removed.
   * @example
   * ```ts
   * import { SystemCommand, WindowsFolderProtector, WindowsProcessApi } from "@noldova/desktop.runtime";
   * import { InstallerHandoff } from "@noldova/desktop.electron";
   *
   * export function create(installationFolder: string, startAsync: (installer: string) => Promise<number>): InstallerHandoff {
   *   const protector = new WindowsFolderProtector(new SystemCommand(), process.env);
   *   return new InstallerHandoff(installationFolder, t => protector.protectAsync(t), WindowsProcessApi.create(), startAsync, console.error);
   * }
   * ```
   */
  public constructor(
    installationFolder: string,
    protectAsync: (folder: string) => Promise<void>,
    files: Pick<IWindowsProcessApi, "openFileForReading" | "closeHandle">,
    startAsync: (installer: string) => Promise<number>,
    log: (text: string) => void);

  /**
   * Removes the copies earlier handoffs left in the installation's folder, logging a copy that cannot be removed
   * yet, such as one a running installer holds.
   *
   * @returns A promise that resolves once the copies are removed or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { InstallerHandoff } from "@noldova/desktop.electron";
   *
   * export function tidyAsync(handoff: InstallerHandoff): Promise<void> {
   *   return handoff.clearAsync();
   * }
   * ```
   */
  public clearAsync(): Promise<void>;

  /**
   * Copies, holds and checks the installer, then starts it.
   *
   * @param record The ready update, whose file is the downloaded installer.
   * @returns A promise of the installer's process id.
   * @throws {StaleUpdateException} Rejected when the copy's SHA-512 no longer matches the ready record.
   * @throws {UpdateHandoffException} Rejected when the folder cannot be made or restricted, the installer cannot be
   * copied, held or read, or the start refuses it, as for a publisher that isn't Noldova Desktop Sample's.
   * @example
   * ```ts
   * import type { InstallerHandoff, UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export function startAsync(handoff: InstallerHandoff, record: UpdateReadyRecord): Promise<number> {
   *   return handoff.handOffAsync(record);
   * }
   * ```
   */
  public handOffAsync(record: UpdateReadyRecord): Promise<number>;
}

/**
 * The Linux handoff of an update: hashes the downloaded AppImage again and has {@link AppImageReplacement} put it in
 * place of the running one. No process takes the update over; {@link AppImageRestart} starts the new version.
 */
export declare class AppImageHandoff implements IUpdateHandoff {
  /**
   * Always `false`: this handoff never needs macOS's administrator's password.
   *
   * @example
   * ```ts
   * import type { AppImageHandoff } from "@noldova/desktop.electron";
   *
   * export function asksForPassword(handoff: AppImageHandoff): boolean {
   *   return handoff.needsAdministrator;
   * }
   * ```
   */
  public readonly needsAdministrator: boolean;

  /**
   * Why the update cannot be installed: the main process doesn't run from an AppImage, or the folder refusal it was
   * created with; `null` when neither holds.
   *
   * @example
   * ```ts
   * import type { AppImageHandoff } from "@noldova/desktop.electron";
   *
   * export function canInstall(handoff: AppImageHandoff): boolean {
   *   return handoff.refusal === null;
   * }
   * ```
   */
  public get refusal(): string | null;

  /**
   * Creates the handoff.
   *
   * @param replacement Replaces the AppImage with the download, or `null` when the main process doesn't run from an AppImage.
   * @param verifyAsync Checks the ready update's signature again, as {@link UpdateSignatureCheck.checkReadyAsync} does,
   * and resolves to why it failed, or `null` when it passed.
   * @param folderRefusal Why the AppImage can't be replaced, such as {@link AppImageReplacement.refusal}; `null` by default.
   * @example
   * ```ts
   * import { ProductInfo } from "@noldova/desktop.runtime";
   * import { AppImageHandoff, AppImageReplacement, UpdateSignatureCheck } from "@noldova/desktop.electron";
   *
   * const check = new UpdateSignatureCheck(ProductInfo.current.linuxUpdateKeys, process.platform, process.arch, console.log, Date.now);
   * const replacement = new AppImageReplacement("/home/person/Applications/Noldova Desktop Sample.AppImage", console.log);
   *
   * export const handoff: AppImageHandoff = new AppImageHandoff(replacement, t => check.checkReadyAsync(t), replacement.refusal);
   * ```
   */
  public constructor(replacement: Pick<AppImageReplacement, "replaceAsync"> | null, verifyAsync: (record: UpdateReadyRecord) => Promise<string | null>,
    folderRefusal?: string | null);

  /**
   * Checks the download and its signature, and replaces the AppImage with it.
   *
   * @param record The ready update.
   * @returns A promise of `null` once the AppImage is replaced.
   * @throws {StaleUpdateException} Rejected when the download's SHA-512 no longer matches the ready record.
   * @throws {UpdateUnsignedAtHandoffException} Rejected when the ready update carries no valid signature by a key the
   * build ships, as when the record was written by something other than this app.
   * @throws {UpdateHandoffException} Rejected when the main process doesn't run from an AppImage or the AppImage cannot be
   * replaced.
   * @example
   * ```ts
   * import type { AppImageHandoff, UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export async function replaceAsync(handoff: AppImageHandoff, record: UpdateReadyRecord): Promise<void> {
   *   await handoff.handOffAsync(record);
   * }
   * ```
   */
  public handOffAsync(record: UpdateReadyRecord): Promise<null>;

  /**
   * Leaves nothing to remove, since a failed replacement removes its own copy; the next replacement removes any copy an interrupted one left.
   *
   * @returns A promise that resolves once that is done or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { AppImageHandoff } from "@noldova/desktop.electron";
   *
   * export function tidyAsync(handoff: AppImageHandoff): Promise<void> {
   *   return handoff.clearAsync();
   * }
   * ```
   */
  public clearAsync(): Promise<void>;
}

/**
 * Asks an Electron profile's folder who holds its single-instance lock and whether it takes a write: on macOS and Linux
 * it connects to the lock's socket, and on Windows it opens the lock's file, which the instance that holds it shares with
 * no one.
 */
export declare class ProfileFolderHost implements IProfileFolderHost {
  /**
   * @param platform The operating system, Node.js's `process.platform`.
   * @param locks Opens the lock's file and reads the link to its socket; Node.js's own by default.
   * @example
   * ```ts
   * import { ProfileFolderHost } from "@noldova/desktop.electron";
   *
   * export function createProfiles(): ProfileFolderHost {
   *   return new ProfileFolderHost(process.platform);
   * }
   * ```
   */
  public constructor(platform: string, locks?: IProfileLockFiles);

  public findHolderAsync(profile: string): Promise<ProfileHolder>;

  public createAsync(profile: string): Promise<void>;

  public tryWritingAsync(folder: string): Promise<void>;

  public readFreeBytesAsync(folder: string): Promise<number>;

  public removeAsync(folder: string): Promise<void>;
}

/**
 * Ends a start that Electron refused the single-instance lock: it quits without a word when another instance answers, and
 * otherwise shows why in a message box and quits, without ever opening the profile, which two instances must never share.
 */
export declare class RefusedStart {
  /**
   * @param app Electron's `app`.
   * @param dialog Shows the message box.
   * @param process The platform, the main process's own id, the system's temporary folder, and what asks the profile's folder.
   * @param log The main process's log.
   * @param profile The profile folder, Electron's `userData`.
   * @example
   * ```ts
   * import { RefusedStart, type IApplicationHost, type IDialogHost, type IMainProcessEnvironment, type MainProcessLog } from "@noldova/desktop.electron";
   *
   * export function createRefused(app: IApplicationHost, dialog: IDialogHost, process: IMainProcessEnvironment, log: MainProcessLog): RefusedStart {
   *   return new RefusedStart(app, dialog, process, log, "/home/person/.noldova/desktop/main");
   * }
   * ```
   */
  public constructor(
    app: Pick<IApplicationHost, "exit" | "getPath" | "setPath" | "whenReady">,
    dialog: Pick<IDialogHost, "showMessageBox">,
    process: Pick<IMainProcessEnvironment, "platform" | "processId" | "profiles" | "temporaryFolder">,
    log: Pick<MainProcessLog, "writeShared">,
    profile: string);

  /**
   * Leaves the profile for an empty stand-in at once, so call it in the same step the lock was refused in, then exits with code 0 when another
   * instance answers, and otherwise shows why the app can't start and exits with code 1.
   *
   * @returns A promise that settles once it's known which; the box opens after it, since an app started by its path, as in development, is ready only once the main process's entry has loaded.
   * @example
   * ```ts
   * import type { RefusedStart } from "@noldova/desktop.electron";
   *
   * export async function endAsync(refused: RefusedStart): Promise<void> {
   *   await refused.endAsync();
   * }
   * ```
   */
  public endAsync(): Promise<void>;
}

/**
 * The one-time move of a macOS app that names an install folder, from `/Applications/<Product>.app`, where an earlier
 * release installed it, into `/Applications/<Folder>/<Product>.app`, and the removal of the old copy and of a second copy
 * a person installed in the home folder's Applications. The data folder stays where it is.
 */
export declare class InstallFolderMove {
  /**
   * Creates the move.
   *
   * @param app The application, which waits until ready, starts the moved copy and exits.
   * @param shell The shell that moves the old copy to the Trash.
   * @param process The main process's platform, program, command line, environment, process id, programs and files, and
   *   the probe that tells whether another process still runs.
   * @param log The main process's log, which the move writes to and flushes before it exits.
   * @example
   * ```ts
   * import { InstallFolderMove, type IApplicationHost, type IMainProcessEnvironment, type IMainProcessLog, type IShellHost } from "@noldova/desktop.electron";
   *
   * export function createMove(app: IApplicationHost, shell: IShellHost, process: IMainProcessEnvironment, log: IMainProcessLog): InstallFolderMove {
   *   return new InstallFolderMove(app, shell, process, log);
   * }
   * ```
   */
  public constructor(app: Pick<IApplicationHost, "whenReady" | "releaseSingleInstanceLock" | "relaunch" | "exit">, shell: Pick<IShellHost, "trashItem">,
    process: Pick<IMainProcessEnvironment, "platform" | "execPath" | "argv" | "env" | "processId" | "programs" | "files" | "probeProcess">, log: IMainProcessLog);

  /**
   * Moves a packaged macOS app running from `/Applications/<Product>.app` into its install folder once: copies it with
   * `ditto` beside the target under a name unique to this process and renames it into place, which fails rather than
   * nesting when the target appeared meanwhile, starts the copy in the folder with the same arguments and exits, leaving
   * the old copy in place, since macOS relaunches from the running bundle. When the folder already holds the app, with the
   * same bundle id and the same version or a release version as new or newer than this copy's, it starts that one the same
   * way; any other bundle there is left alone, and so is this copy. Where it can't write the folder, it removes its unfinished copy, logs why and keeps running where it is.
   * Before it copies, it removes the unfinished copies, `.<process id>-<Product>.app`, that processes which are gone left
   * in the folder, and logs any it can't remove. When the app runs from `/Applications/<Folder>/<Product>.app` itself, it
   * moves the old copy, `/Applications/<Product>.app`, and a copy in `$HOME/Applications/<Folder>/<Product>.app` to the
   * Trash when that copy has the same bundle id and the same version or a release version as old or older, logs and
   * leaves any other or one whose path resolves anywhere but itself, and keeps running.
   *
   * @param isPackaged Whether this is a packaged build; a development build never moves.
   * @param productName The product's name, that of its `.app` bundle.
   * @param installFolder The folder the app installs in, or `null` when it names none.
   * @returns `true` once it started the copy in the folder and is exiting, or `false` when the app keeps running here.
   * @example
   * ```ts
   * import type { InstallFolderMove } from "@noldova/desktop.electron";
   *
   * export async function shouldStopAsync(move: InstallFolderMove): Promise<boolean> {
   *   return await move.runAsync(true, "Sample", "Sample Makers");
   * }
   * ```
   */
  public runAsync(isPackaged: boolean, productName: string, installFolder: string | null): Promise<boolean>;
}

/**
 * The handoff of an update on Linux for a copy installed from the Debian package: hashes the downloaded `.deb` again,
 * checks its signature, and runs the package's update installer, `resources/linux-update-install`, through pkexec, which
 * asks for an administrator's permission. As root, the installer copies the `.deb` into a folder only root can write,
 * requires the copy's SHA-512 to be the checked one, and installs the copy with dpkg, so a file changed after the check
 * is never installed. No process takes the update over; {@link AppImageRestart} starts the new version.
 */
export declare class DebianHandoff implements IUpdateHandoff {
  /**
   * Always `false`: this handoff never needs macOS's administrator's password.
   *
   * @example
   * ```ts
   * import type { DebianHandoff } from "@noldova/desktop.electron";
   *
   * export function asksForPassword(handoff: DebianHandoff): boolean {
   *   return handoff.needsAdministrator;
   * }
   * ```
   */
  public readonly needsAdministrator: boolean;

  /**
   * Why the update cannot be installed when the system has no pkexec or the package's update installer is missing or
   * can be changed by someone other than root, or `null` when it can.
   *
   * @example
   * ```ts
   * import type { DebianHandoff } from "@noldova/desktop.electron";
   *
   * export function canInstall(handoff: DebianHandoff): boolean {
   *   return handoff.refusal === null;
   * }
   * ```
   */
  public get refusal(): string | null;

  /**
   * Creates the handoff.
   *
   * @param findInstaller Gives the pkexec program that runs the update installer as root, or `null` when the system has
   * none; asked each time an update is about to be installed, so a pkexec installed or removed meanwhile counts.
   * @param updateInstaller The package's update installer, as {@link DebianHandoff.findUpdateInstaller} finds it, or
   * `null` when it is missing or someone other than root can change it.
   * @param runAsync Runs a program with its arguments and resolves once it exits successfully, or rejects with why it
   * did not, an error whose `code` is the program's exit code.
   * @param verifyAsync Checks the ready update's signature again, as {@link UpdateSignatureCheck.checkReadyAsync} does,
   * and resolves to why it failed, or `null` when it passed.
   * @example
   * ```ts
   * import { execFile } from "node:child_process";
   * import { promisify } from "node:util";
   *
   * import { ProductInfo } from "@noldova/desktop.runtime";
   * import { DebianHandoff, UpdateSignatureCheck } from "@noldova/desktop.electron";
   *
   * const check = new UpdateSignatureCheck(ProductInfo.current.linuxUpdateKeys, process.platform, process.arch, console.log, Date.now);
   * export const handoff: DebianHandoff = new DebianHandoff(() => "/usr/bin/pkexec", DebianHandoff.findUpdateInstaller("/opt/Sample/resources/linux-update-install"),
   *   (program, args) => promisify(execFile)(program, [...args]), t => check.checkReadyAsync(t));
   * ```
   */
  public constructor(findInstaller: () => string | null, updateInstaller: string | null, runAsync: (program: string, programArguments: readonly string[]) => Promise<unknown>,
    verifyAsync: (record: UpdateReadyRecord) => Promise<string | null>);

  /**
   * Gives the package's update installer when it is a regular file owned by root that neither its group nor others can
   * write, so only root can change what pkexec runs.
   *
   * @param file The update installer, `linux-update-install` in the package's `resources` folder.
   * @returns The file, or `null` when it is missing or not only root's to change.
   * @example
   * ```ts
   * import { DebianHandoff } from "@noldova/desktop.electron";
   *
   * export const installer: string | null = DebianHandoff.findUpdateInstaller("/opt/Sample/resources/linux-update-install");
   * ```
   */
  public static findUpdateInstaller(file: string): string | null;

  /**
   * Tells whether a file's status makes it only root's to change: a regular file owned by root that neither its group
   * nor others can write.
   *
   * @param status The file's status, as `fs.statSync` gives it.
   * @returns Whether only root can change the file.
   * @example
   * ```ts
   * import { statSync } from "node:fs";
   *
   * import { DebianHandoff } from "@noldova/desktop.electron";
   *
   * export const isTrusted: boolean = DebianHandoff.isOnlyRootsToChange(statSync("/opt/Sample/resources/linux-update-install"));
   * ```
   */
  public static isOnlyRootsToChange(status: Pick<Stats, "isFile" | "uid" | "mode">): boolean;

  /**
   * Checks the download and its signature, and installs it.
   *
   * @param record The ready update.
   * @returns A promise of `null` once the package is installed.
   * @throws {StaleUpdateException} Rejected when the download's SHA-512 no longer matches the ready record.
   * @throws {UpdateUnsignedAtHandoffException} Rejected when the ready update carries no valid signature by a key the
   * build ships, as when the record was written by something other than this app; pkexec is not started.
   * @throws {UpdateChangedBeforeHandoffException} Rejected when the file can no longer be read, or when the update
   * installer's copy of it is not the checked file: not a regular file, not of the checked size, or of another SHA-512,
   * as when the file was changed, moved or replaced by a link after the check; nothing is installed.
   * @throws {DebianUpdateArgumentsRefusedException} Rejected when the update installer refuses its arguments, the file,
   * the SHA-512 in hexadecimal and the size, which this app never passes malformed.
   * @throws {DebianInstallerMissingException} Rejected when the system has no pkexec.
   * @throws {DebianUpdateInstallerMissingException} Rejected when the update installer is missing or not only root's to
   * change.
   * @throws {DebianPackageNotInstalledException} Rejected when pkexec or dpkg fails, as when the person refuses the
   * permission.
   * @example
   * ```ts
   * import type { DebianHandoff, UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export async function installAsync(handoff: DebianHandoff, record: UpdateReadyRecord): Promise<void> {
   *   await handoff.handOffAsync(record);
   * }
   * ```
   */
  public handOffAsync(record: UpdateReadyRecord): Promise<null>;

  /**
   * Leaves nothing to remove, since dpkg either installs the package or leaves the installed one.
   *
   * @returns A promise that resolves at once; it never rejects.
   * @example
   * ```ts
   * import type { DebianHandoff } from "@noldova/desktop.electron";
   *
   * export function tidyAsync(handoff: DebianHandoff): Promise<void> {
   *   return handoff.clearAsync();
   * }
   * ```
   */
  public clearAsync(): Promise<void>;
}

/**
 * Tells whether this copy was installed from the Debian package, whose install writes `deb` into `resources/package-type`
 * beside the program.
 */
export declare class DebianPackage {
  /**
   * Tells whether a program was installed from the Debian package.
   *
   * @param platform The main process's platform.
   * @param executablePath The main process's program.
   * @returns Whether the platform is Linux and the program's `resources/package-type` holds `deb`; `false` when that file cannot be read.
   * @example
   * ```ts
   * import { DebianPackage } from "@noldova/desktop.electron";
   *
   * export const isDebianPackage: boolean = DebianPackage.isInstalled(process.platform, process.execPath);
   * ```
   */
  public static isInstalled(platform: string, executablePath: string): boolean;
}

/**
 * The local feed that gives Squirrel.Mac a ready update's ZIP: a server on this machine's loopback address that answers
 * only requests with its secret, and is open only while the update is staged.
 */
export declare class SquirrelFeed {
  /**
   * The feed's address.
   */
  public readonly url: string;
  /**
   * The headers each request to the feed must carry.
   */
  public readonly headers: Record<string, string>;

  private constructor();

  /**
   * Opens a feed for a ZIP.
   *
   * @param file The ZIP.
   * @param log Records a ZIP that couldn't be given whole.
   * @returns A promise of the feed; it rejects when the ZIP can't be read or the server can't listen.
   * @example
   * ```ts
   * import { SquirrelFeed } from "@noldova/desktop.electron";
   *
   * export const feed: Promise<SquirrelFeed> = SquirrelFeed.openAsync("/tmp/NoldovaDesktopSample-macos-arm64.zip", console.error);
   * ```
   */
  public static openAsync(file: string, log: (text: string) => void): Promise<SquirrelFeed>;

  /**
   * Gives the address of a feed's server.
   *
   * @param address What the server says it listens on.
   * @returns The address.
   * @throws {UpdateNotStagedException} When the server listens on no port.
   * @example
   * ```ts
   * import { SquirrelFeed } from "@noldova/desktop.electron";
   *
   * export const url: string = SquirrelFeed.formatUrl({ address: "127.0.0.1", family: "IPv4", port: 8080 });
   * ```
   */
  public static formatUrl(address: AddressInfo | string | null): string;

  /**
   * Closes the feed and every connection to it.
   *
   * @example
   * ```ts
   * import type { SquirrelFeed } from "@noldova/desktop.electron";
   *
   * export function close(feed: SquirrelFeed): void {
   *   feed.close();
   * }
   * ```
   */
  public close(): void;
}

/**
 * The macOS handoff of an update through Squirrel.Mac. When electron-updater has not downloaded the update in this
 * process, as after a restart restored it from the ready record, it asks the feed first and refuses a version the feed
 * has withdrawn; a newer one on the feed is no reason to refuse. It hashes the ZIP again, has Squirrel.Mac fetch it
 * from a {@link SquirrelFeed} and stage it, which checks the update's code signature, and gives the ShipIt process that installs it
 * once the main process quits through `autoUpdater.quitAndInstall`. Only the handoff stages: once staged, any quit
 * installs. So a handoff that fails after asking Squirrel.Mac to stage, or finds no ShipIt process after the stage,
 * removes the ShipIt job, and after the 2 minutes it also removes the job of a stage that finishes later, until the
 * next handoff asks Squirrel.Mac to stage.
 */
export declare class SquirrelHandoff implements IUpdateHandoff {
  /**
   * Always `null`: whether macOS can stage the update is known only once Squirrel tries.
   *
   * @example
   * ```ts
   * import type { SquirrelHandoff } from "@noldova/desktop.electron";
   *
   * export function canInstall(handoff: SquirrelHandoff): boolean {
   *   return handoff.refusal === null;
   * }
   * ```
   */
  public readonly refusal: string | null;

  /**
   * Whether this account can't write the app bundle or its folder, so that macOS may ask for an administrator's
   * password to install the update; always `false` without a bundle.
   *
   * @example
   * ```ts
   * import type { SquirrelHandoff } from "@noldova/desktop.electron";
   *
   * export function asksForPassword(handoff: SquirrelHandoff): boolean {
   *   return handoff.needsAdministrator;
   * }
   * ```
   */
  public get needsAdministrator(): boolean;

  /**
   * Creates the handoff.
   *
   * @param updater The installation's updater.
   * @param native Electron's `autoUpdater`.
   * @param shipIt The ShipIt job of the staged update.
   * @param schedule Runs a callback after a delay and gives what cancels it.
   * @param log Records a ShipIt job that cannot be removed, and a copy whose update needs an administrator's password.
   * @param bundle The app bundle the update replaces, or `null` by default. When this account can't write it or its
   * folder, macOS may ask for an administrator's password, so the stage waits for the answer with no time limit.
   * @param website The app's website, which a refused password names as where to get the newest `.pkg`, or `null` by
   * default.
   * @example
   * ```ts
   * import { autoUpdater } from "electron";
   * import { type IShipItProcess, type IUpdater, SquirrelHandoff } from "@noldova/desktop.electron";
   *
   * export function create(updater: IUpdater, shipIt: IShipItProcess): SquirrelHandoff {
   *   return new SquirrelHandoff(updater, autoUpdater, shipIt, (wait, run) => {
   *     const timer = setTimeout(run, wait);
   *     return () => clearTimeout(timer);
   *   }, console.error, "/Applications/Noldova Desktop Sample.app", "https://noldova.example/desktop-sample");
   * }
   * ```
   */
  public constructor(
    updater: IUpdater,
    native: INativeUpdater,
    shipIt: IShipItProcess,
    schedule: (delay: number, run: () => void) => () => void,
    log: (text: string) => void,
    bundle?: string | null,
    website?: string | null);

  /**
   * Stages the update and finds the process that installs it.
   *
   * @param record The ready update.
   * @returns A promise of ShipIt's process id.
   * @throws {UpdateException} Rejected when the check fails.
   * @throws {StaleUpdateException} Rejected when the feed offers neither the version nor a newer one or the ZIP's SHA-512 no longer
   * matches the ready record.
   * @throws {UpdateHandoffException} Rejected when Squirrel.Mac fails to stage it, when macOS's administrator's password
   * prompt is cancelled or denied, when it hasn't staged within 2 minutes and needed no password, or when no ShipIt
   * process waits after the stage or it cannot be looked up.
   * @example
   * ```ts
   * import type { SquirrelHandoff, UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export function stageAsync(handoff: SquirrelHandoff, record: UpdateReadyRecord): Promise<number> {
   *   return handoff.handOffAsync(record);
   * }
   * ```
   */
  public handOffAsync(record: UpdateReadyRecord): Promise<number>;

  /**
   * Removes the ShipIt job a finished install left without a process, logging a job it cannot remove; a running ShipIt is left alone.
   *
   * @returns A promise that resolves once that is done or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { SquirrelHandoff } from "@noldova/desktop.electron";
   *
   * export function tidyAsync(handoff: SquirrelHandoff): Promise<void> {
   *   return handoff.clearAsync();
   * }
   * ```
   */
  public clearAsync(): Promise<void>;
}

/**
 * Starts the replaced AppImage, or the program a Debian package installed, after an update, once this main process has exited. A process that still holds the old
 * version's files keeps the replaced AppImage mounted, so the new version starts from `/bin/bash`, through the runtime
 * launch's `ProcessLaunchCommand`, which closes the descriptors it inherited above standard error, with its startup
 * files and inherited shell options disabled. Bash waits until the main process that started it has ended: its
 * `/proc/<id>/stat` is gone or shows a zombie or another start time than the main process had, so a reused process id
 * cannot delay it. Bash's parent is not the main process, since the detached start forks twice. Once the wait
 * limit has passed, timed in whole seconds from Bash's start, Bash writes to the error file that the main process had
 * not ended and starts the AppImage anyway, from the root folder. Only Linux runs it, since
 * {@link AppImageRestart.find} finds no restart on Windows and macOS, which have no `/proc`. The environment it starts
 * with leaves out the old mount's `APPIMAGE`, `APPDIR`, `ARGV0` and `OWD`, and removes from `PATH`, `XDG_DATA_DIRS`,
 * `LD_LIBRARY_PATH` and `GSETTINGS_SCHEMA_DIR` the entries the AppImage's `AppRun` added around them, leaving out a
 * variable that held nothing else.
 */
export declare class AppImageRestart {
  private constructor();

  /**
   * Finds the restart of a main process that runs from an AppImage or from a Debian package's install, which
   * {@link DebianPackage.isInstalled} tells; the restart of a Debian install starts its program again.
   *
   * @param platform The main process's platform.
   * @param environment The main process's environment, whose `APPIMAGE` names the AppImage file and whose `APPDIR` its mount.
   * @param executablePath The main process's program, which runs from inside the mount.
   * @param launchArguments The arguments the new version starts with.
   * @param starter Starts Bash detached.
   * @param processId The main process's process id; Bash waits until that process has ended.
   * @param errorFile The file Bash's standard error is appended to; the new version's output is discarded.
   * @param waitLimit How long Bash waits for the main process, in milliseconds, a minute by default; Bash counts it in
   * whole wall-clock seconds from its start, so a clock step or a resume from suspend can end the wait sooner.
   * @param processFolder The folder whose `<id>/stat` gives the main process's start time; `/proc` by default.
   * @returns The restart, or `null` on Windows and macOS and when the main process runs neither from an AppImage nor from a Debian package's install.
   * @example
   * ```ts
   * import { AppImageRestart } from "@noldova/desktop.electron";
   * import { ChildProcessStarter } from "@noldova/desktop.runtime";
   *
   * export function find(errorFile: string): AppImageRestart | null {
   *   return AppImageRestart.find(process.platform, process.env, process.execPath, process.argv.slice(1), new ChildProcessStarter(), process.pid, errorFile);
   * }
   * ```
   */
  public static find(platform: string, environment: NodeJS.ProcessEnv, executablePath: string, launchArguments: readonly string[], starter: IProcessStarter, processId: number,
    errorFile: string, waitLimit?: number, processFolder?: string): AppImageRestart | null;

  /**
   * Reads the main process's start time from `<id>/stat` in the process folder and starts Bash, which waits for the main process to exit
   * and then starts the AppImage. When the start time cannot be read, Bash waits only while the process id is in use.
   *
   * @returns A promise that resolves once Bash has started.
   * @throws LaunchException as a rejection when `/bin/bash` is not executable, `/proc/self/fd` cannot be read or Bash cannot be started.
   * @example
   * ```ts
   * import type { AppImageRestart } from "@noldova/desktop.electron";
   *
   * export function startAsync(restart: AppImageRestart): Promise<void> {
   *   return restart.startAsync();
   * }
   * ```
   */
  public startAsync(): Promise<void>;

  /**
   * Ends the Bash that {@link AppImageRestart.startAsync} started, so the AppImage does not start when the main process
   * later exits. It does nothing before a start, after a cancel, or when Bash has already ended.
   *
   * @example
   * ```ts
   * import type { AppImageRestart } from "@noldova/desktop.electron";
   *
   * export function cancel(restart: AppImageRestart): void {
   *   restart.cancel();
   * }
   * ```
   */
  public cancel(): void;
}

/**
 * The Windows handoff of an update: checks the downloaded installer's signature by the publisher again, right before
 * starting it, so a file changed after its download is never run, then starts it quietly with the arguments of an
 * update, `--updated /S --force-run`, so it keeps the existing installation's folder and scope and starts the new
 * version once it has installed it. The installer starts detached, through a starter that gives it none of the
 * main process's inherited handles, and its process is the one that takes the handoff.
 */
export declare class InstallerStart {
  /**
   * Creates the installer's start.
   *
   * @param starter Starts the installer detached; the main process's `UtilityProcessStarter`.
   * @param verifyAsync Checks the installer's signature by the publisher, resolving `null` when it is valid and
   * otherwise the reason it is not.
   * @param environment The environment the installer starts with.
   * @param errorFile The file the installer's standard error is appended to.
   * @example
   * ```ts
   * import { InstallerStart } from "@noldova/desktop.electron";
   * import { ChildProcessStarter } from "@noldova/desktop.runtime";
   *
   * export function create(verifyAsync: (installer: string) => Promise<string | null>, errorFile: string): InstallerStart {
   *   return new InstallerStart(new ChildProcessStarter(), verifyAsync, process.env, errorFile);
   * }
   * ```
   */
  public constructor(starter: IProcessStarter, verifyAsync: (installer: string) => Promise<string | null>, environment: NodeJS.ProcessEnv, errorFile: string);

  /**
   * Checks the installer's signature and starts it.
   *
   * @param installer The downloaded installer of the new version.
   * @returns The installer's process id.
   * @throws {UpdateHandoffException} Rejected with the reason when the installer is not signed by the publisher, in
   * which case it is not started, or when it cannot be started.
   * @example
   * ```ts
   * import type { InstallerStart } from "@noldova/desktop.electron";
   *
   * export function handOffAsync(start: InstallerStart, installer: string): Promise<number> {
   *   return start.startAsync(installer);
   * }
   * ```
   */
  public startAsync(installer: string): Promise<number>;
}

/**
 * The process that installs a macOS update: Squirrel.Mac's ShipIt, which runs as the launchd job
 * `<bundle identifier>.ShipIt` from the moment Squirrel has staged the update, keeps its process id until it has
 * installed it, and installs it once the main process has quit. It runs in the person's launchd domain, read from
 * `launchctl list`, or, for a copy the person cannot write, such as one a `.pkg` installed, as root in the system
 * domain, read from `launchctl print system/<bundle identifier>.ShipIt`. A staged update installs at any quit, so a
 * handoff that fails after staging removes the person's job; a system-domain job stays and installs at the next quit.
 */
export declare class ShipItProcess implements IShipItProcess {
  /**
   * Creates the lookup of the ShipIt job of an application.
   *
   * @param bundleIdentifier The application's bundle identifier, which names the job.
   * @param command Runs `/bin/launchctl`.
   * @example
   * ```ts
   * import { ShipItProcess } from "@noldova/desktop.electron";
   * import { SystemCommand } from "@noldova/desktop.runtime";
   *
   * export const shipIt: ShipItProcess = new ShipItProcess("com.noldova.desktop", new SystemCommand());
   * ```
   */
  public constructor(bundleIdentifier: string, command: Pick<SystemCommand, "runAsync">);

  /**
   * Finds the ShipIt process, once Squirrel has staged the update.
   *
   * @returns The process id of the running ShipIt job, from the person's launchd domain or else the system domain, or
   * `null` when neither domain runs it.
   * @throws {UpdateHandoffException} Rejected with the reason when the person's jobs cannot be listed or the system
   * domain's job cannot be read for any reason but its absence.
   * @example
   * ```ts
   * import type { ShipItProcess } from "@noldova/desktop.electron";
   *
   * export function findAsync(shipIt: ShipItProcess): Promise<number | null> {
   *   return shipIt.findAsync();
   * }
   * ```
   */
  public findAsync(): Promise<number | null>;

  /**
   * Removes the ShipIt job from the person's launchd domain, which ends a ShipIt that is still waiting there, so the
   * staged update does not install when the main process quits. It does nothing when the job is not listed, and a
   * job in the system domain stays and still installs the update at the next quit.
   *
   * @returns A promise that resolves once the job is removed.
   * @throws {UpdateHandoffException} Rejected with the reason when the jobs cannot be listed or the job cannot be
   * removed.
   * @example
   * ```ts
   * import type { ShipItProcess } from "@noldova/desktop.electron";
   *
   * export function withdrawAsync(shipIt: ShipItProcess): Promise<void> {
   *   return shipIt.removeAsync();
   * }
   * ```
   */
  public removeAsync(): Promise<void>;

  /**
   * Removes the ShipIt job only when it is listed without a process: the job a finished install leaves behind. A
   * main process calls it at start, before its updater, and a running ShipIt is left alone.
   *
   * @returns A promise that resolves once a stopped job is removed, or at once when there is none.
   * @throws {UpdateHandoffException} Rejected with the reason when the jobs cannot be listed or the job cannot be
   * removed.
   * @example
   * ```ts
   * import type { ShipItProcess } from "@noldova/desktop.electron";
   *
   * export function tidyAsync(shipIt: ShipItProcess): Promise<void> {
   *   return shipIt.removeStoppedAsync();
   * }
   * ```
   */
  public removeStoppedAsync(): Promise<void>;
}

/**
 * Asks the person, while Noldova Desktop Sample quits and the runtime has work in progress, whether to wait for the work or stop it,
 * and decides from the answer and the runtime's reports of its work. Reading the work is bounded once; when it fails or
 * times out, quitting goes ahead as it would without work. Reports carry a sequence, so a report heard before an older
 * answer is handled still wins.
 */
export declare class QuitCoordinator {
  /**
   * Creates the coordinator.
   *
   * @param readWorkAsync Reads the runtime's work within its time limit, or `null` when it cannot.
   * @example
   * ```ts
   * import { WorkReport } from "@noldova/desktop.protocol";
   * import { QuitCoordinator } from "@noldova/desktop.electron";
   *
   * export const coordinator: QuitCoordinator = new QuitCoordinator(async () => new WorkReport([], 0));
   * ```
   */
  public constructor(readWorkAsync: () => Promise<WorkReport | null>);

  /**
   * Asks in a window when the runtime has work in progress. While the question is open, the window shows the newest
   * work; quitting goes ahead once no work is left, the window can no longer show the question, or the runtime is gone.
   * A second request while one is open stays.
   *
   * @param prompt The window that asks.
   * @param canAskAsync Whether it may still ask, awaited just before the question opens; `false` stays without asking. It may always ask by default.
   * @returns A promise of the outcome.
   * @example
   * ```ts
   * import type { IQuitPrompt, QuitCoordinator, QuitOutcome } from "@noldova/desktop.electron";
   *
   * export function askAsync(coordinator: QuitCoordinator, prompt: IQuitPrompt): Promise<QuitOutcome> {
   *   return coordinator.askAsync(prompt);
   * }
   * ```
   */
  public askAsync(prompt: IQuitPrompt, canAskAsync?: () => Promise<boolean>): Promise<QuitOutcome>;

  /**
   * Takes a `desktop.work` event into account while a question is being prepared or is open.
   *
   * @param report The runtime's report.
   * @example
   * ```ts
   * import { WorkReport } from "@noldova/desktop.protocol";
   * import type { QuitCoordinator } from "@noldova/desktop.electron";
   *
   * export function heard(coordinator: QuitCoordinator): void {
   *   coordinator.receive(new WorkReport([], 4));
   * }
   * ```
   */
  public receive(report: WorkReport): void;

  /**
   * Takes the person's answer from the window that shows the question.
   *
   * @param prompt The window that answered.
   * @param choice The answer, one of {@link QuitChoice}.
   * @returns Whether the answer was taken: false for another window, no open question or an unknown answer.
   * @example
   * ```ts
   * import { type IQuitPrompt, QuitChoice, type QuitCoordinator } from "@noldova/desktop.electron";
   *
   * export function wait(coordinator: QuitCoordinator, prompt: IQuitPrompt): boolean {
   *   return coordinator.answer(prompt, QuitChoice.Wait);
   * }
   * ```
   */
  public answer(prompt: IQuitPrompt, choice: unknown): boolean;

  /**
   * Takes the question away and stays, because the person closed the window that shows it; another window is ignored.
   *
   * @param prompt The window that is closing.
   * @returns Whether that window showed the question, so its close cancelled the quit.
   * @example
   * ```ts
   * import type { IQuitPrompt, QuitCoordinator } from "@noldova/desktop.electron";
   *
   * export function closing(coordinator: QuitCoordinator, prompt: IQuitPrompt): boolean {
   *   return coordinator.dismiss(prompt);
   * }
   * ```
   */
  public dismiss(prompt: IQuitPrompt): boolean;

  /**
   * Lets an open question close and quitting go ahead, because the runtime is gone.
   *
   * @example
   * ```ts
   * import type { QuitCoordinator } from "@noldova/desktop.electron";
   *
   * export function disconnected(coordinator: QuitCoordinator): void {
   *   coordinator.release();
   * }
   * ```
   */
  public release(): void;
}

/**
 * Follows one quit, or one window's close, and tells the person why it isn't done yet once it takes longer than a limit, or when
 * something couldn't be saved. The person ends it now or cancels it; it tells them in an open window, or in a message box when none can.
 */
export declare class QuitWatch {
  /**
   * Creates the watch, which tells nothing before {@link QuitWatch.start}.
   *
   * @param host The main process's windows and words.
   * @param limit How long the quit or the close may take before the person is told, in milliseconds.
   * @example
   * ```ts
   * import { type IQuitWatchHost, QuitWatch } from "@noldova/desktop.electron";
   *
   * export function create(host: IQuitWatchHost): QuitWatch {
   *   return new QuitWatch(host, 2_000);
   * }
   * ```
   */
  public constructor(host: IQuitWatchHost, limit: number);

  /**
   * Whether the person ended the wait, by quitting now or by cancelling.
   */
  public get isChosen(): boolean;

  /**
   * Whether the person chose to go on although something couldn't be saved, so nothing is saved again and a further wait ends by itself.
   */
  public get isForced(): boolean;

  /**
   * Whether a shown notice says that waiting on may lose text, so the quit or the close waits for the person's answer.
   */
  public get losesText(): boolean;

  /**
   * Whether everything that would be lost now was named by the question the person last answered with `QuitNow`.
   */
  public get losesOnlyWhatWasAgreed(): boolean;

  /**
   * Aborts once the person ended the wait.
   */
  public get signal(): AbortSignal;

  /**
   * Starts the limit, or starts it again.
   *
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function begin(watch: QuitWatch): void {
   *   watch.start();
   * }
   * ```
   */
  public start(): void;

  /**
   * Doesn't wait for the person any more, because the system shuts down: a notice that says the wait loses nothing chooses `QuitNow` by itself after
   * 5 seconds. One that says something is lost still waits for the person.
   *
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function hurry(watch: QuitWatch): void {
   *   watch.hurry();
   * }
   * ```
   */
  public hurry(): void;

  /**
   * Shows the notice again when what it says is no longer true, such as once a window saved its text or it is kept on the device; without a shown notice it does nothing.
   *
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function reported(watch: QuitWatch): void {
   *   watch.refresh();
   * }
   * ```
   */
  public refresh(): void;

  /**
   * Waits while a shown notice says that text would be lost.
   *
   * @returns A promise that settles at once without such a notice, and otherwise once nothing would be lost any more or the notice is gone.
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function mayGoOnAsync(watch: QuitWatch): Promise<void> {
   *   return watch.whenNothingIsLostAsync();
   * }
   * ```
   */
  public whenNothingIsLostAsync(): Promise<void>;

  /**
   * Tells the watch that the runtime is asked to stop, and starts the limit unless it runs already or a notice is shown; a shown notice stays.
   *
   * @returns The signal that takes the request back: it aborts once a shown notice says that waiting on may lose text, or the person ended the wait.
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function begin(watch: QuitWatch): AbortSignal {
   *   return watch.send();
   * }
   * ```
   */
  public send(): AbortSignal;

  /**
   * Shows the notice at once instead of after the limit, or brings a shown one up to date; once the person ended the wait it does nothing.
   *
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function askNow(watch: QuitWatch): Promise<void> {
   *   watch.tellNow();
   *   return watch.whenNothingIsLostAsync();
   * }
   * ```
   */
  public tellNow(): void;

  /**
   * Stops the limit and takes a shown notice away, while the person is asked something else.
   *
   * @returns Whether it did; `false` once the person ended the wait.
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function mayAsk(watch: QuitWatch): boolean {
   *   return watch.hold();
   * }
   * ```
   */
  public hold(): boolean;

  /**
   * Ends the watch and takes a shown notice away, because the quit or the close is done.
   *
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function done(watch: QuitWatch): void {
   *   watch.end();
   * }
   * ```
   */
  public end(): void;

  /**
   * Waits for the person to end the wait.
   *
   * @returns A promise of `QuitNow` or `Cancel`; it never settles when the person ends nothing.
   * @example
   * ```ts
   * import type { QuitChoice, QuitWatch } from "@noldova/desktop.electron";
   *
   * export function chosenAsync(watch: QuitWatch): Promise<QuitChoice> {
   *   return watch.whenChosenAsync();
   * }
   * ```
   */
  public whenChosenAsync(): Promise<QuitChoice>;

  /**
   * Tells the person what couldn't be saved and asks whether to go on.
   *
   * @param failures What couldn't be saved.
   * @returns A promise of `QuitNow` to go on without it, or of `Cancel`.
   * @example
   * ```ts
   * import { type QuitChoice, type QuitWatch, SaveFailure } from "@noldova/desktop.electron";
   *
   * export function askAsync(watch: QuitWatch): Promise<QuitChoice> {
   *   return watch.askAsync([new SaveFailure("Notes couldn't save", "The disk is full.")]);
   * }
   * ```
   */
  public askAsync(failures: readonly SaveFailure[]): Promise<QuitChoice>;

  /**
   * Takes the person's answer from the window that shows the notice.
   *
   * @param prompt The window that answered.
   * @param choice The answer.
   * @param number The number of the question the person answered; left out, it is the shown one.
   * @returns Whether it was taken: `false` for another window, no shown notice, an answer other than `QuitNow` and `Cancel`, or
   * a `QuitNow` to an earlier question while something would be lost.
   * @example
   * ```ts
   * import { type IQuitPrompt, QuitChoice, type QuitWatch } from "@noldova/desktop.electron";
   *
   * export function quitNow(watch: QuitWatch, prompt: IQuitPrompt): boolean {
   *   return watch.answer(prompt, QuitChoice.QuitNow);
   * }
   * ```
   */
  public answer(prompt: IQuitPrompt, choice: unknown, number?: unknown): boolean;

  /**
   * Counts the close of the window that shows the notice as Cancel; another window is ignored.
   *
   * @param prompt The window that closes.
   * @returns Whether that window showed the notice, so its close cancelled the wait.
   * @example
   * ```ts
   * import type { IQuitPrompt, QuitWatch } from "@noldova/desktop.electron";
   *
   * export function closing(watch: QuitWatch, prompt: IQuitPrompt): boolean {
   *   return watch.dismiss(prompt);
   * }
   * ```
   */
  public dismiss(prompt: IQuitPrompt): boolean;

  /**
   * Cancels the wait, whether or not the person was told, because a quit takes over a window's close.
   *
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function leave(watch: QuitWatch): void {
   *   watch.leave();
   * }
   * ```
   */
  public leave(): void;

  /**
   * Holds back another question about the same wait while the notice is shown.
   *
   * @param signal Ends the wait when that question is no longer needed.
   * @returns A promise of `false` at once when no notice is shown, or of `true` once the watch ended or the signal aborted.
   * @example
   * ```ts
   * import type { QuitWatch } from "@noldova/desktop.electron";
   *
   * export function coverAsync(watch: QuitWatch): Promise<boolean> {
   *   return watch.coverAsync(new AbortController().signal);
   * }
   * ```
   */
  public coverAsync(signal: AbortSignal): Promise<boolean>;
}

/**
 * Closes windows and quits Noldova Desktop Sample. Closing the last window quits only when Noldova Desktop Sample cannot keep running without
 * windows. Quitting asks the windows' documents first, one window at a time, then saves every window, then asks the runtime to stop if it is idle unless another client uses
 * it; while work is in progress it asks the person, saves again after the answer without asking the documents again, and then stops the work or asks the
 * runtime again to stop if it is idle. Once the documents allowed it, a quit that takes longer than two seconds, or that can't save something,
 * tells the person why, who then quits now, which ends the runtime without waiting for its work, or cancels. One quit runs at a time.
 */
export declare class QuitFlow implements ICloseGuard {
  /**
   * Creates the flow.
   *
   * @param host The main process's windows, runtime and application.
   * @param asker Asks the question about work in progress.
   * @example
   * ```ts
   * import { type IQuitHost, QuitCoordinator, QuitFlow } from "@noldova/desktop.electron";
   *
   * export function create(host: IQuitHost): QuitFlow {
   *   return new QuitFlow(host, new QuitCoordinator(async () => null));
   * }
   * ```
   */
  public constructor(host: IQuitHost, asker: QuitCoordinator);

  /**
   * Whether a quit is running: from {@link QuitFlow.quitAsync} until Noldova Desktop Sample exits or stays open.
   */
  public get isQuitting(): boolean;

  /**
   * See {@link ICloseGuard.canCloseAsync}. Closing the window that asks about running work cancels that
   * question before the close proceeds. Closing the last window while it tells why the quit isn't done only cancels the quit, and the window stays open. A window that refuses
   * or fails to save during Quit also stays open when it was closed meanwhile; another window's close proceeds.
   *
   * @param prompt The closing window.
   * @returns A promise of whether the window may close.
   * @example
   * ```ts
   * import type { IQuitPrompt, QuitFlow } from "@noldova/desktop.electron";
   *
   * export function mayCloseAsync(flow: QuitFlow, prompt: IQuitPrompt): Promise<boolean> {
   *   return flow.canCloseAsync(prompt);
   * }
   * ```
   */
  public canCloseAsync(prompt: IQuitPrompt): Promise<boolean>;

  /**
   * Quits Noldova Desktop Sample, or joins the quit already running.
   *
   * @returns A promise of `null` once Noldova Desktop Sample exits, or of why it stayed open: `Stayed` when the person kept it open,
   * `KeptOpen` when the person kept open a document that asked whether it may close, `KeptUnsavedText` when a window with unsaved text
   * didn't answer in time and the person kept it open, `SaveFailed` when a window could not save.
   * @example
   * ```ts
   * import type { QuitAnswer } from "@noldova/desktop.protocol";
   * import type { QuitFlow } from "@noldova/desktop.electron";
   *
   * export function quitAsync(flow: QuitFlow): Promise<QuitAnswer | null> {
   *   return flow.quitAsync();
   * }
   * ```
   */
  public quitAsync(): Promise<QuitAnswer | null>;

  /**
   * Makes the quit that is running, or one that starts within a minute, the system's own shutdown: its {@link QuitWatch} no longer waits for the
   * person where nothing is lost. A quit that ends without exiting, such as when the person cancels it, ends this too.
   *
   * @example
   * ```ts
   * import type { QuitFlow } from "@noldova/desktop.electron";
   *
   * export function onShutdown(flow: QuitFlow): void {
   *   flow.hurry();
   * }
   * ```
   */
  public hurry(): void;

  /**
   * See {@link ICloseGuard.saveToCloseAsync}. A quit that starts meanwhile cancels the close, since it closes the window itself, and a close that comes to
   * its save during a quit waits for it: the window then closes only when another window kept the quit from going on.
   *
   * @param prompt The closing window.
   * @param saveAsync Asks the window's page to save and resolves whether it did.
   * @param listFailures Lists what the page couldn't save.
   * @returns A promise of whether the window closes.
   * @example
   * ```ts
   * import type { OpenWindow, QuitFlow } from "@noldova/desktop.electron";
   *
   * export function saveToCloseAsync(flow: QuitFlow, open: OpenWindow): Promise<boolean> {
   *   return flow.saveToCloseAsync(open, () => open.saveAsync(), () => open.coordinator.failures);
   * }
   * ```
   */
  public saveToCloseAsync(prompt: IQuitPrompt, saveAsync: () => Promise<boolean>, listFailures: () => readonly SaveFailure[]): Promise<boolean>;

  /**
   * See {@link ICloseGuard.refresh}.
   *
   * @param prompt The window whose page reported whether it has unsaved text.
   * @example
   * ```ts
   * import type { IQuitPrompt, QuitFlow } from "@noldova/desktop.electron";
   *
   * export function reported(flow: QuitFlow, prompt: IQuitPrompt): void {
   *   flow.refresh(prompt);
   * }
   * ```
   */
  public refresh(prompt: IQuitPrompt): void;

  /**
   * See {@link ICloseGuard.coverAsync}.
   *
   * @param prompt The closing window.
   * @param signal Ends the wait when the second question is no longer needed.
   * @returns A promise of whether the person was told already.
   * @example
   * ```ts
   * import type { IQuitPrompt, QuitFlow } from "@noldova/desktop.electron";
   *
   * export function isCoveredAsync(flow: QuitFlow, prompt: IQuitPrompt): Promise<boolean> {
   *   return flow.coverAsync(prompt, new AbortController().signal);
   * }
   * ```
   */
  public coverAsync(prompt: IQuitPrompt, signal: AbortSignal): Promise<boolean>;

  /**
   * Takes the person's answer from the window that shows why the quit, or its own close, isn't done yet.
   *
   * @param prompt The window that answered.
   * @param choice The answer.
   * @param number The number of the question the person answered; left out, it is the shown one.
   * @returns Whether it was taken.
   * @example
   * ```ts
   * import { type IQuitPrompt, QuitChoice, type QuitFlow } from "@noldova/desktop.electron";
   *
   * export function cancel(flow: QuitFlow, prompt: IQuitPrompt): boolean {
   *   return flow.answer(prompt, QuitChoice.Cancel);
   * }
   * ```
   */
  public answer(prompt: IQuitPrompt, choice: unknown, number?: unknown): boolean;
}

/**
 * The process the main process runs in: its arguments, environment and platform, and how it starts another program.
 */
export interface IMainProcessEnvironment {
  /**
   * The command-line arguments, including `--data-dir=` and `--user-data-dir=`.
   */
  readonly argv: readonly string[];

  /**
   * The environment, which a started runtime inherits.
   */
  readonly env: NodeJS.ProcessEnv;

  /**
   * The operating system, as Node.js names it.
   */
  readonly platform: string;

  /**
   * The operating system's version, as `os.release()` gives it, such as `10.0.26100` on Windows 11.
   */
  readonly systemVersion: string;

  /**
   * The program the main process runs from, which also runs the runtime in Node mode.
   */
  readonly execPath: string;

  /**
   * The person's home folder.
   */
  readonly homeFolder: string;

  /**
   * The person's temporary folder. A development build's update restart on Windows or macOS keeps its folders there,
   * since it never takes them back.
   */
  readonly temporaryFolder: string;

  /**
   * The program's resources folder, which a packaged app's bundled licences are in.
   */
  readonly resourcesFolder: string;

  /**
   * The working directory the main process started in, against which relative path arguments resolve.
   */
  readonly workingDirectory: string;

  /**
   * Whether Electron's default app runs the main process's main script, as in every development start. A packaged build never
   * does, so this, not the program's name, tells a development start from a packaged build.
   */
  readonly isDefaultApp: boolean;

  /**
   * Standard error, which mirrors the main process's log.
   */
  readonly errorOutput: Writable;

  /**
   * The main process's own process id, which it never ends.
   */
  readonly processId: number;

  /**
   * Runs other programs for the main process, such as `gdbus` to find a Linux tray.
   */
  readonly programs: IProgramHost;

  /**
   * Reads the files a path passes through, without following a link, when a window part shows a file in its folder or
   * opens one, and lists a macOS app's install folder and renames its copy into it: Node.js's `lstat`, `readlink`,
   * `realpath`, `rename` and `readdir` from `fs/promises`.
   */
  readonly files: IMainProcessFiles;

  /**
   * Reads an item before it goes to the system's trash: `lstat`, `realpath` and `statfs` from `fs/promises` of
   * Electron's `node:original-fs`, which reads an `.asar` archive as the file it is.
   */
  readonly diskFiles: IDiskFiles;

  /**
   * Tells why Electron refused the single-instance lock: whether another instance answers on it, and whether the
   * profile takes a write.
   */
  readonly profiles: IProfileFolderHost;

  /**
   * Identifies processes by process id and start time, for the launch barrier and the update stop.
   */
  readonly presence: Pick<ProcessPresence, "stampAsync" | "isRunningAsync">;

  /**
   * Whether standard input, output or error is a terminal, as when a person starts the main process at a shell's prompt.
   */
  readonly isTerminal: boolean;

  /**
   * Starts another program, detached, for the hand-over to a newer build.
   *
   * @param executablePath The program.
   * @param args Its arguments: the start's data directory, user data and
   * device directory arguments, so the newer build opens the same data.
   * @param onFailure Called with the reason when the program cannot be started.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function handOver(process: IMainProcessEnvironment, log: (text: string) => void): void {
   *   process.startDetached("/opt/noldova-desktop/noldova-desktop", ["--data-dir=/home/person/work-data"], t => log(String(t)));
   * }
   * ```
   */
  startDetached(executablePath: string, args: readonly string[], onFailure: (error: Error) => void): void;

  /**
   * Starts another program in its own session, detached, with its standard streams ignored: the copy of itself a
   * main process started from a terminal starts so that closing the terminal does not end it.
   *
   * @param executablePath The program.
   * @param args Its arguments.
   * @param environment Its environment.
   * @param workingDirectory The folder it starts in.
   * @returns A promise that settles once the program has started.
   * @throws LaunchException asynchronously when the program cannot be started, with the reason the system gives as
   * its cause.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function relaunchAsync(process: IMainProcessEnvironment): Promise<void> {
   *   return process.startDetachedAsync(process.execPath, process.argv.slice(1), process.env, process.workingDirectory);
   * }
   * ```
   */
  startDetachedAsync(executablePath: string, args: readonly string[], environment: NodeJS.ProcessEnv, workingDirectory: string): Promise<void>;

  /**
   * Starts another program detached through the main process's process starter, which on Windows is a utility process that
   * gives it none of the main process's handles, with its standard streams ignored: the copy of itself a main process started
   * from a console on Windows starts so that closing the console does not end it. The program starts in the main process's
   * working folder. Only after Electron is ready.
   *
   * @param executablePath The program.
   * @param args Its arguments.
   * @param environment Its environment.
   * @returns A promise that settles once the program has started.
   * @throws LaunchException asynchronously when the starter cannot start the program or ends without answering.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function relaunchAsync(process: IMainProcessEnvironment): Promise<void> {
   *   return process.startApartAsync(process.execPath, process.argv.slice(1), { ...process.env, ELECTRON_NO_ATTACH_CONSOLE: "1" });
   * }
   * ```
   */
  startApartAsync(executablePath: string, args: readonly string[], environment: NodeJS.ProcessEnv): Promise<void>;

  /**
   * Ends another process at once, for a window's page that did not stop when asked.
   *
   * @param processId The process.
   * @throws Error synchronously when the process cannot be ended, for example because it is gone.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function end(process: IMainProcessEnvironment, processId: number): void {
   *   process.endProcess(processId);
   * }
   * ```
   */
  endProcess(processId: number): void;

  /**
   * Checks that another process still runs, by sending it no signal, as Node.js's `process.kill` with signal `0` does.
   *
   * @param processId The process.
   * @throws Error synchronously with code `ESRCH` when the process is gone, or `EPERM` when it runs as another user.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function probe(process: IMainProcessEnvironment, processId: number): void {
   *   process.probeProcess(processId);
   * }
   * ```
   */
  probeProcess(processId: number): void;

  /**
   * Hears every exception the main process does not catch. A listener keeps Electron from showing its own error box,
   * which would block the main process.
   *
   * @param listener Receives the error.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function listen(process: IMainProcessEnvironment, failures: unknown[]): void {
   *   process.onUncaughtException(error => failures.push(error));
   * }
   * ```
   */
  onUncaughtException(listener: (error: unknown) => void): void;

  /**
   * Hears every rejection the main process does not handle. Electron only warns about one, so it never becomes an
   * uncaught exception.
   *
   * @param listener Receives the rejection's reason.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function listen(process: IMainProcessEnvironment, failures: unknown[]): void {
   *   process.onUnhandledRejection(reason => failures.push(reason));
   * }
   * ```
   */
  onUnhandledRejection(listener: (reason: unknown) => void): void;

  /**
   * Reads the account's home folder as the operating system records it, ignoring the environment. An update restart
   * of a packaged build on Windows or macOS leaves the stopping main process's `--data-dir=`, `--user-data-dir=` and
   * `--device-dir=` in the default device folder under it, for the new version, which starts without arguments and
   * with the account's own environment rather than the stopping main process's; a packaged main process takes them back at
   * start when they are for its version, at most 10 minutes old, and it was given none of its own.
   *
   * @returns The home folder.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function home(process: IMainProcessEnvironment): string {
   *   return process.readAccountHomeFolder();
   * }
   * ```
   */
  readAccountHomeFolder(): string;

  /**
   * Reads whether this process runs elevated, as administrator, on Windows; the main process asks only there, before it
   * takes its single-instance lock. An elevated instance keeps its own data directory and profile, `<data dir>-elevated`, so
   * it takes its own lock and opens its own window beside the person's instance instead of handing its launch over to it.
   *
   * @returns Whether the process's token is elevated; it throws when the token can't be read, which the main process logs
   * and starts as not elevated.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function isAdministrator(process: IMainProcessEnvironment): boolean {
   *   return process.platform === "win32" && process.isElevated();
   * }
   * ```
   */
  isElevated(): boolean;

  /**
   * Reads whether a module's `webViews.json` asks for partitioned connections, before the engine starts, since the engine takes it
   * only then.
   *
   * @returns Whether one does; it throws when the declarations can't be read, which the main process logs and starts without it.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function describeConnections(process: IMainProcessEnvironment): string {
   *   return process.areWebConnectionsPartitioned() ? "partitioned" : "shared";
   * }
   * ```
   */
  areWebConnectionsPartitioned(): boolean;

  /**
   * Tells whether agents can act in the app, as `ProductInfo.permissionsModule` says. In an app without agents, web views open every address
   * but the app's own endpoints. An app whose environment has no such method keeps the rules of an app with agents.
   *
   * @returns `true` when the app names a module that answers permission requests.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function limitsAddresses(process: IMainProcessEnvironment): boolean {
   *   return process.hasAgents?.() !== false;
   * }
   * ```
   */
  hasAgents?(): boolean;

  /**
   * Reads which module may open addresses on this computer or its network for the person, as `ProductInfo.localAddressModule` says.
   *
   * @returns The module's id, or `null` when none may.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export function opensLocalAddresses(process: IMainProcessEnvironment, module: string): boolean {
   *   return process.readLocalAddressModule() === module;
   * }
   * ```
   */
  readLocalAddressModule(): string | null;

  /**
   * Reads the `webViews.json` declarations of the app's modules from the runtime's build, so the main process opens web views only for a
   * module that declares the file and relays only what it declares.
   *
   * @returns Each declaring module's declaration, by the module's id; it rejects when the declarations can't be read.
   * @example
   * ```ts
   * import type { IMainProcessEnvironment } from "@noldova/desktop.electron";
   *
   * export async function declaresWebViewsAsync(process: IMainProcessEnvironment, module: string): Promise<boolean> {
   *   return (await process.readWebViewsAsync()).has(module);
   * }
   * ```
   */
  readWebViewsAsync(): Promise<ReadonlyMap<string, WebViewDeclaration>>;
}

/**
 * What the main process's runtime startup needs to follow an update that another
 * main process, or this one, coordinates.
 */
export interface IUpdateHost {
  /**
   * The main process's process id, which it reports once its windows have saved.
   */
  readonly processId: number;

  /**
   * Reads the installation's launch barrier.
   *
   * @returns A promise of the barrier, or `null` when there is none.
   * @throws Error Rejected when the barrier cannot be read.
   * @example
   * ```ts
   * import type { IUpdateHost } from "@noldova/desktop.electron";
   *
   * export async function readVersionAsync(host: IUpdateHost): Promise<string | undefined> {
   *   return (await host.readBarrierAsync())?.version;
   * }
   * ```
   */
  readBarrierAsync(): Promise<UpdateBarrier | null>;

  /**
   * Tells whether the update has ended, as {@link Installation.hasEndedAsync} does: the barrier is gone, or its holder
   * exited before the handoff.
   *
   * @returns A promise of whether the update has ended.
   * @throws Error Rejected when the barrier cannot be read or its holder cannot be looked up.
   * @example
   * ```ts
   * import type { IUpdateHost } from "@noldova/desktop.electron";
   *
   * export function isOverAsync(host: IUpdateHost): Promise<boolean> {
   *   return host.hasUpdateEndedAsync();
   * }
   * ```
   */
  hasUpdateEndedAsync(): Promise<boolean>;

  /**
   * Asks every window to save for the update.
   *
   * @returns A promise of what did not save, empty when everything saved.
   * @example
   * ```ts
   * import type { IUpdateHost } from "@noldova/desktop.electron";
   *
   * export async function isSavedAsync(host: IUpdateHost): Promise<boolean> {
   *   return (await host.saveAsync()).length === 0;
   * }
   * ```
   */
  saveAsync(): Promise<readonly string[]>;

  /**
   * Tells the person about the launch barrier a runtime start found, and settles it when they confirm, as
   * {@link UpdateBarrierGate.askAsync} does.
   *
   * @param status What the barrier means for this installation.
   * @returns A promise of `true` to start the runtime again, `false` when the main process quits.
   * @example
   * ```ts
   * import type { IUpdateHost } from "@noldova/desktop.electron";
   * import { UpdateBarrierStatus } from "@noldova/desktop.runtime";
   *
   * export function askAsync(host: IUpdateHost): Promise<boolean> {
   *   return host.passBarrierAsync(UpdateBarrierStatus.Held);
   * }
   * ```
   */
  passBarrierAsync(status: UpdateBarrierStatus): Promise<boolean>;

  /**
   * Quits the main process at once, without asking about work or saving again.
   *
   * @example
   * ```ts
   * import type { IUpdateHost } from "@noldova/desktop.electron";
   *
   * export function close(host: IUpdateHost): void {
   *   host.quit();
   * }
   * ```
   */
  quit(): void;
}

/**
 * One runtime of the installation that an update stops: its data directory,
 * its process and the update stop's connection to it as the client `update`.
 */
export interface IUpdateTarget {
  /**
   * The data directory the runtime owns.
   */
  readonly dataDirectory: string;

  /**
   * The runtime's process, by process id and start.
   */
  readonly runtime: UpdateProcess;

  /**
   * The connection to the runtime.
   */
  readonly connection: IRuntimeConnection;
}

/**
 * A connection to the runtime, as `RuntimeClient` provides it.
 */
export interface IRuntimeConnection {
  /**
   * Whether the connection is still open; `false` once it has ended, from
   * either side.
   */
  readonly isConnected: boolean;

  /**
   * Sends a request and waits for its response.
   *
   * @param method The method's qualified name.
   * @param payload The request's payload.
   * @param timeout How long to wait for the response, in milliseconds; the
   * connection's own limit by default.
   * @param signal Aborting it cancels the request.
   * @param window The window the request is sent for, by its web contents'
   * id, which a reload keeps; omit it when no window sends it.
   * @param page The serial of the window's page the request is sent for; the
   * runtime ends the page's file grants by it. Give it only with a window.
   * @param windowKey The window's key, which stays the same across restarts,
   * such as `main`; a part reads it as `RequestContext.windowKey`. Give it
   * only with a window.
   * @returns A promise of the response, successful or failed.
   * @throws {ConnectionException} Rejected when no response arrives in time
   * or the connection ends.
   * @example
   * ```ts
   * import { ShellMethods, WindowStateKey, type Response } from "@noldova/desktop.protocol";
   * import type { IRuntimeConnection } from "@noldova/desktop.electron";
   *
   * export function readBoundsAsync(connection: IRuntimeConnection): Promise<Response> {
   *   return connection.callAsync(ShellMethods.readWindowBounds, new WindowStateKey("1b4e28ba-2fa1-41d2-883f-0016d3cca427", "main").toJson());
   * }
   * ```
   */
  callAsync(method: QualifiedName, payload: JsonValue, timeout?: number, signal?: AbortSignal, window?: number, page?: number,
    windowKey?: string): Promise<Response>;

  /**
   * Closes the connection.
   *
   * @example
   * ```ts
   * import type { IRuntimeConnection } from "@noldova/desktop.electron";
   *
   * export function disconnect(connection: IRuntimeConnection): void {
   *   connection.close();
   * }
   * ```
   */
  close(): void;
}

/**
 * A font file of the app's window for a web view's developer tools.
 */
export interface IDeveloperToolsFace {
  /**
   * The font's name.
   */
  readonly family: string;

  /**
   * The weight or range of weights the file holds, such as `100 900`.
   */
  readonly weight: string;

  /**
   * The style the file holds, such as `normal`.
   */
  readonly style: string;

  /**
   * The file's address, which the engine reads only when it is served with the window's page.
   */
  readonly address: string;
}

/**
 * How a web view's developer tools open.
 */
export interface IDeveloperToolsOptions {
  /**
   * Where the tools stand: in the app's window or in one of their own.
   */
  readonly dock: WebViewToolsDock;

  /**
   * Where their own window opens.
   */
  readonly bounds: Rectangle;

  /**
   * Whether the window opens maximized.
   */
  readonly isMaximized: boolean;

  /**
   * The window's title.
   */
  readonly title: string;

  /**
   * The color the window shows until the tools are drawn, or null for the engine's own.
   */
  readonly background: string | null;

  /**
   * The app's fonts for the tools.
   */
  readonly faces: readonly IDeveloperToolsFace[];

  /**
   * Aborts once the tools are asked to close while they open, after which the engine attaches nothing to the page.
   */
  readonly signal: AbortSignal;

  /**
   * Gets the address of each link the person opens from the tools, which the window never opens itself.
   */
  readonly openLink: (address: string) => void;
}

/**
 * The window of a web view's developer tools.
 */
export interface IDeveloperToolsWindow {
  /**
   * Gives the tools the focus, and shows their window when they stand in one.
   */
  show(): void;

  /**
   * Closes the window and ends the tools; nothing happens once it is closed.
   */
  close(): void;

  /**
   * Moves the tools to another place, with everything they show.
   *
   * @param dock Where they stand from now on.
   * @param bounds The place and size of their own window, used only for one.
   * @param isMaximized Whether that window is maximized.
   */
  moveTo(dock: WebViewToolsDock, bounds: Rectangle, isMaximized: boolean): void;

  /**
   * Places the tools that stand in the app's window; nothing happens while they have a window of their own.
   *
   * @param bounds Their place in the window, or null while the view doesn't show.
   * @param isAway Whether they leave that place for now, as while a dialog of the app lies over it.
   * @param hasKeyboard Whether they keep the keyboard while they are away.
   */
  place(bounds: Rectangle | null, isAway: boolean, hasKeyboard: boolean): void;

  /**
   * Shows only a part of the tools that are away, beside a panel that covers the rest of their place. They keep their layout,
   * and each thing in the part stands where it stands in their whole place.
   *
   * @param part The part in the window, inside the place given last, or null to have them away whole again.
   * @returns A promise that resolves once they have painted that way, or after a short wait when they are hidden or slow to paint, so it doesn't
   * promise the paint. It resolves at once, changing nothing, while the tools stand in a window of their own, have no place or are closed, and it
   * rejects when they can't be shown that way.
   */
  showPartAsync(part: Rectangle | null): Promise<void>;

  /**
   * Takes a picture of the tools, which stands in for them while they are away.
   *
   * @returns The picture as a data address, or an empty text once they are closed.
   */
  captureAsync(): Promise<string>;

  /**
   * Changes the window's title.
   *
   * @param title The title.
   */
  setTitle(title: string): void;

  /**
   * Replaces the styles the tools show with, now and after each load of theirs.
   *
   * @param styles The styles.
   */
  setStyles(styles: string): void;

  /**
   * Selects the element at a point of the view's page in the tools.
   *
   * @param x The point's horizontal position, as a context menu's parameters give it.
   * @param y The point's vertical position.
   */
  inspect(x: number, y: number): void;

  /**
   * Reads the window's place and size when it isn't maximized.
   *
   * @returns The place and size.
   */
  getNormalBounds(): Rectangle;

  /**
   * Tells whether the window is maximized.
   *
   * @returns True while it is.
   */
  isMaximized(): boolean;

  /**
   * Listens to each key pressed in the tools before they get it.
   *
   * @param event The event's name.
   * @param listener Gets the event, which `preventDefault` keeps from the tools, and the key.
   * @returns The emitter, which nothing reads.
   */
  on(event: "before-input-event", listener: (event: IPreventableEvent, input: IWebViewInput) => void): unknown;

  /**
   * Listens to the person's choice of another place in the tools' own menu.
   *
   * @param event The event's name.
   * @param listener Gets the chosen place; the tools stay where they are until {@link moveTo}.
   * @returns The emitter, which nothing reads.
   */
  on(event: "dock-chosen", listener: (dock: WebViewToolsDock) => void): unknown;

  /**
   * Listens to the window's closing, while its place can still be read, to its end, or to a press in the tools while they stand in the app's window.
   *
   * @param event The event's name.
   * @param listener Runs once for a closing and an end, and for each press.
   * @returns The emitter, which nothing reads.
   */
  on(event: "closing" | "closed" | "pressed", listener: () => void): unknown;
}

/**
 * The displays' work areas, as Electron's `screen` provides them.
 */
export interface IDisplayHost {
  /**
   * Lists the displays.
   *
   * @returns Each display, with its work area in screen pixels.
   * @example
   * ```ts
   * import type { IDisplayHost } from "@noldova/desktop.electron";
   *
   * export function countDisplays(displays: IDisplayHost): number {
   *   return displays.getAllDisplays().length;
   * }
   * ```
   */
  getAllDisplays(): readonly { readonly workArea: Rectangle }[];

  /**
   * Finds the primary display, where a window without a position opens.
   *
   * @returns The primary display, with its work area in screen pixels.
   * @example
   * ```ts
   * import type { IDisplayHost } from "@noldova/desktop.electron";
   *
   * export function primaryWidth(displays: IDisplayHost): number {
   *   return displays.getPrimaryDisplay().workArea.width;
   * }
   * ```
   */
  getPrimaryDisplay(): { readonly workArea: Rectangle };

  /**
   * Finds where the mouse pointer is.
   *
   * @returns The pointer's place in screen pixels.
   * @example
   * ```ts
   * import type { IDisplayHost } from "@noldova/desktop.electron";
   *
   * export function pointerLeft(displays: IDisplayHost): number {
   *   return displays.getCursorScreenPoint().x;
   * }
   * ```
   */
  getCursorScreenPoint(): Point;
}

/**
 * Keeps one window's state in a place that outlives the window.
 */
export interface IWindowStateStore {
  /**
   * Reads the kept state.
   *
   * @returns A promise of the state, or `null` when none is kept.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { IWindowStateStore } from "@noldova/desktop.electron";
   *
   * export function readAsync(store: IWindowStateStore): Promise<JsonObject | null> {
   *   return store.readAsync();
   * }
   * ```
   */
  readAsync(): Promise<JsonObject | null>;

  /**
   * Keeps a new state.
   *
   * @param value The state.
   * @returns A promise that settles once the state is kept.
   * @example
   * ```ts
   * import type { IWindowStateStore } from "@noldova/desktop.electron";
   *
   * export function keepAsync(store: IWindowStateStore): Promise<void> {
   *   return store.writeAsync({ width: 1280, height: 800 });
   * }
   * ```
   */
  writeAsync(value: JsonObject): Promise<void>;
}

/**
 * Starts or attaches to the runtime of a data directory, as `RuntimeLauncher` does.
 */
export interface IRuntimeLauncher {
  /**
   * Connects to the data directory's runtime of this build, starting one when none runs.
   *
   * @param clientName The client's name.
   * @param listener Receives events and the disconnection.
   * @param policy What to do when an older runtime has work in progress.
   * @param options Whether to start a runtime when none runs and whether to take over another build's runtime; both
   * by default.
   * @returns A promise of the connection.
   * @throws RuntimeHandoverException, PreShellDataFoundException, WorkInProgressException, LaunchException, ConnectionException
   * or, when it may not start one, NoRuntimeException as a rejection, as `RuntimeLauncher.attachAsync` does.
   * @example
   * ```ts
   * import type { IRuntimeConnection, IRuntimeLauncher } from "@noldova/desktop.electron";
   *
   * export function attachAsync(launcher: IRuntimeLauncher): Promise<IRuntimeConnection> {
   *   return launcher.attachAsync("mainProcess", { onEvent: () => undefined, onDisconnected: () => undefined });
   * }
   * ```
   */
  attachAsync(clientName: string, listener: IRuntimeClientListener, policy?: StopPolicy, options?: AttachOptions): Promise<IRuntimeConnection>;

  /**
   * Moves data from before the shell aside, then connects as {@link attachAsync} does.
   *
   * @param clientName The client's name.
   * @param listener Receives events and the disconnection.
   * @param policy What to do when an older runtime has work in progress.
   * @returns A promise of the connection, once the data is moved aside.
   * @throws The rejections of {@link attachAsync}, except PreShellDataFoundException.
   * @example
   * ```ts
   * import type { IRuntimeConnection, IRuntimeLauncher } from "@noldova/desktop.electron";
   *
   * export function moveAsideAsync(launcher: IRuntimeLauncher): Promise<IRuntimeConnection> {
   *   return launcher.moveAsideAsync("mainProcess", { onEvent: () => undefined, onDisconnected: () => undefined });
   * }
   * ```
   */
  moveAsideAsync(clientName: string, listener: IRuntimeClientListener, policy?: StopPolicy): Promise<IRuntimeConnection>;

  /**
   * Waits for the runtime to give up the data directory and ends it and the processes it started when it doesn't, as `RuntimeLauncher.endUnstoppedAsync` does.
   *
   * @param signal Ends the wait without ending anything.
   * @returns A promise of whether a runtime was ended.
   * @throws The rejections of `RuntimeLauncher.endUnstoppedAsync`.
   * @example
   * ```ts
   * import type { IRuntimeLauncher } from "@noldova/desktop.electron";
   *
   * export function endAsync(launcher: IRuntimeLauncher): Promise<boolean> {
   *   return launcher.endUnstoppedAsync();
   * }
   * ```
   */
  endUnstoppedAsync(signal?: AbortSignal): Promise<boolean>;

  /**
   * Ends the data directory's runtime and the processes it started at once, as `RuntimeLauncher.endNowAsync` does.
   *
   * @returns A promise of whether a runtime was ended.
   * @throws The rejections of `RuntimeLauncher.endNowAsync`.
   * @example
   * ```ts
   * import type { IRuntimeLauncher } from "@noldova/desktop.electron";
   *
   * export function endNowAsync(launcher: IRuntimeLauncher): Promise<boolean> {
   *   return launcher.endNowAsync();
   * }
   * ```
   */
  endNowAsync(): Promise<boolean>;

  /**
   * Ends a runtime that didn't answer, after the person agreed to it, as `RuntimeLauncher.endLeftoverAsync` does.
   *
   * @param leftover The runtime the person was shown.
   * @returns A promise of whether the runtime was ended.
   * @throws The rejections of `RuntimeLauncher.endLeftoverAsync`.
   * @example
   * ```ts
   * import type { IRuntimeLauncher } from "@noldova/desktop.electron";
   * import type { LeftoverRuntime } from "@noldova/desktop.runtime";
   *
   * export function endAsync(launcher: IRuntimeLauncher, leftover: LeftoverRuntime): Promise<boolean> {
   *   return launcher.endLeftoverAsync(leftover);
   * }
   * ```
   */
  endLeftoverAsync(leftover: LeftoverRuntime): Promise<boolean>;
}

/**
 * An event whose default action a listener can cancel.
 */
export interface IPreventableEvent {
  /**
   * Cancels the event's default action.
   *
   * @example
   * ```ts
   * import type { IPreventableEvent } from "@noldova/desktop.electron";
   *
   * export function refuse(event: IPreventableEvent): void {
   *   event.preventDefault();
   * }
   * ```
   */
  preventDefault(): void;
}

/**
 * A frame about to navigate, as Electron's `will-frame-navigate` event describes it, which a listener may cancel.
 */
export interface IFrameNavigation extends IPreventableEvent {
  /**
   * The address the frame navigates to.
   */
  readonly url: string;

  /**
   * Whether the page's own frame navigates, rather than one of its frames.
   */
  readonly isMainFrame: boolean;

  /**
   * The frame that navigates, or `null` once it is gone.
   */
  readonly frame: IWebViewFrame | null;

  /**
   * The frame that started the navigation, such as the frame itself or its parent, or `null` when no frame did.
   */
  readonly initiator?: IWebViewFrame | null;
}

/**
 * What a box over a page is for: `alert()`, `confirm()` or `prompt()` of the page, or the host's own question.
 */
export enum WebViewBoxKind {
  /**
   * Shows a text, as `alert()` does.
   */
  Message = "Message",

  /**
   * Asks a question with OK and Cancel, as `confirm()` does.
   */
  Confirm = "Confirm",

  /**
   * Asks for a text, as `prompt()` does.
   */
  Prompt = "Prompt",

  /**
   * The host's own question whether a reload may send the page's form again; no page asks for it.
   */
  SendAgain = "SendAgain"
}

/**
 * A box a page wants to show with `alert()`, `confirm()` or `prompt()`.
 */
export interface IWebViewBoxRequest {
  /**
   * Which of the three the page called.
   */
  readonly kind: WebViewBoxKind;

  /**
   * The page's text.
   */
  readonly text: string;

  /**
   * The text the page puts into the field of a `prompt()`; empty for the others.
   */
  readonly preset: string;

  /**
   * The origin of the frame that asks, `"null"` for an opaque one, or `null` when the frame is gone.
   */
  readonly origin: string | null;

  /**
   * Whether the page's own frame asks, rather than one of its frames.
   */
  readonly isMainFrame: boolean;
}

/**
 * A frame of a web view's page, as Electron's `WebFrameMain` gives it.
 */
export interface IWebViewFrame {
  /**
   * The frame's id, which stays the same across its navigations for as long as the frame exists in the view and is never used again.
   */
  readonly frameTreeNodeId: number;

  /**
   * The address of the document the frame shows, when the engine supplies it.
   */
  readonly url?: string;

  /**
   * The origin of the document the frame shows, `"null"` for an opaque one; left out when the engine gives none.
   */
  readonly origin?: string;

  /**
   * The frame that holds this one, or `null` for the page itself; left out when the engine gives none.
   */
  readonly parent?: IWebViewFrame | null;

  /**
   * Runs code in the frame's page, as the host does to send a frame to its refused page.
   *
   * @param code - The code to run.
   * @returns The code's result; rejects when the frame has gone or changed process.
   *
   * @example
   * ```ts
   * import type { IWebViewFrame } from "@noldova/desktop.electron";
   *
   * export async function readTitleAsync(frame: IWebViewFrame): Promise<unknown> {
   *   return await frame.executeJavaScript("document.title");
   * }
   * ```
   */
  executeJavaScript(code: string): Promise<unknown>;
}

/**
 * The frame an IPC message came from.
 */
export interface ISenderFrame {
  /**
   * The frame's current URL.
   */
  readonly url: string;

  /**
   * The frame's parent; `null` for a top-level frame.
   */
  readonly parent: unknown;
}

/**
 * An IPC message's origin: the web contents and the frame that sent it.
 */
export interface IIpcEvent {
  /**
   * The sending web contents and its id.
   */
  readonly sender: { readonly id: number };

  /**
   * The sending frame; `null` when it is gone.
   */
  readonly senderFrame: ISenderFrame | null;

  /**
   * The answer to a synchronous message, which the sender waits for.
   */
  returnValue?: unknown;
}

/**
 * The main process's side of IPC, as Electron's `ipcMain` provides it.
 */
export interface IIpcHost {
  /**
   * Listens for messages sent on a channel.
   *
   * @param channel The channel's name.
   * @param listener Receives the message's origin and values.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IIpcHost } from "@noldova/desktop.electron";
   *
   * export function listen(ipc: IIpcHost, received: unknown[]): void {
   *   ipc.on("desktop:ready", (_event, appearance) => received.push(appearance));
   * }
   * ```
   */
  on(channel: string, listener: (event: IIpcEvent, ...values: unknown[]) => void): unknown;

  /**
   * Answers invocations on a channel.
   *
   * @param channel The channel's name.
   * @param listener Receives the invocation's origin and values and returns its answer.
   * @example
   * ```ts
   * import type { IIpcHost } from "@noldova/desktop.electron";
   *
   * export function answer(ipc: IIpcHost): void {
   *   ipc.handle("desktop:closeAnswer", () => false);
   * }
   * ```
   */
  handle(channel: string, listener: (event: IIpcEvent, ...values: unknown[]) => unknown): void;
}

/**
 * The application's lifecycle, as Electron's `app` provides it.
 */
export interface IApplicationHost {
  /**
   * Whether this is a packaged build rather than a development run from a checkout.
   */
  readonly isPackaged: boolean;

  /**
   * The macOS Dock's entry for the application, absent on other systems.
   */
  readonly dock: IDockHost | undefined;

  /**
   * Chromium's command line, whose switches take effect only before the application is ready.
   */
  readonly commandLine: ICommandLineHost;

  /**
   * Sets the application's name.
   *
   * @param name The name.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function name(app: IApplicationHost): void {
   *   app.setName("Noldova Desktop Sample");
   * }
   * ```
   */
  setName(name: string): void;

  /**
   * Sets the application user model id that Windows groups the application's windows and notifications by.
   *
   * @param id The id.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function identify(app: IApplicationHost): void {
   *   app.setAppUserModelId("com.noldova.desktop");
   * }
   * ```
   */
  setAppUserModelId(id: string): void;

  /**
   * Sets the name of the `.desktop` file the application belongs to on Linux. Electron derives its windows' `WM_CLASS`
   * from it, and main process portals identify the application by it, so it is set before the application is ready.
   *
   * @param name The file's name, the application's id followed by `.desktop`.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function identify(app: IApplicationHost): void {
   *   app.setDesktopName("org.example.app.desktop");
   * }
   * ```
   */
  setDesktopName(name: string): void;

  /**
   * Sets the tasks of the application's jump list on Windows, replacing any it had; an empty list clears them.
   *
   * @param tasks The tasks, in their order.
   * @returns Whether Windows took the tasks.
   * @example
   * ```ts
   * import type { IApplicationHost, TaskbarIdentity } from "@noldova/desktop.electron";
   *
   * export function offerNewWindow(app: IApplicationHost, identity: TaskbarIdentity): boolean {
   *   return app.setUserTasks([identity.toNewWindowTask()]);
   * }
   * ```
   */
  setUserTasks(tasks: Task[]): boolean;

  /**
   * Sets where Electron keeps the application's own data, its caches and Chromium storage, or where the engine starts each download.
   *
   * @param name The path's name, `userData` or `downloads`.
   * @param path The folder.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function keepProfile(app: IApplicationHost): void {
   *   app.setPath("userData", "/home/person/.noldova/desktop/mainProcess");
   * }
   * ```
   */
  setPath(name: "downloads" | "userData", path: string): void;

  /**
   * Reads where a system folder is.
   *
   * @param name The folder's name; the main process reads `downloads`, where a module's save dialog starts, `sessionData`, which holds the web views' profiles, and `temp`, where Chromium makes the single-instance lock's socket on macOS and Linux.
   * @returns The folder's path.
   * @throws When the system has no such folder.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function downloads(app: IApplicationHost): string {
   *   return app.getPath("downloads");
   * }
   * ```
   */
  getPath(name: "downloads" | "sessionData" | "temp"): string;

  /**
   * Claims the single-instance lock.
   *
   * @param additionalData What this instance hands the running one when another instance holds the lock, which its
   * `second-instance` listener receives; the main process sends the folder the launch ran in, as `startFolder`.
   * @returns `true` when this instance holds the lock; `false` when another instance runs.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function isFirst(app: IApplicationHost): boolean {
   *   return app.requestSingleInstanceLock();
   * }
   * ```
   */
  requestSingleInstanceLock(additionalData?: JsonObject): boolean;

  /**
   * Gives up the single-instance lock, so that the copy a main process started from a terminal starts of itself can claim
   * it.
   *
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function release(app: IApplicationHost): void {
   *   app.releaseSingleInstanceLock();
   * }
   * ```
   */
  releaseSingleInstanceLock(): void;

  /**
   * Lists the operating system's preferred languages, most preferred first.
   *
   * @returns Language tags such as `en-US` or `de`.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function firstLanguage(app: IApplicationHost): string | undefined {
   *   return app.getPreferredSystemLanguages()[0];
   * }
   * ```
   */
  getPreferredSystemLanguages(): string[];

  /**
   * Tells whether the application runs from an Applications folder, which only macOS has.
   *
   * @returns `true` when it does.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function mustMove(app: IApplicationHost): boolean {
   *   return !app.isInApplicationsFolder();
   * }
   * ```
   */
  isInApplicationsFolder(): boolean;

  /**
   * Runs every renderer in the sandbox.
   *
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function sandbox(app: IApplicationHost): void {
   *   app.enableSandbox();
   * }
   * ```
   */
  enableSandbox(): void;

  /**
   * Quits the application.
   *
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function stop(app: IApplicationHost): void {
   *   app.quit();
   * }
   * ```
   */
  quit(): void;

  /**
   * Starts the application again once this instance exits, with the same command line.
   *
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function restart(app: IApplicationHost): void {
   *   app.relaunch();
   *   app.exit(0);
   * }
   * ```
   *
   * @param options Another program to start, with its own arguments; by default this one, with the same command line.
   */
  relaunch(options?: { execPath: string, args: string[] }): void;

  /**
   * Exits at once, without closing the windows or asking them first.
   *
   * @param exitCode The process's exit code.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function end(app: IApplicationHost): void {
   *   app.exit(0);
   * }
   * ```
   */
  exit(exitCode: number): void;

  /**
   * Shows the application's windows again after the person hid the application, which only macOS has.
   *
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function unhide(app: IApplicationHost): void {
   *   app.show();
   * }
   * ```
   */
  show(): void;

  /**
   * Waits until the application is ready to create windows.
   *
   * @returns A promise that settles when the application is ready.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export async function waitAsync(app: IApplicationHost): Promise<void> {
   *   await app.whenReady();
   * }
   * ```
   */
  whenReady(): Promise<unknown>;

  /**
   * Listens for another instance starting, which hands its command line over and quits.
   *
   * @param event The event's name.
   * @param listener Called on each start, with the other instance's arguments, its process's working folder, and the
   * additional data it claimed the lock with, which the main process reads the launch's start folder from.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function logStarts(app: IApplicationHost, log: (text: string) => void): void {
   *   app.on("second-instance", (_event, argv, workingDirectory) => log(`${workingDirectory}: ${argv.join(" ")}`));
   * }
   * ```
   */
  on(event: "second-instance", listener: (event: unknown, argv: string[], workingDirectory: string, additionalData: unknown) => void): unknown;

  /**
   * Listens for the last window closing.
   *
   * @param event The event's name.
   * @param listener Called each time the last window closes.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "window-all-closed", listener: () => void): unknown;

  /**
   * Listens for the application being activated, as macOS does when its Dock icon is clicked.
   *
   * @param event The event's name.
   * @param listener Called on each activation.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "activate", listener: () => void): unknown;

  /**
   * Listens for macOS asking the application to open a file or folder, such as one dropped on its Dock icon.
   *
   * @param event The event's name.
   * @param listener Called for each path, with an event whose default the main process prevents to take it, also before
   * the application is ready.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "open-file", listener: (event: IPreventableEvent, path: string) => void): unknown;

  /**
   * Listens for the application being about to quit, after its windows have closed.
   *
   * @param event The event's name.
   * @param listener Called once the application is about to quit.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "will-quit", listener: () => void): unknown;

  /**
   * Listens for a request to quit, before any window closes; preventing the event keeps the application running.
   *
   * @param event The event's name.
   * @param listener Called with the event each time the application is asked to quit.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "before-quit", listener: (event: IPreventableEvent) => void): unknown;

  /**
   * Listens for a helper process of Chromium's, such as its GPU process, that
   * ended or couldn't start. A window's page isn't one.
   *
   * @param event The event's name.
   * @param listener Called with Electron's event and what is known of the process.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "child-process-gone", listener: (event: unknown, details: IChildProcessGoneDetails) => void): unknown;

  /**
   * Listens for each web contents the application creates, its windows', its
   * web views' and any other, before it loads anything.
   *
   * @param event The event's name.
   * @param listener Called with Electron's event and the new web contents.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "web-contents-created", listener: (event: unknown, contents: IDeviceChooserContents) => void): unknown;
}

/**
 * The part of a web contents that asks the main process to choose a device
 * for a page, as Electron's `WebContents` provides it.
 */
export interface IDeviceChooserContents {
  /**
   * Listens for a page's request for a Bluetooth device. A listener that
   * prevents the event chooses the device itself through `choose`, and an
   * empty id cancels the request.
   *
   * @param event The event's name.
   * @param listener Called with the event, the devices found so far and the
   * function that answers the request.
   * @returns Electron's own return value, which the main process does not use.
   *
   * @example
   * ```ts
   * import type { IDeviceChooserContents } from "@noldova/desktop.electron";
   *
   * export function refuse(contents: IDeviceChooserContents): void {
   *   contents.on("select-bluetooth-device", (event, _devices, choose) => {
   *     event.preventDefault();
   *     choose("");
   *   });
   * }
   * ```
   */
  on(event: "select-bluetooth-device", listener: (event: IPreventableEvent, devices: readonly unknown[], choose: (deviceId: string) => void) => void): unknown;
}

/**
 * A helper process of Chromium's that ended or couldn't start, as Electron's
 * `child-process-gone` event describes it.
 */
export interface IChildProcessGoneDetails {
  /** The process's type, such as `GPU` or `Utility`. */
  readonly type: string;

  /** Why it is gone, such as `killed`, `crashed` or `launch-failed`. */
  readonly reason: string;
}

/**
 * Chromium's command line, as Electron's `app.commandLine` provides it.
 */
export interface ICommandLineHost {
  /**
   * Adds a switch to Chromium's command line, before the application is ready
   * unless Chromium reads the switch each time it needs it.
   *
   * @param name The switch's name, without its leading dashes.
   * @param value The switch's value, if it takes one.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function drawDecorations(app: IApplicationHost): void {
   *   app.commandLine.appendSwitch("enable-features", "WaylandWindowDecorations");
   * }
   * ```
   */
  appendSwitch(name: string, value?: string): void;

  /**
   * Takes a switch away from Chromium's command line, which has an effect only
   * on a switch Chromium reads each time it needs it.
   *
   * @param name The switch's name, without its leading dashes.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function limitGraphicsCrashes(app: IApplicationHost): void {
   *   app.commandLine.removeSwitch("disable-gpu-process-crash-limit");
   * }
   * ```
   */
  removeSwitch(name: string): void;

  /**
   * Reads a switch's value from Chromium's command line, such as one the person started the application with.
   *
   * @param name The switch's name, without its leading dashes.
   * @returns The switch's value, or an empty string when the switch is absent or has none.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function readFeatures(app: IApplicationHost): string {
   *   return app.commandLine.getSwitchValue("enable-features");
   * }
   * ```
   */
  getSwitchValue(name: string): string;

  /**
   * Tells whether Chromium's command line has a switch, such as one the person or a launcher started the application with.
   *
   * @param name The switch's name, without its leading dashes.
   * @returns Whether the switch is there, with or without a value.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function isSandboxOff(app: IApplicationHost): boolean {
   *   return app.commandLine.hasSwitch("no-sandbox");
   * }
   * ```
   */
  hasSwitch(name: string): boolean;
}

/**
 * The macOS Dock's entry for the application, as Electron's `app.dock` provides it.
 */
export interface IDockHost {
  /**
   * Shows an image as the application's icon in the Dock.
   *
   * @param iconPath The image's absolute path.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function showIcon(app: IApplicationHost, iconPath: string): void {
   *   app.dock?.setIcon(iconPath);
   * }
   * ```
   */
  setIcon(iconPath: string): void;

  /**
   * Takes the application out of the Dock and the app switcher until `show` brings it back.
   *
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export function hideWhileClosed(app: IApplicationHost): void {
   *   app.dock?.hide();
   * }
   * ```
   */
  hide(): void;

  /**
   * Puts the application back in the Dock and the app switcher.
   *
   * @returns A promise that settles once the Dock shows the application again.
   * @example
   * ```ts
   * import type { IApplicationHost } from "@noldova/desktop.electron";
   *
   * export async function showAgainAsync(app: IApplicationHost): Promise<void> {
   *   await app.dock?.show();
   * }
   * ```
   */
  show(): Promise<void>;

  /**
   * Shows a menu above the Dock's own items when the person right-clicks the application's Dock icon.
   *
   * @param menu The menu, as `IMenuHost.buildFromTemplate` builds it.
   * @example
   * ```ts
   * import type { IApplicationHost, IMenuHost } from "@noldova/desktop.electron";
   *
   * export function offerNewWindow(app: IApplicationHost, menu: IMenuHost, open: () => void): void {
   *   app.dock?.setMenu(menu.buildFromTemplate([{ label: "New Window", click: () => open() }]));
   * }
   * ```
   */
  setMenu(menu: unknown): void;
}

/**
 * Tells of the downloads a session starts, as an Electron session provides it.
 */
export interface IDownloadHost {
  /**
   * Listens for a download that starts.
   *
   * @param event The event, `will-download`.
   * @param listener Receives the event and the download.
   * @returns The session itself.
   * @example
   * ```ts
   * import type { IDownloadHost } from "@noldova/desktop.electron";
   *
   * export function logDownloads(host: IDownloadHost): void {
   *   host.on("will-download", (_event, item) => console.log(item.getFilename()));
   * }
   * ```
   */
  on(event: "will-download", listener: (event: unknown, item: IWebViewDownloadItem) => void): unknown;
}

/**
 * Decides the permissions web contents ask for, as an Electron session provides it.
 */
export interface IPermissionHost {
  /**
   * Answers permission requests.
   *
   * @param handler Receives each request and grants or denies it through its callback.
   * @example
   * ```ts
   * import type { IPermissionHost } from "@noldova/desktop.electron";
   *
   * export function denyRequests(host: IPermissionHost): void {
   *   host.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
   * }
   * ```
   */
  setPermissionRequestHandler(handler: (contents: unknown, permission: string, callback: (isGranted: boolean) => void) => void): void;

  /**
   * Answers permission checks.
   *
   * @param handler Returns whether a permission is granted.
   * @example
   * ```ts
   * import type { IPermissionHost } from "@noldova/desktop.electron";
   *
   * export function denyChecks(host: IPermissionHost): void {
   *   host.setPermissionCheckHandler(() => false);
   * }
   * ```
   */
  setPermissionCheckHandler(handler: () => boolean): void;
}

/**
 * Turns spell checking on and off and chooses its dictionaries, as an Electron session provides it.
 */
export interface ISpellCheckHost {
  /**
   * Turns spell checking on or off for every window of the session.
   *
   * @param isEnabled Whether misspelled words are marked.
   * @example
   * ```ts
   * import type { ISpellCheckHost } from "@noldova/desktop.electron";
   *
   * export function stopChecking(host: ISpellCheckHost): void {
   *   host.setSpellCheckerEnabled(false);
   * }
   * ```
   */
  setSpellCheckerEnabled(isEnabled: boolean): void;

  /**
   * Chooses the languages words are checked in. macOS ignores it, because its system checker chooses.
   *
   * @param languages Language tags whose dictionaries the session has, such as `en-US`.
   * @example
   * ```ts
   * import type { ISpellCheckHost } from "@noldova/desktop.electron";
   *
   * export function checkInEnglish(host: ISpellCheckHost): void {
   *   host.setSpellCheckerLanguages(["en-US"]);
   * }
   * ```
   */
  setSpellCheckerLanguages(languages: string[]): void;

  /**
   * Sets the address a dictionary that is not in the profile's `Dictionaries` folder would be downloaded from.
   *
   * @param url The address, ending in `/`.
   * @example
   * ```ts
   * import type { ISpellCheckHost } from "@noldova/desktop.electron";
   *
   * export function downloadNothing(host: ISpellCheckHost): void {
   *   host.setSpellCheckerDictionaryDownloadURL("file:///home/person/.noldova-desktop/mainProcess/Dictionaries/");
   * }
   * ```
   */
  setSpellCheckerDictionaryDownloadURL(url: string): void;

  /**
   * Adds a word to the session's dictionary, so it is no longer marked. On Linux that dictionary is the profile's own
   * file; with the Windows or macOS system checker it is the system's user dictionary, which other applications share.
   *
   * @param word The word to add.
   * @returns Whether the session took the word.
   * @example
   * ```ts
   * import type { ISpellCheckHost } from "@noldova/desktop.electron";
   *
   * export function learn(host: ISpellCheckHost): boolean {
   *   return host.addWordToSpellCheckerDictionary("Noldova Desktop Sample");
   * }
   * ```
   */
  addWordToSpellCheckerDictionary(word: string): boolean;
}

/**
 * A session's `protocol`, as far as the main process serves its own scheme on it.
 */
export interface IProtocolHost {
  /**
   * Serves a scheme on the session.
   *
   * @param scheme The scheme, without its colon.
   * @param handler Answers each request for an address on the scheme.
   * @example
   * ```ts
   * import type { IProtocolHost } from "@noldova/desktop.electron";
   *
   * export function serve(protocol: IProtocolHost): void {
   *   protocol.handle("desktop-file", () => Promise.resolve(new globalThis.Response(null, { status: 404 })));
   * }
   * ```
   */
  handle(scheme: string, handler: (request: Request) => Promise<globalThis.Response>): void;

  /**
   * Tells whether the session already serves a scheme.
   *
   * @param scheme The scheme, without its colon.
   * @returns Whether a handler serves it.
   * @example
   * ```ts
   * import type { IProtocolHost } from "@noldova/desktop.electron";
   *
   * export function isServed(protocol: IProtocolHost): boolean {
   *   return protocol.isProtocolHandled("desktop-file");
   * }
   * ```
   */
  isProtocolHandled(scheme: string): boolean;
}

/**
 * The session a window's web contents use, as far as the main process serves its own scheme on it.
 */
export interface IWindowSession {
  /**
   * The session's protocol.
   */
  readonly protocol: IProtocolHost;

  /**
   * The session's requests, which the main process screens on its own scheme; {@link SharedFileServer} owns its
   * `onBeforeRequest`, as Electron keeps one listener for each event, so nothing else may attach one.
   */
  readonly webRequest: IWindowWebRequest;
}

/**
 * The part of a window's session's `webRequest` that {@link SharedFileServer} uses.
 */
export interface IWindowWebRequest {
  /**
   * Decides, before it is sent, whether a request of the session for an address the filter matches goes ahead.
   *
   * @param filter The address patterns the listener screens.
   * @param listener Receives the request's address, the id of the web contents that sent it and the frame it came from, if any,
   * and answers whether to cancel it; Electron ignores what it returns.
   * @example
   * ```ts
   * import type { IWindowWebRequest } from "@noldova/desktop.electron";
   *
   * export function onlyFrom(webRequest: IWindowWebRequest, urls: string[], origin: string): void {
   *   webRequest.onBeforeRequest({ urls }, (details, callback) => callback({ cancel: details.frame?.origin !== origin }));
   * }
   * ```
   */
  onBeforeRequest(filter: { readonly urls: string[] },
    listener: (details: { readonly url: string; readonly webContentsId?: number; readonly frame?: { readonly origin: string } | null },
      callback: (response: { readonly cancel: boolean }) => void) => unknown): void;
}

/**
 * Electron's `protocol` module, as far as the main process registers its own scheme before the app is ready.
 */
export interface ISchemeRegistry {
  /**
   * Registers schemes with their privileges; Electron takes this only before the app is ready.
   *
   * @param schemes The schemes.
   * @example
   * ```ts
   * import type { ISchemeRegistry } from "@noldova/desktop.electron";
   *
   * export function register(registry: ISchemeRegistry): void {
   *   registry.registerSchemesAsPrivileged([{ scheme: "desktop-file", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
   * }
   * ```
   */
  registerSchemesAsPrivileged(schemes: CustomScheme[]): void;
}

/**
 * What Electron's `safeStorage.decryptStringAsync` answers, as far as the main process uses it.
 */
export interface IOpenedSecret {
  /**
   * The decrypted text.
   */
  readonly result: string;
}

/**
 * Electron's `safeStorage`, which encrypts the runtime's secrets with the system's keyring: the Keychain on macOS, DPAPI
 * on Windows, and the Secret Service or KWallet on Linux. The main process refuses to encrypt or decrypt while it is not
 * available, or on Linux while it falls back to its own fixed key.
 */
export interface ISecretStorageHost {
  /**
   * Whether encryption is available; on Linux, whether a key is available at all, which may be the fixed one.
   *
   * @returns Whether encryption is available, once the system's keyring has answered.
   * @example
   * ```ts
   * import type { ISecretStorageHost } from "@noldova/desktop.electron";
   *
   * export function canEncryptAsync(storage: ISecretStorageHost): Promise<boolean> {
   *   return storage.isAsyncEncryptionAvailable();
   * }
   * ```
   */
  isAsyncEncryptionAvailable(): Promise<boolean>;

  /**
   * The Linux keyring the desktop should have, such as `gnome_libsecret`, `kwallet6`, `basic_text` for none, or
   * `unknown` before the app is ready. It's a guess from the desktop's name and doesn't tell whether secrets are
   * protected: a desktop it doesn't know gives `basic_text`, also where a keyring runs and its key is used.
   *
   * @returns The keyring's name.
   * @example
   * ```ts
   * import type { ISecretStorageHost } from "@noldova/desktop.electron";
   *
   * export function describeStorage(storage: ISecretStorageHost): string {
   *   return `The desktop's name suggests ${storage.getSelectedStorageBackend()}.`;
   * }
   * ```
   */
  getSelectedStorageBackend(): string;

  /**
   * Encrypts text. On Linux, bytes that start with `v10` were encrypted with a fixed key that protects nothing.
   *
   * @param plainText The text.
   * @returns The encrypted bytes; the promise rejects when encryption fails.
   * @example
   * ```ts
   * import type { ISecretStorageHost } from "@noldova/desktop.electron";
   *
   * export async function sealAsync(storage: ISecretStorageHost, text: string): Promise<string> {
   *   return (await storage.encryptStringAsync(text)).toString("base64");
   * }
   * ```
   */
  encryptStringAsync(plainText: string): Promise<Buffer>;

  /**
   * Decrypts bytes `encryptStringAsync` returned on this machine, or `encryptString` in an earlier version of Electron.
   *
   * @param encrypted The encrypted bytes.
   * @returns The opened secret; the promise rejects when the bytes can't be decrypted.
   * @example
   * ```ts
   * import type { ISecretStorageHost } from "@noldova/desktop.electron";
   *
   * export async function openAsync(storage: ISecretStorageHost, sealed: string): Promise<string> {
   *   return (await storage.decryptStringAsync(Buffer.from(sealed, "base64"))).result;
   * }
   * ```
   */
  decryptStringAsync(encrypted: Buffer): Promise<IOpenedSecret>;

  /**
   * Whether encryption is available. Noldova Desktop no longer calls it; it is gone with Electron 46.
   *
   * @returns Whether encryption is available.
   * @deprecated Use `isAsyncEncryptionAvailable`.
   */
  isEncryptionAvailable?(): boolean;

  /**
   * Encrypts text while the app waits. Noldova Desktop no longer calls it; it is gone with Electron 46.
   *
   * @param plainText The text.
   * @returns The encrypted bytes.
   * @throws Error when encryption fails.
   * @deprecated Use `encryptStringAsync`.
   */
  encryptString?(plainText: string): Buffer;

  /**
   * Decrypts bytes while the app waits. Noldova Desktop no longer calls it; it is gone with Electron 46.
   *
   * @param encrypted The encrypted bytes.
   * @returns The text.
   * @throws Error when the bytes can't be decrypted.
   * @deprecated Use `decryptStringAsync`.
   */
  decryptString?(encrypted: Buffer): string;
}

/**
 * Electron's `session` module, as far as the main process uses it.
 */
export interface ISessionHost {
  /**
   * The session the window's web contents use.
   */
  readonly defaultSession: IDownloadHost & IPermissionHost & ISpellCheckHost;
}

/**
 * Builds and sets the application menu, as Electron's `Menu` provides it.
 */
export interface IMenuHost {
  /**
   * Builds a menu from its items.
   *
   * @param template The menu's items.
   * @returns The menu.
   * @example
   * ```ts
   * import type { IMenuHost } from "@noldova/desktop.electron";
   *
   * export function buildEditMenu(host: IMenuHost): unknown {
   *   return host.buildFromTemplate([{ role: "editMenu" }]);
   * }
   * ```
   */
  buildFromTemplate(template: MenuItemConstructorOptions[]): unknown;

  /**
   * Sets the application menu.
   *
   * @param menu A menu from `buildFromTemplate`, or `null` for none.
   * @example
   * ```ts
   * import type { IMenuHost } from "@noldova/desktop.electron";
   *
   * export function removeMenu(host: IMenuHost): void {
   *   host.setApplicationMenu(null);
   * }
   * ```
   */
  setApplicationMenu(menu: unknown): void;
}

/**
 * Writes to the system clipboard, as Electron's `clipboard` provides it.
 */
export interface IClipboardHost {
  /**
   * Replaces the clipboard's contents with plain text.
   *
   * @param text The text to copy.
   * @example
   * ```ts
   * import type { IClipboardHost } from "@noldova/desktop.electron";
   *
   * export function copyVersion(host: IClipboardHost, version: string): void {
   *   host.writeText(`Noldova Desktop Sample ${version}`);
   * }
   * ```
   */
  writeText(text: string): void;

  /**
   * Replaces the clipboard's contents with a PNG image: checks that the bytes
   * decode with Electron's `nativeImage.createFromBuffer`, and writes the same
   * bytes as PNG with `clipboard.write`, without encoding them again.
   *
   * @param bytes The bytes of a PNG image; the main process passes only an
   * image of at most 16384 pixels a side and 50 million in all, as its header
   * declares.
   * @returns A promise of whether the bytes decoded to an image, which was
   * then copied; when they don't, the clipboard stays as it was. It rejects
   * when the clipboard refuses the write.
   * @example
   * ```ts
   * import type { IClipboardHost } from "@noldova/desktop.electron";
   *
   * export function copyLogoAsync(host: IClipboardHost, png: Uint8Array): Promise<boolean> {
   *   return host.writeImageAsync(png);
   * }
   * ```
   */
  writeImageAsync(bytes: Uint8Array): Promise<boolean>;
}

/**
 * Opens files, folders and links in the system's own application, as Electron's `shell` provides it.
 */
export interface IShellHost {
  /**
   * Opens a file or folder, such as a folder in the system's file manager.
   *
   * @param path The absolute path to open.
   * @returns An empty string once it opens, or the system's reason it could not.
   * @example
   * ```ts
   * import type { IShellHost } from "@noldova/desktop.electron";
   *
   * export async function openFolderAsync(host: IShellHost, folder: string): Promise<boolean> {
   *   return (await host.openPath(folder)).length === 0;
   * }
   * ```
   */
  openPath(path: string): Promise<string>;

  /**
   * Opens a link in the system's own application, such as a web page in the browser.
   *
   * @param url The link to open, one that `LinkPolicy.findAllowed` allowed.
   * @returns A promise that settles once the system has taken the link.
   * @throws Error asynchronously when the system cannot open it.
   * @example
   * ```ts
   * import type { IShellHost } from "@noldova/desktop.electron";
   *
   * export async function openDocsAsync(host: IShellHost): Promise<void> {
   *   await host.openExternal("https://example.com/docs");
   * }
   * ```
   */
  openExternal(url: string): Promise<void>;

  /**
   * Shows a file or a folder, selected in its parent folder, in the system's
   * file manager, without opening it.
   *
   * @param fullPath The file's or folder's absolute path, one the main process
   * checked is an existing regular file or folder, with no link left in it.
   * @example
   * ```ts
   * import type { IShellHost } from "@noldova/desktop.electron";
   *
   * export function showReport(host: IShellHost, report: string): void {
   *   host.showItemInFolder(report);
   * }
   * ```
   */
  showItemInFolder(fullPath: string): void;

  /**
   * Moves a file or a folder to the system's trash, from where the person can put it back.
   *
   * @param path The file's or folder's absolute path.
   * @returns A promise that settles once it is in the trash.
   * @throws Error asynchronously when the system cannot move it there.
   * @example
   * ```ts
   * import type { IShellHost } from "@noldova/desktop.electron";
   *
   * export async function discardAsync(host: IShellHost, copy: string): Promise<void> {
   *   await host.trashItem(copy);
   * }
   * ```
   */
  trashItem(path: string): Promise<void>;
}

/**
 * What Electron reports about a right click or a context menu key in a page, as far as the main process uses it.
 */
export interface IContextMenuParams {
  /**
   * The horizontal position of the menu in the page, in CSS pixels.
   */
  readonly x: number;

  /**
   * The vertical position of the menu in the page, in CSS pixels.
   */
  readonly y: number;

  /**
   * The misspelled word under the menu, or empty when there is none.
   */
  readonly misspelledWord: string;

  /**
   * The spell checker's suggestions for the misspelled word, best first.
   */
  readonly dictionarySuggestions: string[];

  /**
   * What asked for the menu, such as `mouse` or `keyboard`.
   */
  readonly menuSourceType: string;
}

/**
 * What the engine can do with the field or selection under a context menu.
 */
export interface IWebViewEditFlags {
  /**
   * Whether there is an edit to undo.
   */
  readonly canUndo: boolean;

  /**
   * Whether there is an undone edit to redo.
   */
  readonly canRedo: boolean;

  /**
   * Whether the selection can be cut.
   */
  readonly canCut: boolean;

  /**
   * Whether the selection can be copied.
   */
  readonly canCopy: boolean;

  /**
   * Whether the field takes a paste.
   */
  readonly canPaste: boolean;

  /**
   * Whether the selection can be deleted.
   */
  readonly canDelete: boolean;

  /**
   * Whether everything can be selected.
   */
  readonly canSelectAll: boolean;

  /**
   * Whether the field takes styled text.
   */
  readonly canEditRichly: boolean;
}

/**
 * The state of the video or sound under a context menu.
 */
export interface IWebViewMediaFlags {
  /**
   * Whether it failed.
   */
  readonly inError: boolean;

  /**
   * Whether it is paused.
   */
  readonly isPaused: boolean;

  /**
   * Whether it is muted.
   */
  readonly isMuted: boolean;

  /**
   * Whether it has sound.
   */
  readonly hasAudio: boolean;

  /**
   * Whether it starts again at its end.
   */
  readonly isLooping: boolean;

  /**
   * Whether it can start again at its end.
   */
  readonly canLoop: boolean;

  /**
   * Whether the engine's controls show.
   */
  readonly isControlsVisible: boolean;

  /**
   * Whether the engine's controls can be shown and hidden.
   */
  readonly canToggleControls: boolean;

  /**
   * Whether it is a video that can move into the engine's small window.
   */
  readonly canShowPictureInPicture: boolean;

  /**
   * Whether it plays in the engine's small window now.
   */
  readonly isShowingPictureInPicture: boolean;
}

/**
 * The frame a menu opened in, as Electron's `WebFrameMain` gives it.
 * The two ids name the document the frame holds only together, and change when a navigation gives the frame another host.
 */
export interface IWebViewMenuFrame {
  /**
   * The engine's id of the process that shows the frame.
   */
  readonly processId: number;

  /**
   * The frame's id in that process.
   */
  readonly routingId: number;

  /**
   * Whether the frame has left its page.
   */
  readonly detached: boolean;

  /**
   * The frame around this one, or null for the page's own.
   */
  readonly parent: IWebViewMenuFrame | null;

  /**
   * Tells whether the frame is gone, after which its ids and parent can't be read.
   *
   * @returns Whether the frame is gone.
   * @example
   * ```ts
   * import type { IWebViewMenuFrame } from "@noldova/desktop.electron";
   *
   * export function isLive(frame: IWebViewMenuFrame): boolean {
   *   return !frame.isDestroyed() && !frame.detached;
   * }
   * ```
   */
  isDestroyed(): boolean;

  /**
   * Runs a script in the frame's page.
   *
   * @param code The script.
   * @returns A promise of the script's value; rejected when the script throws or the frame is gone.
   */
  executeJavaScript(code: string): Promise<unknown>;
}

/**
 * What Electron reports about a right click or a context menu key in a web view's page.
 */
export interface IWebViewMenuParams extends IContextMenuParams {
  /**
   * The frame the menu opened in, or null when it has already navigated or gone.
   */
  readonly frame: IWebViewMenuFrame | null;

  /**
   * The page's address.
   */
  readonly pageURL: string;

  /**
   * The address of the frame under the menu, or empty when it is the page itself.
   */
  readonly frameURL: string;

  /**
   * The address of the link under the menu, or empty.
   */
  readonly linkURL: string;

  /**
   * The link's text, or empty.
   */
  readonly linkText: string;

  /**
   * The address of the media under the menu, or empty.
   */
  readonly srcURL: string;

  /**
   * The kind of media under the menu, such as `image`, or `none`.
   */
  readonly mediaType: string;

  /**
   * Whether the menu opened on an image with contents.
   */
  readonly hasImageContents: boolean;

  /**
   * The selected text, or empty.
   */
  readonly selectionText: string;

  /**
   * Whether the menu opened on a field the person can type in.
   */
  readonly isEditable: boolean;

  /**
   * The kind of form control under the menu, such as `input-password`, or `none`.
   */
  readonly formControlType: string;

  /**
   * What can be done with the field or selection.
   */
  readonly editFlags: IWebViewEditFlags;

  /**
   * The state of the video or sound.
   */
  readonly mediaFlags: IWebViewMediaFlags;
}

/**
 * Gives the web views of a window's module panes their profiles and pages, as Electron's sessions and `<webview>` guests provide them.
 */
export interface IWebViewEngine {
  /**
   * The Chromium version the engine is built from, such as `156.0.8078.159`, whose first number a module's named browser presents.
   */
  readonly engineVersion: string;

  /**
   * The engine's own user agent, as the app started with it, which names the app and Electron.
   */
  readonly userAgent: string;

  /**
   * How many megabytes the HTTP cache of each profile may take on disk, as the app's product says.
   */
  readonly cacheSize: number;

  /**
   * Whether the engine opens an address with a user name or a password in it, and leaves both out of everything it reports.
   * With an engine that doesn't say so, every such address is refused.
   */
  readonly takesLogins?: boolean;

  /**
   * Reads a profile's session, persistent and with an HTTP cache of its own, unless the app's own switches turn off the feature that keeps the cache apart for each site.
   *
   * @param partition The profile's partition, `persist:<module>.<profile key>`, or without `persist:` for a session kept only in memory.
   * @returns The session; reading the same partition again returns the same profile.
   * @example
   * ```ts
   * import type { IWebViewEngine, IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function profile(engine: IWebViewEngine): IWebViewSession {
   *   return engine.readSession("persist:browser.workspace-1");
   * }
   * ```
   */
  readSession(partition: string): IWebViewSession;

  /**
   * Sets the user agent of pop-ups, which the engine keeps once for the whole app and not for each session.
   * The app's own windows and requests keep theirs.
   *
   * @param userAgent The user agent.
   * @example
   * ```ts
   * import type { IWebViewEngine } from "@noldova/desktop.electron";
   *
   * export function present(engine: IWebViewEngine, userAgent: string): void {
   *   engine.setFallbackUserAgent(userAgent);
   * }
   * ```
   */
  setFallbackUserAgent(userAgent: string): void;

  /**
   * Finds the page of a `<webview>` a window holds, for the window to attach it to one of its views.
   *
   * @param contentsId The id of the page's web contents, which the `<webview>` element reports once attached.
   * @returns The page with the id of the window that holds it and the partition of its profile, or null when no live `<webview>` page has that id.
   * @example
   * ```ts
   * import type { IWebViewEngine } from "@noldova/desktop.electron";
   *
   * export function isHeldBy(engine: IWebViewEngine, contentsId: number, windowId: number): boolean {
   *   return engine.findGuest(contentsId)?.hostId === windowId;
   * }
   * ```
   */
  findGuest(contentsId: number): IWebViewGuest | null;

  /**
   * Judges every `<webview>` before it attaches: a page's own is refused, and a window's only when its partition is one the window may use; an allowed one starts at `about:blank`, whatever address the element carries, such as the page's own once the element moves in the window, unless `claim` takes it, and runs sandboxed and context-isolated, without a preload, Node.js or nested views.
   * A claimed one loads no page, so the view it replaces can restore its history in it, and `attached` gets its page once it attaches.
   *
   * @param isAllowed Says whether a window may use a partition.
   * @param log Writes a line to the main process's log for each refused `<webview>`.
   * @param claim Says whether the view of the window with that partition that the allowed `<webview>` names, by `noldovaView=view:<view>` as its whole `webpreferences` attribute, takes it to restore its page in; it isn't asked for a `<webview>` that names no view, and none does when omitted.
   * @param attached Gets the page of each allowed `<webview>` of a window as it attaches, right after `claim` judged it.
   * @param startsSound Says, right after `claim`, whether the page of the view that the allowed `<webview>` names may start its sound by itself; it isn't asked for a `<webview>` that names no view, and none may when omitted.
   * @example
   * ```ts
   * import type { IWebViewEngine } from "@noldova/desktop.electron";
   *
   * export function allowOne(engine: IWebViewEngine, windowId: number): void {
   *   engine.watchAttach((window, partition) => window === windowId && partition === "persist:browser.workspace-1", console.log);
   * }
   * ```
   */
  watchAttach(isAllowed: (windowId: number, partition: string) => boolean, log: (text: string) => void,
    claim?: (windowId: number, partition: string, view: string) => boolean, attached?: (windowId: number, contents: IWebViewContents) => void,
    startsSound?: (windowId: number, partition: string, view: string) => boolean): void;

  /**
   * Asks the system for the camera or the microphone on the person's behalf, as macOS does once for each app.
   * An engine without it counts as one whose system never refuses.
   *
   * @param permission What the page asks for.
   * @returns A promise of whether the system lets the app use it.
   * @example
   * ```ts
   * import type { IWebViewEngine } from "@noldova/desktop.electron";
   * import { WebViewPermission } from "@noldova/desktop.protocol";
   *
   * export async function mayUseCamera(engine: IWebViewEngine): Promise<boolean> {
   *   return await engine.askSystemAsync?.(WebViewPermission.Camera) ?? true;
   * }
   * ```
   */
  askSystemAsync?(permission: WebViewPermission): Promise<boolean>;

  /**
   * What the engine knows of the system's other apps, for the links that open one.
   * With an engine that leaves it out, no page's link opens an app.
   */
  readonly apps?: IWebViewAppHost;

  /**
   * Reads whether the person's system lets a swipe with two fingers move between pages, as macOS' own setting says.
   * An engine without it counts as one whose system doesn't.
   *
   * @returns Whether such a swipe goes back or forward.
   * @example
   * ```ts
   * import type { IWebViewEngine } from "@noldova/desktop.electron";
   *
   * export function maySwipe(engine: IWebViewEngine): boolean {
   *   return engine.swipesHistory?.() === true;
   * }
   * ```
   */
  swipesHistory?(): boolean;

  /**
   * Tells what the person's fingers do as they scroll over the app with a trackpad, for as long as the app runs, so that a swipe between pages counts as they lift.
   * An engine without it, or one that can't hear them, tells nothing, and such a swipe counts once its scroll ends.
   *
   * @param hear Gets each phase as the system tells it, whichever window or view is under the pointer.
   * @param log Writes a line to the main process's log when the engine can't hear them.
   * @example
   * ```ts
   * import type { IWebViewEngine, ScrollPhase } from "@noldova/desktop.electron";
   *
   * export function follow(engine: IWebViewEngine, phases: ScrollPhase[]): void {
   *   engine.watchScrollPhases?.(t => phases.push(t), console.log);
   * }
   * ```
   */
  watchScrollPhases?(hear: (phase: ScrollPhase) => void, log: (text: string) => void): void;

  /**
   * Opens the developer tools of a `<webview>` page in a window of their own, hidden, which loads nothing but the tools.
   * An engine without it opens none.
   *
   * @param contentsId The id of the page's web contents.
   * @param options How the window opens.
   * @returns A promise of the window, or null when no live page has that id.
   * @example
   * ```ts
   * import type { IDeveloperToolsOptions, IWebViewEngine } from "@noldova/desktop.electron";
   *
   * export async function showTools(engine: IWebViewEngine, contentsId: number, options: IDeveloperToolsOptions): Promise<void> {
   *   const tools = await engine.openDeveloperToolsAsync?.(contentsId, options);
   *   tools?.show();
   * }
   * ```
   */
  openDeveloperToolsAsync?(contentsId: number, options: IDeveloperToolsOptions): Promise<IDeveloperToolsWindow | null>;

  /**
   * Reads a clock that only moves forward, for how long ago a view last had the person's input.
   *
   * @returns The time in milliseconds since a fixed point.
   * @example
   * ```ts
   * import type { IWebViewEngine } from "@noldova/desktop.electron";
   *
   * export function since(engine: IWebViewEngine, start: number): number {
   *   return engine.now() - start;
   * }
   * ```
   */
  now(): number;

  /**
   * Waits on the same clock, for how long a view's call or search may take.
   *
   * @param milliseconds How long to wait.
   * @param signal Ends the wait early.
   * @returns A promise that resolves once the time has passed, and rejects when the signal aborts first.
   * @example
   * ```ts
   * import type { IWebViewEngine } from "@noldova/desktop.electron";
   *
   * export function waitASecondAsync(engine: IWebViewEngine, signal: AbortSignal): Promise<void> {
   *   return engine.waitAsync(1000, signal);
   * }
   * ```
   */
  waitAsync(milliseconds: number, signal: AbortSignal): Promise<void>;
}

/**
 * A script a page's isolated world runs, as Electron's `executeJavaScriptInIsolatedWorld` takes it.
 */
export interface IIsolatedScript {
  /**
   * The script's source.
   */
  readonly code: string;
}

/**
 * How `findInPage` searches, as Electron's `findInPage` takes it.
 */
export interface IFindInPageOptions {
  /**
   * Whether it searches forward.
   */
  readonly forward: boolean;

  /**
   * Whether it goes on with the current search, or starts a new one when `false`.
   */
  readonly findNext: boolean;

  /**
   * Whether capitals and small letters differ.
   */
  readonly matchCase: boolean;
}

/**
 * A search's result, as Electron's `found-in-page` event carries it.
 */
export interface IFoundInPageResult {
  /**
   * The id `findInPage` returned for the search.
   */
  readonly requestId: number;

  /**
   * The position of the active match, from 1.
   */
  readonly activeMatchOrdinal: number;

  /**
   * How many matches the page has.
   */
  readonly matches: number;

  /**
   * Whether this is the search's last update.
   */
  readonly finalUpdate: boolean;
}

/**
 * A request for credentials, as Electron's `login` event carries it.
 */
export interface ILoginDetails {
  /**
   * The address that asks for them.
   */
  readonly url: string;

  /**
   * Whether the request is for the view's page itself.
   */
  readonly isMainFrame?: boolean;

  /**
   * Whether the request is for a page, the view's own or a frame's.
   */
  readonly isRequestForNavigation?: boolean;

  /**
   * Whether no name and password was sent for this request before.
   */
  readonly firstAuthAttempt?: boolean;
}

/**
 * A page's request for a new window, as Electron's window open handler receives it.
 */
export interface IWindowOpenDetails {
  /**
   * The address the page asked to open, resolved against the page, without the user name and password that `loginUrl` holds.
   */
  readonly url: string;

  /**
   * The whole address, only when a user name or a password was taken out of `url`; no module gets it.
   */
  readonly loginUrl?: string;

  /**
   * The referrer the engine would send with it; its address is empty when the page sends none.
   */
  readonly referrer: { readonly url: string };

  /**
   * How the engine would open it: `default`, `foreground-tab`, `background-tab`, `new-window` or `other`.
   * Electron always gives it; without it, the request's event carries none.
   */
  readonly disposition?: string;

  /**
   * The window features the page asked for, such as `popup` or `noopener`, comma separated, as Electron gives them.
   */
  readonly features?: string;

  /**
   * The form the page sends to the address, or null or absent when it sends none.
   */
  readonly postBody?: IWindowOpenBody | null;
}

/**
 * The body of a form that a page sends into a new window, as Electron's window open handler receives it.
 */
export interface IWindowOpenBody {
  /**
   * The body's content type, such as `application/x-www-form-urlencoded`.
   */
  readonly contentType: string;

  /**
   * What separates the parts of a `multipart/form-data` body.
   */
  readonly boundary?: string;

  /**
   * The body's parts: `rawData` with its bytes, or a file or blob without them.
   */
  readonly data: readonly { readonly type: string; readonly bytes?: Uint8Array }[];
}

/**
 * A form that a page sends to an address on this computer or its network, kept until the view that opens the address sends it.
 */
export declare class WebViewSentForm {
  /**
   * The address the form goes to.
   */
  public readonly address: string;

  /**
   * The body's content type, with its boundary when it has one.
   */
  public readonly contentType: string;

  /**
   * The body's parts, in their order.
   */
  public readonly body: readonly Uint8Array[];

  /**
   * Initializes a new instance of the {@link WebViewSentForm} class.
   *
   * @param address The address the form goes to.
   * @param contentType The body's content type, with its boundary when it has one.
   * @param body The body's parts, in their order.
   * @example
   * ```ts
   * import { WebViewSentForm } from "@noldova/desktop.electron";
   *
   * export const form: WebViewSentForm = new WebViewSentForm("http://127.0.0.1:1455/", "application/x-www-form-urlencoded", [new TextEncoder().encode("code=1")]);
   * ```
   */
  public constructor(address: string, contentType: string, body: readonly Uint8Array[]);
}

/**
 * A cookie of a session, without its value.
 */
export interface IWebViewCookie {
  /**
   * The cookie's name; empty when it has none.
   */
  readonly name: string;

  /**
   * To which requests of other sites the cookie goes, as Electron names it: `strict`, `lax`, `unspecified` or `no_restriction`.
   */
  readonly sameSite: string;
}

/**
 * A small window the host opened for a page's popup request, which keeps its tie to the page that asked.
 */
export interface IPopUpWindow {
  /**
   * The pop-up's page.
   */
  readonly contents: IWebViewContents;

  /**
   * The origin of the empty document the pop-up opened with, which is its opener's, or null when it has none of its own.
   */
  readonly openerOrigin: string | null;

  /**
   * Shows the origin of the pop-up's document in its title bar, outside the page's reach.
   */
  showOrigin(hint?: string): void;

  /**
   * Shows the system's message box on the pop-up.
   *
   * @param options The box's text and buttons.
   * @returns The button the person pressed, and whether they checked its checkbox.
   * @example
   * ```ts
   * import type { IPopUpWindow } from "@noldova/desktop.electron";
   *
   * export async function confirmAsync(window: IPopUpWindow): Promise<boolean> {
   *   return (await window.askAsync({ message: "Go on?", buttons: ["OK", "Cancel"], cancelId: 1 })).response === 0;
   * }
   * ```
   */
  askAsync(options: MessageBoxOptions): Promise<MessageBoxReturnValue>;

  /**
   * Closes the pop-up.
   */
  close(): void;

  /**
   * Whether the pop-up is closed and gone.
   */
  isDestroyed(): boolean;

  /**
   * Whether the pop-up is the window the person types in.
   */
  isFocused(): boolean;

  /**
   * Listens for the pop-up to close or to gain focus.
   *
   * @param event `closed`, or `focus`.
   * @param listener Runs once when the pop-up closes, or each time it gains focus.
   */
  on(event: "closed" | "focus", listener: () => void): unknown;
}

/**
 * The host's answer to a page's request for a new window: refused, or a pop-up window the host prepares before it loads anything.
 */
export declare class WindowOpenAnswer {
  /**
   * The answer that refuses the window.
   */
  public static readonly denied: WindowOpenAnswer;

  /**
   * Prepares the pop-up the engine opens, before its page loads anything, or `null` when the window is refused.
   */
  public readonly open: ((window: IPopUpWindow) => void) | null;

  /**
   * Creates the answer.
   *
   * @param open Prepares the pop-up, or `null` to refuse the window.
   * @example
   * ```ts
   * import { WindowOpenAnswer, type IPopUpWindow } from "@noldova/desktop.electron";
   *
   * export const answer: WindowOpenAnswer = new WindowOpenAnswer((window: IPopUpWindow) => window.showOrigin());
   * ```
   */
  public constructor(open: ((window: IPopUpWindow) => void) | null);

  /**
   * Whether the engine opens the window.
   */
  public get isAllowed(): boolean;
}

/**
 * An input event that reached a web view's page, as Electron's `input-event` reports it.
 */
export interface IWebViewInputEvent {
  /**
   * The event's type, such as `rawKeyDown`, `mouseDown` or `touchStart`.
   */
  readonly type: string;

  /**
   * A key event's key, as the DOM's `KeyboardEvent.key` names it, such as `a`, `Escape` or `Shift`; other events have none.
   */
  readonly key?: string;

  /**
   * A mouse event's distance from the left edge of the screen, in pixels, the same whichever of the page's frames the pointer is over; other events have none.
   */
  readonly globalX?: number;

  /**
   * A mouse event's distance from the top of the screen, in pixels, the same whichever of the page's frames the pointer is over; other events have none.
   */
  readonly globalY?: number;
}

/**
 * A mouse event on its way to a web view's page, as Electron's `before-mouse-event` reports it.
 */
export interface IWebViewPointerEvent extends IWebViewInputEvent {
  /**
   * The pointer's horizontal position in the view, in device-independent pixels whatever the page's zoom.
   */
  readonly x: number;

  /**
   * The pointer's vertical position in the view, in device-independent pixels whatever the page's zoom.
   */
  readonly y: number;

  /**
   * The button that went down or came up, or that a moving pointer holds, such as `left`; `none` for a move without one.
   */
  readonly button?: string;

  /**
   * The number of presses in a row the button makes, 1 for a single click and 2 for a double click; 0 for a move.
   */
  readonly clickCount?: number;

  /**
   * The keys held during the event, such as `control`; a mouse event may leave them out.
   */
  readonly modifiers?: readonly string[];
}

/**
 * A key event sent straight to a web view's page, as Electron's `sendInputEvent` takes it.
 */
export interface IWebViewKeyEvent {
  /**
   * The event's type: a key going down, the character it types, or the key coming up.
   */
  readonly type: "keyDown" | "char" | "keyUp";

  /**
   * The key as an accelerator key code, such as `a`, `Enter` or `Left`, or the character a `char` event types.
   */
  readonly keyCode: string;

  /**
   * The keys held with it and its flags, such as `shift`, `control` or `isautorepeat`, as Electron names them.
   */
  readonly modifiers: readonly NonNullable<KeyboardInputEvent["modifiers"]>[number][];
}

/**
 * A mouse button event sent straight to a web view's page, as Electron's `sendInputEvent` takes it.
 */
export interface IWebViewMouseEvent {
  /**
   * The event's type: a button going down or coming up, or the pointer moving.
   */
  readonly type: "mouseDown" | "mouseUp" | "mouseMove";

  /**
   * The distance in pixels from the page's left edge.
   */
  readonly x: number;

  /**
   * The distance in pixels from the page's top edge.
   */
  readonly y: number;

  /**
   * The distance in pixels from the screen's left edge, 0 for the page when left out.
   */
  readonly globalX?: number;

  /**
   * The distance in pixels from the screen's top edge, 0 for the page when left out.
   */
  readonly globalY?: number;

  /**
   * The button: `left`, `middle` or `right`.
   */
  readonly button: NonNullable<MouseInputEvent["button"]>;

  /**
   * The number of presses in a row the button makes, 1 for a single click and 2 for a double click.
   */
  readonly clickCount: number;

  /**
   * The keys held with it, such as `shift` or `control`, as Electron names them.
   */
  readonly modifiers: readonly NonNullable<MouseInputEvent["modifiers"]>[number][];
}

/**
 * A page in a `<webview>` page's history.
 */
export interface IWebViewHistoryEntry extends NavigationEntry {
  /**
   * The saved page record that the main process keeps with this entry in a protected session.
   */
  readonly savedPage?: JsonObject;

  /**
   * Whether another site led the view to this address on this computer or its network, so a return to it counts as that site's request. Absent
   * for every other entry.
   */
  readonly isLed?: boolean;
}

/**
 * A page's history, as a `<webview>` page restores it on a page that hasn't loaded yet: each entry's address, title and Chromium page state, with its form values and scroll position.
 */
export declare class WebViewHistory {
  /**
   * The entries, oldest first, copied from those the history was given.
   */
  public readonly entries: readonly IWebViewHistoryEntry[];
  /**
   * The current entry's index.
   */
  public readonly index: number;

  /**
   * Creates the history.
   *
   * @param entries The entries, oldest first; the history keeps its own copy.
   * @param index The current entry's index.
   * @example
   * ```ts
   * import { WebViewHistory } from "@noldova/desktop.electron";
   *
   * export const history: WebViewHistory = new WebViewHistory([{ url: "https://example.com/", title: "Example" }], 0);
   * ```
   */
  public constructor(entries: readonly IWebViewHistoryEntry[], index: number);

  /**
   * The current entry's address, or `null` when the index is outside the entries.
   */
  public get currentUrl(): string | null;
}

/**
 * A `<webview>` page a window holds, as the engine finds it.
 */
export interface IWebViewGuest {
  /**
   * The page.
   */
  readonly contents: IWebViewContents;

  /**
   * The id of the window's web contents that holds the `<webview>`, or null when none does.
   */
  readonly hostId: number | null;

  /**
   * The partition of the page's profile, or null when its session is none the engine read.
   */
  readonly partition: string | null;
}

/**
 * The frame that wrote to a web view's console, as Electron's `WebFrameMain` gives it.
 */
export interface IWebViewConsoleFrame {
  /**
   * The frame's origin, such as `https://example.com`, or `null` as text for one without its own.
   */
  readonly origin: string;
}

/**
 * A line a web view's page wrote to its console, as Electron's event gives it.
 */
export interface IWebViewConsoleMessage {
  /**
   * The line's text.
   */
  readonly message: string;

  /**
   * The frame that wrote it, or null when it has gone.
   */
  readonly frame: IWebViewConsoleFrame | null;
}

/**
 * A web view's page, as Electron's `WebContents` provides it.
 */
export interface IWebViewContents {
  /**
   * The page's web contents id, which its requests name.
   */
  readonly id: number;

  /**
   * The page's debugger, which the relay sends its calls through.
   */
  readonly debugger: IWebViewDebugger;

  /**
   * Starts loading an address.
   *
   * @param url The address.
   * @param form A form to send to the address, when the load sends one.
   * @returns A promise that settles when the load ends; a failed load also reports `did-fail-load`.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function load(contents: IWebViewContents): void {
   *   void contents.loadURL("https://example.com/").catch(() => undefined);
   * }
   * ```
   */
  loadURL(url: string, form?: WebViewSentForm | null): Promise<void>;

  /**
   * Starts the process of a page that has loaded nothing, so the page's debugger answers before its first load.
   * The page keeps its empty address and gets no history entry, so a kept history can still be restored into it.
   *
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function prepare(contents: IWebViewContents): void {
   *   contents.startProcess();
   * }
   * ```
   */
  startProcess(): void;

  /**
   * Reads the page's address.
   *
   * @returns The address, or empty text before anything loads.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function address(contents: IWebViewContents): string {
   *   return contents.getURL();
   * }
   * ```
   */
  getURL(): string;

  /**
   * Reads the page's title.
   *
   * @returns The title.
   */
  getTitle(): string;

  /**
   * Whether the page is loading.
   *
   * @returns True while it loads.
   */
  isLoading(): boolean;

  /**
   * Whether a load is replacing the page; a move within the page and a frame that loads don't count.
   *
   * @returns True until the new page has loaded, or the load has ended without one.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function isLeaving(contents: IWebViewContents): boolean {
   *   return contents.isLoadingMainFrame();
   * }
   * ```
   */
  isLoadingMainFrame(): boolean;

  /**
   * Whether the page has ended.
   *
   * @returns True once it ended.
   */
  isDestroyed(): boolean;

  /**
   * Whether the page plays sound now.
   *
   * @returns True while it plays.
   */
  isCurrentlyAudible(): boolean;

  /**
   * Whether the page's developer tools are open.
   *
   * @returns True while they are open.
   */
  isDevToolsOpened(): boolean;

  /**
   * Ends the page, after its `beforeunload` has run in every frame, without a question to the person. It asks by leaving for `about:blank`,
   * since the engine's own close of an embedded page ends one that refuses too. A page that refuses to be left stays and raises
   * `will-prevent-unload`; otherwise `destroyed` follows.
   *
   * @returns False when the page stays, true when it ends.
   *
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export async function endAsync(contents: IWebViewContents): Promise<string> {
   *   return await contents.closeUnlessRefusedAsync() ? "ended" : "stays";
   * }
   * ```
   */
  closeUnlessRefusedAsync(): Promise<boolean>;

  /**
   * Whether the history has an entry before the current one.
   *
   * @returns True when it has.
   */
  canGoBack(): boolean;

  /**
   * Whether the history has an entry after the current one.
   *
   * @returns True when it has.
   */
  canGoForward(): boolean;

  /**
   * Reads the address of a history entry, so the origin check can judge it before the page moves there.
   *
   * @param offset How far back, negative, or forward, positive, the entry is from the current one.
   * @returns The entry's address, or null when there is none.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function previous(contents: IWebViewContents): string | null {
   *   return contents.readHistoryEntry(-1);
   * }
   * ```
   */
  readHistoryEntry(offset: number): string | null;

  /**
   * Takes an entry out of the history, so the page never moves there; the current one stays.
   *
   * @param offset How far back, negative, or forward, positive, the entry is from the current one.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function forgetPrevious(contents: IWebViewContents): void {
   *   contents.removeHistoryEntry(-1);
   * }
   * ```
   */
  removeHistoryEntry(offset: number): void;

  /**
   * Reads the id that a frame of the page keeps while it exists, which its requests and navigations carry.
   *
   * @param processId The id of the frame's process.
   * @param routingId The frame's id in that process.
   * @returns The frame's id, or null when the page has no such frame now.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function isFrameOf(contents: IWebViewContents, processId: number, routingId: number): boolean {
   *   return contents.readFrameId(processId, routingId) !== null;
   * }
   * ```
   */
  readFrameId(processId: number, routingId: number): number | null;

  /**
   * Reads the ids of the frames the page has now, its main frame's among them.
   *
   * @returns The ids, each the one `readFrameId` gives for its frame.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function hasFrame(contents: IWebViewContents, frame: number): boolean {
   *   return contents.readFrameIds().includes(frame);
   * }
   * ```
   */
  readFrameIds(): readonly number[];

  /**
   * Reads the origins of the documents the page's frames show now, its main frame's among them.
   * A frame that crashed, or whose page did, shows none.
   *
   * @returns The origins, `"null"` for a document without an origin of its own.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function shows(contents: IWebViewContents, origin: string): boolean {
   *   return contents.readFrameOrigins().includes(origin);
   * }
   * ```
   */
  readFrameOrigins(): readonly string[];

  /**
   * Reads the page's history with each entry's page state, as Chromium last stored it, for a page that replaces this one to restore.
   *
   * @returns The entries and the current one's index.
   * @example
   * ```ts
   * import type { IWebViewContents, WebViewHistory } from "@noldova/desktop.electron";
   *
   * export function keep(contents: IWebViewContents): WebViewHistory {
   *   return contents.readHistory();
   * }
   * ```
   */
  readHistory(): WebViewHistory;

  /**
   * Restores a history another page read and loads its current entry, with the entry's form values and scroll position; the page must not have loaded any page before.
   *
   * @param history The history to restore.
   * @returns A promise that settles once the entry has loaded, and rejects when it fails to load.
   * @example
   * ```ts
   * import type { IWebViewContents, WebViewHistory } from "@noldova/desktop.electron";
   *
   * export async function resume(contents: IWebViewContents, history: WebViewHistory): Promise<void> {
   *   await contents.restoreHistoryAsync(history);
   * }
   * ```
   */
  restoreHistoryAsync(history: WebViewHistory): Promise<void>;

  /**
   * Moves back one entry in the history.
   */
  goBack(): void;

  /**
   * Moves forward one entry in the history.
   */
  goForward(): void;

  /**
   * Loads the current page again.
   */
  reload(): void;

  /**
   * Stops loading.
   */
  stop(): void;

  /**
   * Takes over the boxes the page's `alert()`, `confirm()` and `prompt()` show, in place of the engine's own. The page waits until its box is answered.
   *
   * @param run Receives each box and its answer, which is called once with whether the person accepted it and the text they gave.
   * @param cancel Called when the page that waits for a box goes away.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function refuseBoxes(contents: IWebViewContents): void {
   *   contents.takeDialogs((_request, answer) => answer(false, ""), () => undefined);
   * }
   * ```
   */
  takeDialogs(run: (request: IWebViewBoxRequest, answer: (isAccepted: boolean, text: string) => void) => void, cancel: () => void): void;

  /**
   * Whether another page of the app has a frame in this page's process, so ending the process would end that page too; for one page, whether that page itself runs in this page's process.
   *
   * @param other The web contents' id of the one page to ask about; any other page when left out.
   * @returns True when another page has, or when the one page runs there.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function isAlone(contents: IWebViewContents): boolean {
   *   return !contents.sharesProcess();
   * }
   * ```
   */
  sharesProcess(other?: number): boolean;

  /**
   * Ends the page's process at once, which lets a page that no longer responds load again.
   *
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function end(contents: IWebViewContents): void {
   *   if (!contents.sharesProcess())
   *     contents.endProcess();
   * }
   * ```
   */
  endProcess(): void;

  /**
   * Answers the page's requests for a new window.
   *
   * @param handler Receives each request's address, referrer, disposition and features, and answers it.
   * @example
   * ```ts
   * import { WindowOpenAnswer, type IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function refuseWindows(contents: IWebViewContents): void {
   *   contents.setWindowOpenHandler(() => WindowOpenAnswer.denied);
   * }
   * ```
   */
  setWindowOpenHandler(handler: (details: IWindowOpenDetails) => WindowOpenAnswer): void;

  /**
   * Sets which routes real-time media may take.
   *
   * @param policy `disable_non_proxied_udp`, which keeps it to proxied routes.
   */
  setWebRTCIPHandlingPolicy(policy: "disable_non_proxied_udp"): void;

  /**
   * Reads the page's zoom, which a navigation that starts a new page process may lose.
   *
   * @returns The zoom as a factor, 1 for 100%.
   */
  getZoomFactor(): number;

  /**
   * Sets the page's zoom, which the view keeps across its navigations and shares with no other view.
   *
   * @param factor The zoom as a factor, 1 for 100%.
   */
  setZoomFactor(factor: number): void;

  /**
   * Silences the page, or lets its sound be heard again; the host keeps a page silent until the person has pressed or typed something on its site in the view.
   *
   * @param isMuted Whether the page is silent.
   */
  setAudioMuted(isMuted: boolean): void;

  /**
   * Starts a search of the page's text, or steps through the matches of the running one; the result comes in `found-in-page` events.
   *
   * @param text The text to find, never empty.
   * @param options `forward` for the direction, `findNext` to start a new search and `matchCase` to tell capitals apart.
   * @returns The request's id, which its `found-in-page` events carry.
   */
  findInPage(text: string, options: IFindInPageOptions): number;

  /**
   * Ends the running search.
   *
   * @param action `clearSelection`, which clears the search's highlights.
   */
  stopFindInPage(action: "clearSelection"): void;

  /**
   * Sends a key event straight to the page, whichever page has the keyboard focus.
   *
   * @param event The event, with its key as an accelerator key code.
   */
  sendInputEvent(event: IWebViewKeyEvent): void;

  /**
   * Lets two fingers on a trackpad magnify the page, and keeps the window around it as it is.
   *
   * @param maximum The most the page grows; it never gets smaller than its normal size.
   */
  allowMagnify(maximum: number): void;

  /**
   * Sends a mouse button event straight to the page, at a point in the page, without hit-testing the window above it.
   *
   * @param event The event, at the page's own coordinates.
   * @param scale How far two fingers have magnified the page; 1, for not at all, by default.
   * @returns Whether the page's answer to the event was waited for, so it doesn't come any more.
   */
  sendMouseEvent(event: IWebViewMouseEvent, scale?: number): Promise<boolean>;

  /**
   * Reads the origin the engine gave the view's page, which a page's address alone doesn't tell.
   *
   * @returns The origin, or `null` as a text for a page without a site of its own, such as a sandboxed one.
   */
  readOrigin(): string;

  /**
   * Whether the keyboard's focus is still on the window's own page rather than in a frame of a view, as the engine
   * leaves it on macOS after a press sent with `sendMouseEvent`.
   *
   * @returns `true` while the window's focused frame is its own main frame; `false` when the focus is in a view's frame,
   * on no frame, or the page belongs to no window.
   */
  isKeyboardOnHost(): boolean;

  /**
   * Reads the view's frame the keyboard's focus is in, the only one an edit such as `paste` may reach.
   *
   * @returns The frame, the page's own or one inside it; `null` while the focus is outside the view.
   */
  readFocusedFrame(): IWebViewMenuFrame | null;

  /**
   * Whether the page's focused frame has a text field in focus: an editable element, a text-like input, a text area or a
   * select, so that a watched `Space` types there rather than starting a gesture.
   *
   * @returns A promise of `true` when it has one; `false` when no frame has focus or the frame holds none.
   */
  isEditableFocusedAsync(): Promise<boolean>;

  /**
   * Asks the page and its frames whether the mouse is over a link with this address, or the keyboard's focus is in one. The
   * frames give their own links and never hear the address.
   *
   * @param address The link's whole address.
   * @param isFocusCounted Whether a link with the keyboard's focus counts too, not only one under the mouse.
   * @param sessions The debugger sessions of the page's frames that run in another process.
   * @returns A promise of whether a frame has such a link now; a frame that can't answer counts as none.
   */
  hasLinkAsync(address: string, isFocusCounted: boolean, sessions: readonly string[]): Promise<boolean>;

  /**
   * Types text into the page's focused element, whichever page has the keyboard focus.
   *
   * @param text The text to type.
   * @returns A promise that settles once the page has taken the text.
   */
  insertText(text: string): Promise<void>;

  /**
   * Undoes the last edit of the focused field.
   */
  undo(): void;

  /**
   * Redoes the last edit undone.
   */
  redo(): void;

  /**
   * Cuts the selection of the focused field to the clipboard.
   */
  cut(): void;

  /**
   * Copies the selection to the clipboard.
   */
  copy(): void;

  /**
   * Pastes the clipboard into the focused field.
   */
  paste(): void;

  /**
   * Pastes the clipboard into the focused field as plain text.
   */
  pasteAndMatchStyle(): void;

  /**
   * Deletes the selection of the focused field.
   */
  delete(): void;

  /**
   * Selects everything in the focused field, or in the page.
   */
  selectAll(): void;

  /**
   * Replaces the misspelled word at the caret.
   *
   * @param text The replacement.
   */
  replaceMisspelling(text: string): void;

  /**
   * Copies the image at a point of the page to the clipboard.
   *
   * @param x The point's horizontal position, as a context menu's parameters give it.
   * @param y The point's vertical position.
   */
  copyImageAt(x: number, y: number): void;

  /**
   * Downloads an address in the page's session without leaving the page; the session then tells of a download.
   *
   * @param url The address.
   * @param referrer The address the request names as its source, or null for none.
   */
  downloadURL(url: string, referrer: string | null): void;

  /**
   * Adds styles to the page that it can't override or remove, until it navigates.
   *
   * @param styles The styles.
   * @returns A promise that settles once the page has them, and rejects when it can't take them.
   */
  insertUserStylesAsync(styles: string): Promise<void>;

  /**
   * Runs scripts in an isolated world of the page's main frame, which the page's own scripts can't reach.
   *
   * @param worldId The isolated world's id.
   * @param scripts The scripts to run, in order.
   * @returns A promise that settles with the last script's result once the page's renderer has run them.
   */
  executeJavaScriptInIsolatedWorld(worldId: number, scripts: IIsolatedScript[]): Promise<unknown>;

  /**
   * Runs a script in the main world of the page's current main frame at once, even while the page still loads, which
   * `executeJavaScriptInIsolatedWorld` waits for.
   *
   * @param code The script to run.
   * @returns A promise that settles with the script's result once the page's renderer has run it.
   */
  executeJavaScriptInMainFrame(code: string): Promise<unknown>;

  /**
   * Runs a script in the main world of the one frame inside the page's current main frame, at any depth, that has loaded the address.
   *
   * @param url The address the frame has loaded.
   * @param code The script to run.
   * @returns The script's result in that frame, or `null` when none or more than one of the frames has the address.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function frameTitleAsync(contents: IWebViewContents, url: string): Promise<unknown> {
   *   return contents.executeJavaScriptInFrame(url, "document.title");
   * }
   * ```
   */
  executeJavaScriptInFrame(url: string, code: string): Promise<unknown>;

  /**
   * Runs a script in the isolated world of the page's current main frame that has the name, through the protocol, at once, even while
   * the page still loads. The world with a name is the frame's same world each time, and the page's own scripts can't reach it.
   *
   * @param worldName The isolated world's name.
   * @param code The script to run.
   * @param isPress Whether the script runs as part of a press of the person's, for what the engine allows only then; `false` by default.
   * @returns A promise that settles with the script's result, by value, once the page's renderer has run it.
   */
  executeJavaScriptInNamedWorld(worldName: string, code: string, isPress?: boolean): Promise<unknown>;

  /**
   * Listens for the page going full screen, once the main process allowed its request, or leaving it.
   *
   * @param event The event's name.
   * @param listener Runs on each event.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function watchFullScreen(contents: IWebViewContents, entered: () => void): void {
   *   contents.on("enter-html-full-screen", entered);
   * }
   * ```
   */
  on(event: "enter-html-full-screen" | "leave-html-full-screen", listener: () => void): unknown;

  /**
   * Listens for a page that refuses to be left, with `beforeunload`; the page stays unless the listener prevents the event.
   *
   * @param event The event's name.
   * @param listener Runs on each refusal.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function watchRefusals(contents: IWebViewContents, stays: () => void): void {
   *   contents.on("will-prevent-unload", stays);
   * }
   * ```
   */
  on(event: "will-prevent-unload", listener: (event: IPreventableEvent) => void): unknown;

  /**
   * Listens for a frame about to navigate, which the listener may cancel.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable navigation, with its address and whether the page's own frame navigates.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function stayOnOrigin(contents: IWebViewContents, origin: string): void {
   *   contents.on("will-frame-navigate", t => {
   *     if (t.isMainFrame && URL.parse(t.url)?.origin !== origin)
   *       t.preventDefault();
   *   });
   * }
   * ```
   */
  on(event: "will-frame-navigate", listener: (navigation: IFrameNavigation) => void): unknown;

  /**
   * Listens for a navigation starting in the page or in one of its frames, including one the engine refuses itself before any check, such as the page's own `about:srcdoc`.
   *
   * @param event The event's name.
   * @param listener Receives the navigation, which says whether the page itself starts it.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function count(contents: IWebViewContents, starts: { count: number }): void {
   *   contents.on("did-start-navigation", t => {
   *     if (t.isMainFrame)
   *       starts.count++;
   *   });
   * }
   * ```
   */
  on(event: "did-start-navigation" | "did-redirect-navigation", listener: (navigation: IWindowNavigation) => void): unknown;

  /**
   * Hears when the page's sound starts or ends, its frames' included.
   *
   * @param event The event.
   * @param listener Hears each start and end; `isCurrentlyAudible` then says which.
   * @returns The web contents.
   *
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function follow(contents: IWebViewContents, sound: { isOn: boolean }): void {
   *   contents.on("audio-state-changed", () => {
   *     sound.isOn = contents.isCurrentlyAudible();
   *   });
   * }
   * ```
   */
  on(event: "audio-state-changed", listener: () => void): unknown;

  /**
   * Listens for a webview being attached to the page, which the listener may cancel.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "will-attach-webview", listener: (event: IPreventableEvent) => void): unknown;

  /**
   * Listens for a key the person presses or releases in the page, before the page gets it; cancelling the event keeps it from the page.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event and the key.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "before-input-event", listener: (event: IPreventableEvent, input: IWebViewInput) => void): unknown;

  /**
   * Listens for a frame whose document has loaded, with everything in it.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event, whether it is the page's own frame, and the ids of the frame's process and of the frame in it.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "did-frame-finish-load", listener: (event: unknown, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;

  /**
   * Listens for a navigation of the page or one of its frames to another document, once it has happened.
   *
   * @param event The event's name.
   * @param listener Receives the address, the response's code and status, whether the page's own frame navigated, and the ids of the frame's process and of the frame in it.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "did-frame-navigate", listener: (event: unknown, url: string, code: number, status: string, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;

  /**
   * Listens for a navigation of the page or one of its frames within its document.
   *
   * @param event The event's name.
   * @param listener Receives the address, whether the page's own frame navigated, and the ids of the frame's process and of the frame in it.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "did-navigate-in-page", listener: (event: unknown, url: string, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;

  /**
   * Listens for a change of the page's loading, address or title, or for the contents being destroyed.
   *
   * @param event The event's name.
   * @param listener Called on each change, and once when the contents are destroyed.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "did-start-loading" | "did-stop-loading" | "dom-ready" | "did-navigate" | "did-navigate-in-page" | "page-title-updated" | "destroyed" | "blur", listener: () => void): unknown;

  /**
   * Listens for a new document in the page's main frame.
   *
   * @param event The event's name.
   * @param listener Called with the event and the address of the new document, which an engine may leave out; the host then reads the page's address.
   * @returns Whatever the contents returns, such as itself.
   * @example
   * ```ts
   * import type { IWebViewContents } from "@noldova/desktop.electron";
   *
   * export function followPage(contents: IWebViewContents, report: (url: string) => void): void {
   *   contents.on("did-navigate", (_event, url) => report(url ?? contents.getURL()));
   * }
   * ```
   */
  on(event: "did-navigate", listener: (event: unknown, url?: string) => void): unknown;

  /**
   * Listens for a load that failed.
   *
   * @param event The event's name.
   * @param listener Receives the engine's code, its description, the address, whether the page's own frame failed, and the ids of the frame's process and of the frame in it.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "did-fail-load", listener: (event: unknown, code: number, description: string, url: string, isMainFrame: boolean, processId: number, routingId: number) => void): unknown;

  /**
   * Listens for the page's renderer process having gone.
   *
   * @param event The event's name.
   * @param listener Receives why it went.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "render-process-gone", listener: (event: unknown, details: RenderProcessGoneDetails) => void): unknown;

  /**
   * Listens for a certificate the engine doesn't trust, which the listener answers.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event, the address, the error, the certificate, the callback that answers whether to trust it, and
   * whether the request is for the page itself; without that it counts as another request, which can't bring up the choice to open it.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "certificate-error", listener: (event: IPreventableEvent, url: string, error: string, certificate: unknown, callback: (isTrusted: boolean) => void, isMainFrame?: boolean) => void): unknown;

  /**
   * Listens for a site asking for a client certificate, which the listener answers.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event, the address, the certificates and the callback that answers with none.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "select-client-certificate", listener: (event: IPreventableEvent, url: string, list: unknown, callback: () => void) => void): unknown;

  /**
   * Listens for each input event that reaches the page, the person's and the debugger's alike.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event and the input event.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "input-event", listener: (event: unknown, input: IWebViewInputEvent) => void): unknown;

  /**
   * Listens for each mouse event before the engine sends it to the page's main frame or any of its frames, the person's and the debugger's alike.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event, which keeps the mouse event from the page when prevented, and the mouse event.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "before-mouse-event", listener: (event: IPreventableEvent, input: IWebViewPointerEvent) => void): unknown;

  /**
   * Listens for a site or a proxy asking for credentials, which the listener answers.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event, the request, what asks and the callback that answers with none.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "login", listener: (event: IPreventableEvent, details: ILoginDetails, info: unknown, callback: (name?: string, password?: string) => void) => void): unknown;

  /**
   * Listens for a search's result.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event and the result: its request's id, the active match, the number of matches and whether it is the last update.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "found-in-page", listener: (event: unknown, result: IFoundInPageResult) => void): unknown;

  /**
   * Listens for the person turning the mouse wheel to zoom the page, which the engine leaves to the listener.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event and the direction, `in` or `out`.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "zoom-changed", listener: (event: unknown, direction: string) => void): unknown;

  /**
   * Listens for the person asking for a context menu in the page, which the page did not take for a menu of its own.
   *
   * @param event The event's name.
   * @param listener Receives the event and what is under the menu.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "context-menu", listener: (event: unknown, params: IWebViewMenuParams) => void): unknown;

  /**
   * Listens for lines in the console of the page and its frames, from their own scripts and the host's.
   *
   * @param event The event's name.
   * @param listener Receives each line.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "console-message", listener: (event: IWebViewConsoleMessage) => void): unknown;

  /**
   * Listens for the page naming its icons, after a navigation or when it changes them.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event and the icons' addresses, in the page's order.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "page-favicon-updated", listener: (event: unknown, favicons: string[]) => void): unknown;

  /**
   * Listens for the address of the link under the mouse or with the keyboard's focus, in the page or one of its frames.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event and the link's address, empty once there is none.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "update-target-url", listener: (event: unknown, url: string) => void): unknown;

  /**
   * Stops listening for the address of the link under the mouse or with the keyboard's focus.
   *
   * @param event The event's name.
   * @param listener The listener that was given to `on`.
   * @returns Electron's own return value, which the main process does not use.
   */
  removeListener(event: "update-target-url", listener: (event: unknown, url: string) => void): unknown;
}

/**
 * A web view page's debugger, as Electron's `Debugger` provides it.
 */
export interface IWebViewDebugger {
  /**
   * Attaches to the page.
   *
   * @param protocolVersion The protocol version, such as `1.3`.
   * @throws Error synchronously when another debugger is attached.
   * @example
   * ```ts
   * import type { IWebViewDebugger } from "@noldova/desktop.electron";
   *
   * export function attach(debuggee: IWebViewDebugger): void {
   *   if (!debuggee.isAttached())
   *     debuggee.attach("1.3");
   * }
   * ```
   */
  attach(protocolVersion: string): void;

  /**
   * Whether the debugger is attached.
   *
   * @returns True while it is.
   */
  isAttached(): boolean;

  /**
   * Detaches from the page.
   */
  detach(): void;

  /**
   * Sends a call to the view's own page, or to one of its frames that runs in its own process.
   *
   * @param method The protocol method, such as `Page.captureScreenshot`.
   * @param params Its parameters.
   * @param sessionId The frame's session; left out, the call goes to the page. A module's calls never name one.
   * @returns The reply; a refused call rejects with the engine's message.
   * @example
   * ```ts
   * import type { IWebViewDebugger } from "@noldova/desktop.electron";
   *
   * export function captureAsync(debuggee: IWebViewDebugger): Promise<unknown> {
   *   return debuggee.sendCommand("Page.captureScreenshot", { format: "png" });
   * }
   * ```
   */
  sendCommand(method: string, params: object, sessionId?: string): Promise<unknown>;

  /**
   * Listens for the page's protocol events.
   *
   * @param event The event's name.
   * @param listener Receives the method, its parameters and the session it came from, empty for the page's own.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "message", listener: (event: unknown, method: string, params: unknown, sessionId: string) => void): unknown;

  /**
   * Listens for the debugger detaching, such as when the page's renderer goes.
   *
   * @param event The event's name.
   * @param listener Receives why it detached.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "detach", listener: (event: unknown, reason: string) => void): unknown;
}

/**
 * One download of a web view's page, as Electron's `DownloadItem` provides it.
 */
export interface IWebViewDownloadItem {
  /**
   * Reads where it downloads from.
   *
   * @returns The address.
   */
  getURL(): string;

  /**
   * Reads each address it went through, from the first one asked for to where it downloads from.
   *
   * @returns The addresses.
   */
  getURLChain(): readonly string[];

  /**
   * Reads the file name the server or the page suggested.
   *
   * @returns The name.
   */
  getFilename(): string;

  /**
   * Reads its MIME type.
   *
   * @returns The type, empty when the server named none.
   */
  getMimeType(): string;

  /**
   * Reads how much arrived.
   *
   * @returns The bytes.
   */
  getReceivedBytes(): number;

  /**
   * Reads its size.
   *
   * @returns The bytes, 0 when the size isn't known.
   */
  getTotalBytes(): number;

  /**
   * Reads where it is saved.
   *
   * @returns The absolute path, empty until it is known.
   */
  getSavePath(): string;

  /**
   * Reads its state.
   *
   * @returns `progressing`, `completed`, `cancelled` or `interrupted`.
   */
  getState(): string;

  /**
   * Reads whether it is paused.
   *
   * @returns Whether it is.
   */
  isPaused(): boolean;

  /**
   * Reads whether it can resume.
   *
   * @returns Whether it can.
   */
  canResume(): boolean;

  /**
   * Saves it at a path without asking; it works only while the download starts.
   *
   * @param path The absolute path.
   */
  setSavePath(path: string): void;

  /**
   * Chooses what the save dialog, shown when no path is set, starts with.
   *
   * @param options The path the dialog suggests.
   */
  setSaveDialogOptions(options: { readonly defaultPath: string }): void;

  /**
   * Pauses it.
   */
  pause(): void;

  /**
   * Resumes it.
   */
  resume(): void;

  /**
   * Cancels it and removes its partial file.
   */
  cancel(): void;

  /**
   * Listens for its progress, a pause, or an interruption it can resume from.
   *
   * @param event The event's name.
   * @param listener Runs after each change.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "updated", listener: () => void): unknown;

  /**
   * Listens for its end: completed, cancelled, or interrupted for good. The item must not be used after it.
   *
   * @param event The event's name.
   * @param listener Runs once, at its end.
   * @returns Electron's own return value, which the main process does not use.
   */
  once(event: "done", listener: () => void): unknown;
}

/**
 * What becomes of a request before it goes out.
 */
export interface IWebViewRequestAnswer {
  /**
   * Whether the request is cancelled.
   */
  readonly cancel: boolean;

  /**
   * The address the request goes to instead, as if the server had redirected it there; left out, it goes to its own.
   */
  readonly redirectURL?: string;
}

/**
 * What becomes of a response before the page reads it.
 */
export interface IWebViewResponseAnswer {
  /**
   * Whether the response is cancelled.
   */
  readonly cancel: boolean;

  /**
   * All the headers the page gets in place of the server's; left out, it gets the server's.
   */
  readonly responseHeaders?: Record<string, string[]>;
}

/**
 * What becomes of a request whose headers are known.
 */
export interface IWebViewHeadersAnswer {
  /**
   * Whether the request is cancelled.
   */
  readonly cancel: boolean;

  /**
   * The headers the request goes out with, in place of its own; left out, its own stay.
   */
  readonly requestHeaders?: Record<string, string>;
}

/**
 * Which of a page's frames asks for a permission, as Electron describes it.
 */
export interface IWebViewPermissionRequest {
  /**
   * The address the frame that asks has loaded.
   */
  readonly requestingUrl: string;

  /**
   * Whether the page's own frame asks, rather than one of its frames.
   */
  readonly isMainFrame: boolean;

  /**
   * What a `media` request or check is for, `video` for the camera and `audio` for the microphone; absent for other permissions.
   */
  readonly mediaTypes?: readonly string[];

  /**
   * The address an `openExternal` request wants another app to open; absent for other permissions.
   */
  readonly externalURL?: string;
}

/**
 * The system's other apps, which a page's link can open.
 */
export interface IWebViewAppHost {
  /**
   * What tells this app from others: the file it runs from, and its desktop
   * entry on Linux. A link the system opens with one of them opens no app.
   */
  readonly programs: readonly string[];

  /**
   * Reads the name of the app the system opens an address with.
   *
   * @param address The address, of which only the scheme counts, such as `mailto://`.
   * @returns The app's name, or an empty text when the system knows none.
   * @example
   * ```ts
   * import type { IWebViewAppHost } from "@noldova/desktop.electron";
   *
   * export function hasMailApp(apps: IWebViewAppHost): boolean {
   *   return apps.readName("mailto://").length > 0;
   * }
   * ```
   */
  readName(address: string): string;

  /**
   * Reads where the app is that the system opens an address with, on macOS and
   * Windows. Linux is never asked, since the name there is the app's desktop
   * entry.
   *
   * @param address The address, of which only the scheme counts, such as `mailto://`.
   * @returns A promise of the app's place; it may be empty, or reject, when the
   * system doesn't say.
   * @example
   * ```ts
   * import type { IWebViewAppHost } from "@noldova/desktop.electron";
   *
   * export async function isInstalledAt(apps: IWebViewAppHost, place: string): Promise<boolean> {
   *   return await apps.readPathAsync("mailto://") === place;
   * }
   * ```
   */
  readPathAsync(address: string): Promise<string>;

  /**
   * Reads whether the system opens a scheme's addresses with this app itself.
   *
   * @param scheme The scheme without its colon, such as `mailto`.
   * @returns Whether it does.
   * @example
   * ```ts
   * import type { IWebViewAppHost } from "@noldova/desktop.electron";
   *
   * export function isMailApp(apps: IWebViewAppHost): boolean {
   *   return apps.isOwn("mailto");
   * }
   * ```
   */
  isOwn(scheme: string): boolean;

  /**
   * Has the system open an address with its app.
   *
   * @param address The whole address.
   * @returns A promise that settles once the system took it, and rejects when it did not.
   * @example
   * ```ts
   * import type { IWebViewAppHost } from "@noldova/desktop.electron";
   *
   * export function callAsync(apps: IWebViewAppHost): Promise<void> {
   *   return apps.openAsync("tel:+15550100");
   * }
   * ```
   */
  openAsync(address: string): Promise<void>;
}

/**
 * Reads what the sites of a web view profile store, through the engine's developer tools protocol on a page that no window shows.
 * The page takes a site's address without asking the network for anything and runs no script.
 */
export interface IWebViewStorageReader {
  /**
   * The id of the page's web contents, or null while none is open. The host lets that page load only the empty document with which it takes a site's address.
   */
  readonly contentsId: number | null;

  /**
   * Reads the hosts that cookies of the session belong to.
   *
   * @returns The hosts, one per cookie, as the engine writes a cookie's domain, so with a leading dot when the cookie also goes to the hosts under it.
   * @example
   * ```ts
   * import type { IWebViewStorageReader } from "@noldova/desktop.electron";
   *
   * export async function hasCookiesAsync(reader: IWebViewStorageReader): Promise<boolean> {
   *   return (await reader.readCookieHostsAsync()).length > 0;
   * }
   * ```
   */
  readCookieHostsAsync(): Promise<readonly string[]>;

  /**
   * Gives the page the address of a site, so that the engine answers for that site's storage.
   *
   * @param origin The site's origin, such as `https://example.com`.
   * @returns A promise that settles once the page has the address; it rejects when the engine can't load it.
   * @example
   * ```ts
   * import type { IWebViewStorageReader } from "@noldova/desktop.electron";
   *
   * export function openAsync(reader: IWebViewStorageReader): Promise<void> {
   *   return reader.openAsync("https://example.com");
   * }
   * ```
   */
  openAsync(origin: string): Promise<void>;

  /**
   * Sends the page a method of the developer tools protocol.
   *
   * @param method The method's name.
   * @param params Its parameters.
   * @returns The engine's answer; it rejects when the engine refuses the method.
   * @example
   * ```ts
   * import type { IWebViewStorageReader } from "@noldova/desktop.electron";
   *
   * export function readUsageAsync(reader: IWebViewStorageReader): Promise<unknown> {
   *   return reader.sendAsync("Storage.getUsageAndQuota", { origin: "https://example.com" });
   * }
   * ```
   */
  sendAsync(method: string, params: object): Promise<unknown>;

  /**
   * Closes the page, if one was opened.
   *
   * @example
   * ```ts
   * import type { IWebViewStorageReader } from "@noldova/desktop.electron";
   *
   * export function finish(reader: IWebViewStorageReader): void {
   *   reader.close();
   * }
   * ```
   */
  close(): void;
}

/**
 * A web view profile's session: the permissions, requests and downloads of its pages, as Electron's `Session` provides them.
 */
export interface IWebViewSession extends ISpellCheckHost {
  /**
   * Answers permission requests.
   *
   * @param handler Receives the page that asks, if any, the permission, the callback that grants or denies it, and which of the page's frames asks.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function denyRequests(session: IWebViewSession): void {
   *   session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
   * }
   * ```
   */
  setPermissionRequestHandler(handler: (contents: { readonly id: number } | null, permission: string, callback: (isGranted: boolean) => void,
    request: IWebViewPermissionRequest) => void): void;

  /**
   * Answers permission checks.
   *
   * @param handler Receives the page that checks, if any, the permission and which of the page's frames checks, and returns whether it is granted.
   */
  setPermissionCheckHandler(handler: (contents: { readonly id: number } | null, permission: string, request: IWebViewPermissionRequest) => boolean): void;

  /**
   * Answers device permission checks, such as for USB or serial devices.
   *
   * @param handler Returns whether a device may be used.
   */
  setDevicePermissionHandler(handler: () => boolean): void;

  /**
   * Answers requests to capture the screen or a window.
   *
   * @param handler Receives the id of the page that asks, or null when it can't be known, and the callback that refuses the capture.
   */
  setDisplayMediaRequestHandler(handler: (webContentsId: number | null, refuse: () => void) => void): void;

  /**
   * Judges every request of the session before it goes out.
   *
   * @param listener Receives the request and the callback that lets it go, sends it to another address or cancels it.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function httpsOnly(session: IWebViewSession): void {
   *   session.onBeforeRequest((request, callback) => callback({ cancel: !request.url.startsWith("https:") }));
   * }
   * ```
   */
  onBeforeRequest(listener: (request: IWebViewRequest, callback: (response: IWebViewRequestAnswer) => void) => void): void;

  /**
   * Reads which cookies the session has for an address, without their values.
   *
   * @param url The address.
   * @returns The cookies.
   */
  readCookiesAsync(url: string): Promise<readonly IWebViewCookie[]>;

  /**
   * Judges every request of the session once its headers are known.
   *
   * @param listener Receives the request with its headers and the callback that lets it go, with other headers when the answer has them, or cancels it.
   */
  onBeforeSendHeaders(listener: (request: IWebViewRequest, callback: (response: IWebViewHeadersAnswer) => void) => void): void;

  /**
   * Judges every response of the session, a redirect's too, once its headers arrive and before the page reads it.
   *
   * @param listener Receives the request, with the address the response came from when the engine knows it, and the callback that lets the response through, with other headers when the answer has them, or cancels it.
   */
  onHeadersReceived(listener: (request: IWebViewRequest, callback: (response: IWebViewResponseAnswer) => void) => void): void;

  /**
   * Listens for a response whose body begins, one from the session's HTTP cache too, which can no longer be cancelled.
   *
   * @param listener Receives the request, with the address its response came from when the engine knows it, and whether the response came from the cache.
   */
  onResponseStarted(listener: (response: IWebViewRequest) => void): void;

  /**
   * Listens for a response that redirects a request.
   *
   * @param listener Receives the redirect, with the address the response came from when the engine knows it.
   */
  onBeforeRedirect(listener: (redirect: IWebViewRedirect) => void): void;

  /**
   * Reports the end of a request after its redirects, including a cancellation or network error.
   *
   * @param listener Receives the page's id when known, the request's id and whether it was given up, such as by a page that stopped loading, rather than answered in full or failed, and whether the engine or a request handler blocked it, as the engine does to a page load it drops for an older page. A session that leaves one of these two out says it wasn't so. The last is the engine's name of the error the request ended with, such as `net::ERR_ABORTED`, and null for a request answered in full.
   */
  onRequestEnded?(listener: (webContentsId: number | undefined, requestId: number, isAborted?: boolean, isBlocked?: boolean, error?: string | null) => void): void;

  /**
   * Listens for a security key that answered with accounts the page may sign in with; the page waits until the listener chose. A session without it lets the engine refuse such a key.
   *
   * @param listener Receives the page's id when the engine still knows it, the accounts, and what takes the chosen account's id, or null to refuse the page; it calls that once.
   */
  onKeyAccounts?(listener: (webContentsId: number | null, accounts: readonly WebViewKeyAccount[], choose: (account: string | null) => void, origin?: string) => void): void;

  /**
   * Listens for a download, which the listener may cancel.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event, the download and the id of the page that started it, or null.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "will-download", listener: (event: IPreventableEvent, item: IWebViewDownloadItem, webContentsId: number | null) => void): unknown;

  /**
   * Resolves a name through the session's own resolver.
   *
   * @param host The name.
   * @param isFresh Whether the resolver looks the name up anew instead of answering from its cache; without it, the cache may answer.
   * @returns The addresses it resolves to; it rejects when it doesn't resolve.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function resolveAsync(session: IWebViewSession): Promise<readonly string[]> {
   *   return session.resolveHostAsync("example.com");
   * }
   * ```
   */
  resolveHostAsync(host: string, isFresh?: boolean): Promise<readonly string[]>;

  /**
   * Finds whether a site told browsers never to open it when its certificate isn't trusted (HSTS), without sending anything.
   *
   * Without it, an app without agents refuses every page whose certificate isn't trusted, as an app with agents does.
   *
   * @param host The site's host name or IP address.
   * @returns Whether the site forbids it, and `true` too when the session can't tell.
   */
  refusesUntrustedAsync?(host: string): Promise<boolean>;

  /**
   * Closes every connection of the session, and ends the requests that use one.
   *
   * The host calls it when the person's choices to open sites whose certificate isn't trusted are cleared; a session that has
   * `refusesUntrustedAsync` has it too.
   *
   * @returns A promise that settles once they are closed.
   * @throws ProfileNotClearedException asynchronously when the engine can't close them; the clear then says that it isn't done.
   */
  closeConnectionsAsync?(): Promise<void>;

  /**
   * Finds how the session reaches an address: `DIRECT`, or the proxies it goes through, as Electron's `resolveProxy` writes them.
   *
   * @param url The address.
   * @returns The session's proxy rule for the address.
   */
  resolveProxyAsync(url: string): Promise<string>;

  /**
   * Reads an icon on another origin over a direct connection to the checked public address, preserving the URL's host and TLS checks.
   * Sessions without this capability skip that icon. The request must send no credentials and follow no redirects.
   *
   * @param url The HTTP or HTTPS icon URL.
   * @param address The public IP address already checked by the host.
   * @param signal Stops the request and body read.
   * @returns The bytes or null for an unsuccessful or oversized response. A failed or cancelled read rejects.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export async function readCheckedIconAsync(session: IWebViewSession, url: string, address: string, signal: AbortSignal): Promise<Uint8Array | null> {
   *   return await session.readPinnedIconAsync?.(url, address, signal) ?? null;
   * }
   * ```
   */
  readPinnedIconAsync?(url: string, address: string, signal: AbortSignal): Promise<Uint8Array | null>;

  /**
   * Fetches a page's same-origin icon in the session without credentials or redirects; the session's own request checks still judge the request.
   *
   * @param url The icon's address.
   * @param byteLimit The most bytes it reads.
   * @param signal Stops the request and the read when it aborts.
   * @returns The icon's bytes, or null when the answer isn't a success or holds more than `byteLimit` bytes; it rejects when the request fails or `signal` aborts.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function readIconAsync(session: IWebViewSession): Promise<Uint8Array | null> {
   *   return session.readIconAsync("https://example.com/favicon.ico", 1_048_576, AbortSignal.timeout(10_000));
   * }
   * ```
   */
  readIconAsync(url: string, byteLimit: number, signal: AbortSignal): Promise<Uint8Array | null>;

  /**
   * Clears the session's cookies, storage and cache.
   *
   * @returns A promise that settles once they are cleared.
   * @throws ProfileNotClearedException asynchronously when the engine can't clear them; the host answers the module's clear as `Unavailable`.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function forgetAsync(session: IWebViewSession): Promise<void> {
   *   return session.clearStorageDataAsync();
   * }
   * ```
   */
  clearStorageDataAsync(): Promise<void>;

  /**
   * Clears what one site stored: the cookies of the origin's site, and the origin's own storage, cache and service workers.
   * The engine's compiled copies of scripts go for every site, since it names no site for them.
   *
   * @param origin The site's origin, such as `https://example.com`.
   * @returns A promise that settles once they are cleared.
   * @throws ProfileNotClearedException asynchronously when the engine can't clear them; the host answers the module's call as `Unavailable`.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function forgetSiteAsync(session: IWebViewSession): Promise<void> {
   *   return session.clearSiteDataAsync("https://example.com");
   * }
   * ```
   */
  clearSiteDataAsync(origin: string): Promise<void>;

  /**
   * Clears the answers the HTTP cache stored for one origin, also those stored under another site's pages, or for every site with the engine's compiled copies
   * of their scripts, and leaves cookies and storage.
   *
   * @param origin The origin, such as `https://example.com`; `null` for every site.
   * @returns A promise that settles once they are cleared.
   * @throws ProfileNotClearedException asynchronously when the engine can't clear them.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function forgetAnswersAsync(session: IWebViewSession): Promise<void> {
   *   return session.clearAnswersAsync("https://example.com");
   * }
   * ```
   */
  clearAnswersAsync(origin: string | null): Promise<void>;

  /**
   * Opens a reader of what the sites of the session store, with which the host answers a module's `findStoredSitesAsync`.
   * A session without it can't tell, and the host answers that question as unavailable.
   *
   * @returns The reader, which the host closes once it has its answer.
   * @example
   * ```ts
   * import type { IWebViewSession, IWebViewStorageReader } from "@noldova/desktop.electron";
   *
   * export function readStorage(session: IWebViewSession): IWebViewStorageReader | null {
   *   return session.openStorageReader?.() ?? null;
   * }
   * ```
   */
  openStorageReader?(): IWebViewStorageReader;

  /**
   * Installs the browser's handler for saved pages in this session.
   * @param serve Checks and answers a request for the page or one of its resources.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * function refuse(session: IWebViewSession): void {
   *   session.serveSavedPages?.(async () => new Response(null, { status: 404 }));
   * }
   * ```
   */
  serveSavedPages?(serve: (request: Request) => Promise<globalThis.Response>): void;

  /**
   * Gives the session's service workers the profile's privacy script, before their own code runs, each time one starts.
   * A session without it runs its service workers without that script.
   *
   * @param readScript Reads the script for a worker by its scope's address, or null when none runs there.
   * @param noteFailure Hears that the script failed in a worker.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function prepare(session: IWebViewSession, log: (text: string) => void): void {
   *   session.prepareWorkers?.(() => null, () => log("The script failed in a worker."));
   * }
   * ```
   */
  prepareWorkers?(readScript: (scope: string) => string | null, noteFailure: () => void): void;

  /**
   * Sets the user agent of every page, frame, worker and request the session starts from now on.
   *
   * @param userAgent The user agent.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function present(session: IWebViewSession, userAgent: string): void {
   *   session.setUserAgent(userAgent);
   * }
   * ```
   */
  setUserAgent(userAgent: string): void;

  /**
   * Reads where the session keeps its data, under which the host keeps the sessions of the profile's web views.
   *
   * @returns The folder's path, or null when the session keeps nothing on disk.
   * @example
   * ```ts
   * import type { IWebViewSession } from "@noldova/desktop.electron";
   *
   * export function isPersistent(session: IWebViewSession): boolean {
   *   return session.locateFolder() !== null;
   * }
   * ```
   */
  locateFolder(): string | null;
}

/**
 * The exception thrown when the engine can't clear a web view profile's data or cache.
 */
export declare class ProfileNotClearedException extends ElectronException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The engine's error, if any.
   * @example
   * ```ts
   * import { ProfileNotClearedException } from "@noldova/desktop.electron";
   *
   * export const failure: ProfileNotClearedException = new ProfileNotClearedException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * A request of a web view profile, as Electron's request listeners report it.
 */
export interface IWebViewRequest {
  /**
   * The request's id, which stays the same across its redirects.
   */
  readonly id: number;

  /**
   * The address it asks for.
   */
  readonly url: string;

  /**
   * The id of the page that made it, when a page did.
   */
  readonly webContentsId?: number;

  /**
   * What it loads, such as `mainFrame`, `subFrame`, `script` or `image`.
   */
  readonly resourceType: string;

  /**
   * Its method, such as `GET`.
   */
  readonly method?: string;

  /**
   * The frame that asked, which for a `subFrame` load is the frame that navigates; `null` once it is gone.
   */
  readonly frame?: IWebViewFrame | null;

  /**
   * The origin that sent the request, such as `https://example.com`, or `null` as a text for one without an origin of its own. It stays the
   * same across redirects, and is left out for a request the browser started itself.
   */
  readonly initiatorOrigin?: string;

  /**
   * Its headers, once they are known.
   */
  readonly requestHeaders?: Readonly<Record<string, string>>;

  /**
   * The IP address its response came from, once a response has arrived and the engine connected to one.
   */
  readonly ip?: string;

  /**
   * Whether its response came from the session's HTTP cache, whose `ip` is then the address it was stored from; left out before the response's body begins.
   */
  readonly fromCache?: boolean;

  /**
   * The response's status, such as `200`; left out before there is one.
   */
  readonly statusCode?: number;

  /**
   * The response's headers, each name with its values; left out before there are any.
   */
  readonly responseHeaders?: Readonly<Record<string, string[]>>;
}

/**
 * A key the person presses or releases in a web view's page, as Electron's `before-input-event` reports it.
 */
export interface IWebViewInput {
  /**
   * What happened to the key: `keyDown`, `rawKeyDown`, `keyUp` or `char`.
   */
  readonly type: string;

  /**
   * The key's value, such as `r` or `F5`.
   */
  readonly key: string;

  /**
   * The physical key, such as `KeyR`.
   */
  readonly code: string;

  /**
   * Whether the key is held and this press repeats it.
   */
  readonly isAutoRepeat: boolean;

  /**
   * Whether an input method is composing text with the key.
   */
  readonly isComposing?: boolean;

  /**
   * The modifiers the engine reports, by Electron's names. The host marks a key it sends again with two or three
   * mouse buttons here, and knows it by them.
   */
  readonly modifiers?: readonly string[];

  /**
   * Whether Control is held.
   */
  readonly control: boolean;

  /**
   * Whether Alt, or Option on macOS, is held.
   */
  readonly alt: boolean;

  /**
   * Whether Shift is held.
   */
  readonly shift: boolean;

  /**
   * Whether Command on macOS, or the Windows key, is held.
   */
  readonly meta: boolean;
}

/**
 * A response that redirected a web view profile's request, as Electron reports it.
 */
export interface IWebViewRedirect {
  /**
   * The request's id.
   */
  readonly id: number;

  /**
   * The address the redirecting response answered.
   */
  readonly url: string;

  /**
   * The address it redirects to.
   */
  readonly redirectURL: string;

  /**
   * The id of the page that made the request, when a page did.
   */
  readonly webContentsId?: number;

  /**
   * The IP address the response came from, when the engine connected to one.
   */
  readonly ip?: string;

  /**
   * Whether the response is one the profile's cache kept.
   */
  readonly fromCache?: boolean;
}

/**
 * What a window's page asks to open: Electron's own details, of which the main
 * process reads these.
 */
export interface IWindowLayerRequest {
  /**
   * The address to open.
   */
  readonly url: string;

  /**
   * The name the page gives what it opens.
   */
  readonly frameName: string;
}

/**
 * A plain dark page over everything a window shows, at any size the window takes, so nothing of its content is seen
 * while the system changes the window's size.
 */
export interface IWindowCover {
  /**
   * Shows the cover above every other view in the window, when it is ready at once: it never waits for a cover that is
   * still loading, so none shows late.
   *
   * @returns A promise that gives `true` once the cover has painted, so the content below it is no longer seen, or `false`
   * when it isn't ready, is lost, or was hidden before it had painted.
   * @example
   * ```ts
   * import type { IWindowCover } from "@noldova/desktop.electron";
   *
   * export async function changeCoveredAsync(cover: IWindowCover, change: () => void): Promise<void> {
   *   const isCovered = await cover.showAsync();
   *   change();
   *   if (isCovered)
   *     cover.hide();
   * }
   * ```
   */
  showAsync(): Promise<boolean>;

  /**
   * Takes the cover away, also while `showAsync` still waits for it to paint, which then gives `false`; does nothing when
   * it isn't shown.
   *
   * @example
   * ```ts
   * import type { IWindowCover } from "@noldova/desktop.electron";
   *
   * export function end(cover: IWindowCover): void {
   *   cover.hide();
   * }
   * ```
   */
  hide(): void;
}

/**
 * What a press that meets nothing in a window's layer goes on to.
 */
export interface ILayerPressTarget {
  /**
   * Whether it is the window's own page, which sends a press on a web page in it on into that page.
   */
  readonly isPage: boolean;

  /**
   * Compares it with what was under the press at another moment.
   *
   * @param other The other one.
   * @returns Whether both are the same view at the same place.
   */
  isSameAs(other: ILayerPressTarget): boolean;

  /**
   * Gives it the keyboard.
   */
  focus(): void;

  /**
   * Sends it one event of the person's press.
   *
   * @param event The event, at its place in the window's content area.
   */
  sendMouse(event: IWebViewMouseEvent): void;
}

/**
 * A see-through view above a window's page and above every other view in the
 * window. The page fills it with its own menus and lists, so they show where
 * another view covers the page.
 */
export interface IWindowLayer {
  /**
   * What the page's request to open the layer is answered with.
   */
  readonly opening: WindowOpenHandlerResponse;

  /**
   * How long after a press in the layer the system may tell a second one only to
   * the view that got the first, in milliseconds, or 0 when it tells each to the view under it.
   */
  readonly secondPressTime: number;

  /**
   * Listens for each mouse event in the layer.
   *
   * @param listener Called with the event at its place in the window's content area, before the layer's document gets it.
   */
  onMouse(listener: (input: IWebViewPointerEvent) => void): void;

  /**
   * Listens for each key event in the layer.
   *
   * @param listener Called with the event, before the layer's document gets it.
   */
  onKey(listener: (input: IWebViewInput) => void): void;

  /**
   * Listens for a mouse button let go in the layer.
   *
   * @param listener Called each time, before the layer's document gets the event.
   */
  onReleased(listener: () => void): void;

  /**
   * Reads what the layer's document got of a press, out of reach of the code in the document.
   *
   * @param press The button's going down, at its place in the window's content area.
   * @returns An object that says with `isEmpty` whether the press met nothing the
   * layer shows and with `modifiers` which keys were held, once the document got
   * the press.
   * @throws The promise rejects when the layer's document can't be asked, such as one that is gone.
   */
  readPressAsync(press: IWebViewMouseEvent): Promise<unknown>;

  /**
   * Drops every press the layer's document wasn't asked about yet, and answers
   * each open question about one as a press that met something.
   */
  forgetPresses(): void;

  /**
   * Finds what a press at a point of the window reaches without the layer: the
   * topmost other native view there, or the window's page.
   *
   * @param x The point's horizontal place in the window's content area.
   * @param y The point's vertical place in the window's content area.
   * @returns What takes the press, or `null` when the window is gone.
   */
  findUnder(x: number, y: number): ILayerPressTarget | null;

  /**
   * Shows the layer, above every other view.
   *
   * @param bounds Its place in the window's content area.
   */
  show(bounds: Rectangle): void;

  /**
   * Hides the layer and keeps its document.
   */
  hide(): void;

  /**
   * Gives the layer the keyboard.
   */
  focus(): void;

  /**
   * Takes the layer out of its window for good.
   */
  close(): void;
}

/**
 * A navigation a window's web contents start, as Electron's `did-start-navigation` event describes it.
 */
export interface IWindowNavigation {
  /**
   * The address the navigation goes to.
   */
  readonly url: string;

  /**
   * Whether the window's own page navigates, rather than one of its frames.
   */
  readonly isMainFrame: boolean;

  /**
   * Whether the navigation stays in the same document, such as a change of the URL's fragment.
   */
  readonly isSameDocument: boolean;

  /**
   * The frame that navigates, or `null` when it is already gone.
   */
  readonly frame?: IWebViewFrame | null;

  /**
   * The frame that started the navigation, such as the frame itself or its parent, or `null` when no frame did.
   */
  readonly initiator?: IWebViewFrame | null;
}

/**
 * A window's web contents, as Electron's `WebContents` provides them.
 */
export interface IWindowContents {
  /**
   * The web contents' id, which IPC events name as their sender.
   */
  readonly id: number;

  /**
   * The session the web contents use, on which the main process serves its own scheme for files runtime parts share.
   */
  readonly session: IWindowSession;

  /**
   * Listens for a navigation, a redirect or a webview being attached, each of which the listener may cancel.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event and, for a navigation or a redirect, the target URL.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function stayOnPage(contents: IWindowContents, page: string): void {
   *   contents.on("will-navigate", (event, url) => {
   *     if (url !== page)
   *       event.preventDefault();
   *   });
   * }
   * ```
   */
  on(event: "will-navigate", listener: (event: IPreventableEvent, url: string) => void): unknown;

  /**
   * Listens for a redirect during a navigation, which the listener may cancel.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event and the URL the redirect leads to.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "will-redirect", listener: (event: IPreventableEvent, url: string) => void): unknown;

  /**
   * Listens for a navigation of any of the page's frames, its own included, which the listener may cancel.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable navigation, with the URL it leads to.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function keepFrames(contents: IWindowContents, page: string): void {
   *   contents.on("will-frame-navigate", navigation => {
   *     if (!navigation.url.startsWith(page))
   *       navigation.preventDefault();
   *   });
   * }
   * ```
   */
  on(event: "will-frame-navigate", listener: (navigation: IFrameNavigation) => void): unknown;

  /**
   * Listens for the page's renderer process having gone, for any reason including a clean exit.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event, which the main process does not use, and why the process went.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function watch(contents: IWindowContents, record: (reason: string) => void): void {
   *   contents.on("render-process-gone", (_event, details) => record(details.reason));
   * }
   * ```
   */
  on(event: "render-process-gone", listener: (event: unknown, details: RenderProcessGoneDetails) => void): unknown;

  /**
   * Listens for a navigation starting in the page or in one of its frames, including the first load and every reload.
   *
   * @param event The event's name.
   * @param listener Receives the navigation, which says whether the page itself starts a new document.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function count(contents: IWindowContents, loads: { count: number }): void {
   *   contents.on("did-start-navigation", t => {
   *     if (t.isMainFrame && !t.isSameDocument)
   *       loads.count++;
   *   });
   * }
   * ```
   */
  on(event: "did-start-navigation", listener: (navigation: IWindowNavigation) => void): unknown;

  /**
   * Listens for the end of a load, of the page or of a frame in it, whether it succeeded or failed.
   *
   * @param event The event's name.
   * @param listener Runs each time nothing loads any more.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "did-stop-loading", listener: () => void): unknown;

  /**
   * Listens for the page itself committing a new document, after which the old document no longer runs.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event, which the main process does not use, and the committed URL.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "did-navigate", listener: (event: unknown, url: string) => void): unknown;

  /**
   * Listens for each key before the window's own page gets it.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event, which keeps the key from the page when prevented, and the key.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function takeEscape(contents: IWindowContents): void {
   *   contents.on("before-input-event", (event, input) => {
   *     if (input.key === "Escape")
   *       event.preventDefault();
   *   });
   * }
   * ```
   */
  on(event: "before-input-event", listener: (event: IPreventableEvent, input: IWebViewInput) => void): unknown;

  /**
   * Listens for each mouse event before the window's own page gets it, but not for those a web view's page gets.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event, which keeps the mouse event from the page when prevented, and the mouse event.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function countPresses(contents: IWindowContents, count: () => void): void {
   *   contents.on("before-mouse-event", (_event, input) => {
   *     if (input.type === "mouseDown")
   *       count();
   *   });
   * }
   * ```
   */
  on(event: "before-mouse-event", listener: (event: IPreventableEvent, input: IWebViewPointerEvent) => void): unknown;

  /**
   * Listens for each input the window's page got, a scroll's beginning and end over a web view's page that didn't take it included.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event and the input.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function countScrolls(contents: IWindowContents, count: () => void): void {
   *   contents.on("input-event", (_event, input) => {
   *     if (input.type === "gestureScrollEnd")
   *       count();
   *   });
   * }
   * ```
   */
  on(event: "input-event", listener: (event: unknown, input: IWebViewInputEvent) => void): unknown;

  /**
   * Listens for the page asking for a context menu, which Electron reports only when the page did not cancel the
   * request.
   *
   * @param event The event's name.
   * @param listener Receives Electron's event and what it reports about the menu.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function follow(contents: IWindowContents, words: string[]): void {
   *   contents.on("context-menu", (_event, params) => words.push(params.misspelledWord));
   * }
   * ```
   */
  on(event: "context-menu", listener: (event: unknown, params: IContextMenuParams) => void): unknown;

  /**
   * Decides what happens when the page asks to open a window.
   *
   * @param handler Receives what the page asks for and returns the decision.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function denyWindows(contents: IWindowContents): void {
   *   contents.setWindowOpenHandler(() => ({ action: "deny" }));
   * }
   * ```
   */
  setWindowOpenHandler(handler: (request: IWindowLayerRequest) => WindowOpenHandlerResponse): void;

  /**
   * Sets which routes real-time media may take.
   *
   * @param policy `disable_non_proxied_udp`, which keeps it to proxied routes.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function keepToProxies(contents: IWindowContents): void {
   *   contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
   * }
   * ```
   */
  setWebRTCIPHandlingPolicy(policy: "disable_non_proxied_udp"): void;

  /**
   * Sends a message to the page.
   *
   * @param channel The channel's name.
   * @param values The message's values.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function askToClose(contents: IWindowContents): void {
   *   contents.send("desktop:closeRequest", "request-1");
   * }
   * ```
   */
  send(channel: string, ...values: unknown[]): void;

  /**
   * Tells whether the page is still loading.
   *
   * @returns Whether it is loading.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function isLoading(contents: IWindowContents): boolean {
   *   return contents.isLoading();
   * }
   * ```
   */
  isLoading(): boolean;

  /**
   * Tells whether the page's renderer process has crashed.
   *
   * @returns Whether it has crashed.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function hasCrashed(contents: IWindowContents): boolean {
   *   return contents.isCrashed();
   * }
   * ```
   */
  isCrashed(): boolean;

  /**
   * Tells whether the web contents are destroyed, which they are as their window closes, before the window itself is.
   *
   * @returns Whether they are destroyed.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function isGone(contents: IWindowContents): boolean {
   *   return contents.isDestroyed();
   * }
   * ```
   */
  isDestroyed(): boolean;

  /**
   * Loads the page again, starting a new renderer process when the old one has gone.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function reload(contents: IWindowContents): void {
   *   contents.reload();
   * }
   * ```
   */
  reload(): void;

  /**
   * Ends the page's renderer process at once, which recovers a page that no longer responds before a reload.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function restart(contents: IWindowContents): void {
   *   contents.forcefullyCrashRenderer();
   *   contents.reload();
   * }
   * ```
   */
  forcefullyCrashRenderer(): void;

  /**
   * Undoes the last edit in the page's focused field.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function undo(contents: IWindowContents): void {
   *   contents.undo();
   * }
   * ```
   */
  undo(): void;

  /**
   * Redoes the last edit undone in the page's focused field.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function redo(contents: IWindowContents): void {
   *   contents.redo();
   * }
   * ```
   */
  redo(): void;

  /**
   * Cuts the page's selection in its focused field to the clipboard.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function cut(contents: IWindowContents): void {
   *   contents.cut();
   * }
   * ```
   */
  cut(): void;

  /**
   * Copies the page's selection to the clipboard.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function copy(contents: IWindowContents): void {
   *   contents.copy();
   * }
   * ```
   */
  copy(): void;

  /**
   * Pastes the clipboard into the page's focused field, replacing its selection.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function paste(contents: IWindowContents): void {
   *   contents.paste();
   * }
   * ```
   */
  paste(): void;

  /**
   * Selects all of the page's focused field, or all of the page when no field has focus.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function selectAll(contents: IWindowContents): void {
   *   contents.selectAll();
   * }
   * ```
   */
  selectAll(): void;

  /**
   * Gives the window's page the keyboard's focus.
   *
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function takeKeys(contents: IWindowContents): void {
   *   contents.focus();
   * }
   * ```
   */
  focus(): void;

  /**
   * Replaces the misspelled word around the page's selection, as one step that Undo reverts.
   *
   * @param text The replacement.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function correct(contents: IWindowContents): void {
   *   contents.replaceMisspelling("world");
   * }
   * ```
   */
  replaceMisspelling(text: string): void;

  /**
   * Returns the operating system's id of the page's renderer process.
   *
   * @returns The process id.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function rendererOf(contents: IWindowContents): number {
   *   return contents.getOSProcessId();
   * }
   * ```
   */
  getOSProcessId(): number;

  /**
   * Reads the page's zoom.
   *
   * @returns The zoom as a factor, 1 for 100%.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function percentOf(contents: IWindowContents): number {
   *   return Math.round(contents.getZoomFactor() * 100);
   * }
   * ```
   */
  getZoomFactor(): number;

  /**
   * Sets the page's zoom.
   *
   * @param factor The zoom as a factor, 1 for 100%.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export function reset(contents: IWindowContents): void {
   *   contents.setZoomFactor(1);
   * }
   * ```
   */
  setZoomFactor(factor: number): void;

  /**
   * Runs code in the page and gives its result, as Electron's `executeJavaScript` does; the main process runs it only in a hidden
   * page of its own, to read the localStorage the window's page kept under `file://`.
   *
   * @param code The code to run.
   * @returns The code's result.
   * @example
   * ```ts
   * import type { IWindowContents } from "@noldova/desktop.electron";
   *
   * export async function titleOf(contents: IWindowContents): Promise<unknown> {
   *   return await contents.executeJavaScript("document.title");
   * }
   * ```
   */
  executeJavaScript(code: string): Promise<unknown>;
}

/**
 * One notification shown through the operating system, as Electron's `Notification` provides it.
 */
export interface ISystemNotification {
  /**
   * Shows the notification without taking focus.
   *
   * @example
   * ```ts
   * import type { INotificationHost } from "@noldova/desktop.electron";
   *
   * export function announce(host: INotificationHost): void {
   *   host.create({ title: "Saved" }).show();
   * }
   * ```
   */
  show(): void;

  /**
   * Removes the notification from the screen and the operating system's list.
   *
   * @example
   * ```ts
   * import type { ISystemNotification } from "@noldova/desktop.electron";
   *
   * export function withdraw(notification: ISystemNotification): void {
   *   notification.close();
   * }
   * ```
   */
  close(): void;

  /**
   * Listens for the operating system showing the notification.
   *
   * @param event `"show"`.
   * @param listener Called once it shows.
   * @returns Electron's notification, for chaining.
   * @example
   * ```ts
   * import type { ISystemNotification } from "@noldova/desktop.electron";
   *
   * export function whenShown(notification: ISystemNotification): Promise<void> {
   *   return new Promise(resolve => notification.on("show", resolve));
   * }
   * ```
   */
  on(event: "show", listener: () => void): unknown;

  /**
   * Listens for the person clicking the notification.
   *
   * @param event `"click"`.
   * @param listener Called on each click.
   * @returns Electron's notification, for chaining.
   * @example
   * ```ts
   * import type { ISystemNotification } from "@noldova/desktop.electron";
   *
   * export function follow(notification: ISystemNotification, open: () => void): void {
   *   notification.on("click", open);
   * }
   * ```
   */
  on(event: "click", listener: () => void): unknown;

  /**
   * Listens for the notification closing, by the person or from code.
   *
   * @param event `"close"`.
   * @param listener Called once it closes.
   * @returns Electron's notification, for chaining.
   * @example
   * ```ts
   * import type { ISystemNotification } from "@noldova/desktop.electron";
   *
   * export function forget(notification: ISystemNotification, shown: Set<ISystemNotification>): void {
   *   notification.on("close", () => shown.delete(notification));
   * }
   * ```
   */
  on(event: "close", listener: () => void): unknown;

  /**
   * Listens for the operating system failing to show the notification; Windows reports it.
   *
   * @param event `"failed"`.
   * @param listener Called with the operating system's reason.
   * @returns Electron's notification, for chaining.
   * @example
   * ```ts
   * import type { ISystemNotification } from "@noldova/desktop.electron";
   *
   * export function report(notification: ISystemNotification, write: (text: string) => void): void {
   *   notification.on("failed", (_event, error) => write(error));
   * }
   * ```
   */
  on(event: "failed", listener: (event: unknown, error: string) => void): unknown;
}

/**
 * An icon in the Windows notification area, the macOS menu bar or the Linux tray, as Electron's `Tray` provides it.
 */
export interface ITray {
  /**
   * Shows another image.
   *
   * @param image The image file: `.ico` on Windows, a template `.png` on macOS, `.png` on Linux.
   * @example
   * ```ts
   * import type { ITray } from "@noldova/desktop.electron";
   *
   * export function showIdle(tray: ITray): void {
   *   tray.setImage("/noldova-desktop/assets/icons/tray/tray-idle.png");
   * }
   * ```
   */
  setImage(image: string): void;

  /**
   * Sets the text shown when the pointer rests on the icon.
   *
   * @param toolTip The text.
   * @example
   * ```ts
   * import type { ITray } from "@noldova/desktop.electron";
   *
   * export function describe(tray: ITray): void {
   *   tray.setToolTip("Noldova Desktop Sample: 2 running");
   * }
   * ```
   */
  setToolTip(toolTip: string): void;

  /**
   * Sets the icon's menu.
   *
   * @param menu A menu that {@link IMenuHost.buildFromTemplate} built.
   * @example
   * ```ts
   * import type { IMenuHost, ITray } from "@noldova/desktop.electron";
   *
   * export function offerQuit(tray: ITray, menu: IMenuHost, quit: () => void): void {
   *   tray.setContextMenu(menu.buildFromTemplate([{ label: "Quit Noldova Desktop Sample", click: quit }]));
   * }
   * ```
   */
  setContextMenu(menu: unknown): void;

  /**
   * Listens for a click on the icon.
   *
   * @param event `click`.
   * @param listener Called on each click.
   * @returns The tray, for chaining.
   * @example
   * ```ts
   * import type { ITray } from "@noldova/desktop.electron";
   *
   * export function openOnClick(tray: ITray, open: () => void): void {
   *   tray.on("click", open);
   * }
   * ```
   */
  on(event: "click", listener: () => void): unknown;

  /**
   * Removes the icon.
   *
   * @example
   * ```ts
   * import type { ITray } from "@noldova/desktop.electron";
   *
   * export function hide(tray: ITray): void {
   *   tray.destroy();
   * }
   * ```
   */
  destroy(): void;
}

/**
 * The light or dark theme of the system and of the app's pages, as Electron's `nativeTheme` provides it.
 */
export interface IThemeHost {
  /**
   * The look every page of the app is told, and the engine's own menus take: the system's, or always light or dark.
   */
  themeSource: "system" | "light" | "dark";

  /**
   * Whether applications are asked for dark colors: by the system while `themeSource` is `system`, and otherwise by `themeSource`.
   */
  readonly shouldUseDarkColors: boolean;

  /**
   * Whether the system's own surfaces, such as the Windows taskbar, are dark; on Windows they may differ from the applications' theme.
   */
  readonly shouldUseDarkColorsForSystemIntegratedUI: boolean;

  /**
   * Listens for a change of the system's theme.
   *
   * @param event The event's name.
   * @param listener Called each time the theme changes.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IThemeHost } from "@noldova/desktop.electron";
   *
   * export function follow(theme: IThemeHost, paint: (isDark: boolean) => void): void {
   *   theme.on("updated", () => paint(theme.shouldUseDarkColors));
   * }
   * ```
   */
  on(event: "updated", listener: () => void): unknown;

  /**
   * Stops a listener that `on` added.
   *
   * @param event The event's name.
   * @param listener The listener to stop.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IThemeHost } from "@noldova/desktop.electron";
   *
   * export function stop(theme: IThemeHost, listener: () => void): void {
   *   theme.off("updated", listener);
   * }
   * ```
   */
  off(event: "updated", listener: () => void): unknown;
}

/**
 * Creates tray icons, as Electron's `Tray` constructor does.
 */
export interface ITrayHost {
  /**
   * Shows a new icon.
   *
   * @param image The icon's image file.
   * @returns The icon.
   * @throws Error when the operating system cannot show it.
   * @example
   * ```ts
   * import type { ITray, ITrayHost } from "@noldova/desktop.electron";
   *
   * export function show(host: ITrayHost): ITray {
   *   return host.create("/noldova-desktop/assets/icons/tray/tray-idle.png");
   * }
   * ```
   */
  create(image: string): ITray;

  /**
   * Makes the image of one of the tray menu's rows, as Electron's `nativeImage.createFromDataURL` does.
   *
   * @param dataUrl The image, a data: URL of a PNG image.
   * @param isTemplate True for a macOS template image, which macOS colours to match the menu.
   * @returns The image, or what the menu's `icon` takes in its place.
   * @example
   * ```ts
   * import type { ITrayHost } from "@noldova/desktop.electron";
   *
   * export function iconOf(host: ITrayHost, dataUrl: string): unknown {
   *   return host.createMenuIcon(dataUrl, false);
   * }
   * ```
   */
  createMenuIcon(dataUrl: string, isTemplate: boolean): NativeImage | string;
}

/**
 * Takes keys system-wide, as Electron's `globalShortcut` does; on Linux under Wayland through the system's GlobalShortcuts portal.
 */
export interface IShortcutHost {
  /**
   * Takes a key system-wide.
   *
   * @param accelerator The key, in Electron's accelerator form.
   * @param callback Runs when the person presses the key.
   * @returns False when the system refuses the key, such as when another program holds it; under Wayland the portal's answer comes later and is never reported, so this is true.
   * @example
   * ```ts
   * import type { IShortcutHost } from "@noldova/desktop.electron";
   *
   * export function take(host: IShortcutHost, stop: () => void): boolean {
   *   return host.register("Control+Shift+.", stop);
   * }
   * ```
   */
  register(accelerator: string, callback: () => void): boolean;

  /**
   * Gives a key back to the system.
   *
   * @param accelerator The key, as it was taken.
   * @example
   * ```ts
   * import type { IShortcutHost } from "@noldova/desktop.electron";
   *
   * export function release(host: IShortcutHost): void {
   *   host.unregister("Control+Shift+.");
   * }
   * ```
   */
  unregister(accelerator: string): void;
}

/**
 * The operating system's notification service, as Electron's `Notification` class provides it.
 */
export interface INotificationHost {
  /**
   * Whether the operating system has a notification service.
   *
   * @returns `true` when notifications can show.
   * @example
   * ```ts
   * import type { INotificationHost } from "@noldova/desktop.electron";
   *
   * export function canNotify(host: INotificationHost): boolean {
   *   return host.isSupported();
   * }
   * ```
   */
  isSupported(): boolean;

  /**
   * Creates a notification without showing it.
   *
   * @param options Its title, text and icon.
   * @returns The notification.
   * @example
   * ```ts
   * import type { INotificationHost, ISystemNotification } from "@noldova/desktop.electron";
   *
   * export function prepare(host: INotificationHost): ISystemNotification {
   *   return host.create({ title: "Saved", body: "Plan.md" });
   * }
   * ```
   */
  create(options: NotificationConstructorOptions): ISystemNotification;

  /**
   * Reads whether the operating system lets the app notify; left out where the app can't find out.
   *
   * @returns The status as macOS counts it, `UNAuthorizationStatus`: 1 when it is denied, which macOS also answers before it asked the person, and 2 when it is allowed.
   * @throws {Error} When it can't be read.
   * @example
   * ```ts
   * import type { INotificationHost } from "@noldova/desktop.electron";
   *
   * export async function isAllowedAsync(host: INotificationHost): Promise<boolean> {
   *   return await host.readStatusAsync?.() === 2;
   * }
   * ```
   */
  readStatusAsync?(): Promise<number>;

  /**
   * Opens the app's page in the operating system's notification settings; left out where `readStatusAsync` is.
   *
   * @returns A promise that settles once the settings were asked to open.
   * @throws {Error} When they didn't open.
   * @example
   * ```ts
   * import type { INotificationHost } from "@noldova/desktop.electron";
   *
   * export async function openAsync(host: INotificationHost): Promise<void> {
   *   await host.openSettingsAsync?.();
   * }
   * ```
   */
  openSettingsAsync?(): Promise<void>;
}

/**
 * The operating system's power events, as Electron's `powerMonitor` provides them.
 */
export interface IPowerMonitorHost {
  /**
   * Listens for the system shutting down, restarting or logging out. Noldova Desktop listens on macOS only: Windows has no such event, and on
   * Linux a listener holds the shutdown back.
   *
   * @param event `shutdown`, the only event Noldova Desktop uses.
   * @param listener Called before the system asks the app to quit.
   * @returns The host.
   * @example
   * ```ts
   * import type { IPowerMonitorHost } from "@noldova/desktop.electron";
   *
   * export function follow(host: IPowerMonitorHost, onShutdown: () => void): void {
   *   host.on("shutdown", onShutdown);
   * }
   * ```
   */
  on(event: "shutdown", listener: () => void): unknown;

  /**
   * Listens for the screen locking, which ends the app's own microphone. Electron tells it on macOS and Windows.
   *
   * @param event `lock-screen`.
   * @param listener Called when the screen locks.
   * @returns The host.
   * @example
   * ```ts
   * import type { IPowerMonitorHost } from "@noldova/desktop.electron";
   *
   * export function followLock(host: IPowerMonitorHost, onLock: () => void): void {
   *   host.on("lock-screen", onLock);
   * }
   * ```
   */
  on(event: "lock-screen", listener: () => void): unknown;

  /**
   * Listens for the computer going to sleep, which ends the app's own microphone.
   *
   * @param event `suspend`.
   * @param listener Called when the computer goes to sleep.
   * @returns The host.
   * @example
   * ```ts
   * import type { IPowerMonitorHost } from "@noldova/desktop.electron";
   *
   * export function followSleep(host: IPowerMonitorHost, onSleep: () => void): void {
   *   host.on("suspend", onSleep);
   * }
   * ```
   */
  on(event: "suspend", listener: () => void): unknown;
}

/**
 * The operating system's sleep blocks, as Electron's `powerSaveBlocker` provides them.
 */
export interface IPowerSaveHost {
  /**
   * Keeps the computer from sleeping while idle until the block stops; the
   * display may still turn off.
   *
   * @param type `prevent-app-suspension`, the only kind Noldova Desktop holds.
   * @returns The block's id, for stopping it.
   * @example
   * ```ts
   * import type { IPowerSaveHost } from "@noldova/desktop.electron";
   *
   * export function stayAwake(host: IPowerSaveHost): number {
   *   return host.start("prevent-app-suspension");
   * }
   * ```
   */
  start(type: "prevent-app-suspension"): number;

  /**
   * Stops a block, letting the computer sleep while idle again unless
   * another block holds it.
   *
   * @param id The id `start` returned.
   * @example
   * ```ts
   * import type { IPowerSaveHost } from "@noldova/desktop.electron";
   *
   * export function letSleep(host: IPowerSaveHost, id: number): void {
   *   host.stop(id);
   * }
   * ```
   */
  stop(id: number): void;
}

/**
 * Native dialogs, as Electron's `dialog` provides them: message boxes, which the main process uses only when its window's
 * page cannot draw, and the folder chooser and save dialog a window part asks for.
 */
export interface IDialogHost {
  /**
   * Shows a message box on a window, or on its own when the window is gone or none is given.
   *
   * @param windowId The window's id, or null for a box of its own.
   * @param options The box's message, buttons and, when it may be dismissed from code, its abort signal.
   * @returns A promise of the chosen button's index, or the cancel button's when the box was dismissed.
   * @example
   * ```ts
   * import type { IDialogHost } from "@noldova/desktop.electron";
   *
   * export async function askAsync(dialog: IDialogHost, windowId: number): Promise<boolean> {
   *   const { response } = await dialog.showMessageBox(windowId, { message: "Reload?", buttons: ["Reload", "Quit"], cancelId: 1 });
   *   return response === 0;
   * }
   * ```
   */
  showMessageBox(windowId: number | null, options: MessageBoxOptions): Promise<MessageBoxReturnValue>;

  /**
   * Shows the system's own open dialog attached to a window; when the window is gone, it shows nothing and reports a cancel.
   *
   * @param windowId The window's id.
   * @param options What the dialog opens, such as a folder.
   * @returns A promise of the chosen paths, or of a cancel.
   * @example
   * ```ts
   * import type { IDialogHost } from "@noldova/desktop.electron";
   *
   * export async function chooseFolderAsync(dialog: IDialogHost, windowId: number): Promise<string | null> {
   *   const { canceled, filePaths } = await dialog.showOpenDialog(windowId, { properties: ["openDirectory"] });
   *   return canceled ? null : filePaths[0] ?? null;
   * }
   * ```
   */
  showOpenDialog(windowId: number, options: OpenDialogOptions): Promise<OpenDialogReturnValue>;

  /**
   * Shows the system's own save dialog attached to a window; when the window is gone, it shows nothing and reports a cancel.
   *
   * @param windowId The window's id.
   * @param options The dialog's options, such as the suggested file name.
   * @returns A promise of the chosen path, or of a cancel.
   * @example
   * ```ts
   * import type { IDialogHost } from "@noldova/desktop.electron";
   *
   * export async function choosePathAsync(dialog: IDialogHost, windowId: number): Promise<string | null> {
   *   const { canceled, filePath } = await dialog.showSaveDialog(windowId, { defaultPath: "photo.png" });
   *   return canceled ? null : filePath;
   * }
   * ```
   */
  showSaveDialog(windowId: number, options: SaveDialogOptions): Promise<SaveDialogReturnValue>;
}

/**
 * Where the main process records what a person or a support request may need to know.
 */
export interface IMainProcessLog {
  /**
   * Records a line.
   *
   * @param text What happened.
   * @example
   * ```ts
   * import type { IMainProcessLog } from "@noldova/desktop.electron";
   *
   * export function record(log: IMainProcessLog): void {
   *   log.write("The window's bounds could not be saved.");
   * }
   * ```
   */
  write(text: string): void;

  /**
   * Writes every line still waiting at once, before the main process exits.
   *
   * @example
   * ```ts
   * import type { IMainProcessLog } from "@noldova/desktop.electron";
   *
   * export function recordAndExit(log: IMainProcessLog, exit: () => void): void {
   *   log.write("The main process is exiting.");
   *   log.flush();
   *   exit();
   * }
   * ```
   */
  flush(): void;

  /**
   * Closes the log's file, when the log has one, before the main process exits: it resolves only once no write still
   * holds the file open. A line written afterwards still reaches standard error but no longer the file.
   *
   * @returns A promise that resolves once the file is closed; it never rejects.
   * @example
   * ```ts
   * import type { IMainProcessLog } from "@noldova/desktop.electron";
   *
   * export async function closeAndExitAsync(log: IMainProcessLog, exit: () => void): Promise<void> {
   *   log.flush();
   *   await log.closeAsync?.();
   *   exit();
   * }
   * ```
   */
  closeAsync?(): Promise<void>;
}

/**
 * A native window, as Electron's `BrowserWindow` provides it.
 */
export interface IMainProcessWindow {
  /**
   * The window's id, which a message box names as its parent.
   */
  readonly id: number;

  /**
   * The window's web contents.
   */
  readonly webContents: IWindowContents;

  /**
   * Loads a page by its address, such as the window page scheme's `desktop-window://app/index.html`.
   *
   * @param url The page's address.
   * @returns A promise that settles when the page has loaded.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export async function loadAsync(window: IMainProcessWindow): Promise<void> {
   *   await window.loadURL("desktop-window://app/index.html");
   * }
   * ```
   */
  loadURL(url: string): Promise<void>;

  /**
   * Sets the color shown behind the page.
   *
   * @param color A CSS color.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function darken(window: IMainProcessWindow): void {
   *   window.setBackgroundColor("#181818");
   * }
   * ```
   */
  setBackgroundColor(color: string): void;

  /**
   * Places the traffic lights over the page on macOS. A window without it keeps
   * them where the system puts them.
   *
   * @param position The place of the first one, from the window's top left corner.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function placeButtons(window: IMainProcessWindow): void {
   *   window.setWindowButtonPosition?.({ x: 12, y: 9 });
   * }
   * ```
   */
  setWindowButtonPosition?(position: { x: number; y: number }): void;

  /**
   * Sets the colors and height of the native window controls drawn over the page on Windows and Linux.
   *
   * @param options The overlay's colors and height.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function paintControls(window: IMainProcessWindow): void {
   *   window.setTitleBarOverlay({ color: "#181818", symbolColor: "#CCCCCC", height: 32 });
   * }
   * ```
   */
  setTitleBarOverlay(options: TitleBarOverlayOptions): void;

  /**
   * Sets the material Windows 11 draws behind the window's clear areas.
   *
   * @param material `acrylic` while the window is translucent and blurred, `none` while it shows clear or is opaque.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function blur(window: IMainProcessWindow): void {
   *   window.setBackgroundMaterial("acrylic");
   * }
   * ```
   */
  setBackgroundMaterial(material: "acrylic" | "none"): void;

  /**
   * Sets the material macOS draws behind the window's clear areas.
   *
   * @param type `hud`, which Desktop uses, or `under-window`, which lets far less through, while the window is translucent and blurred; `null` while it shows clear or is opaque.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function blur(window: IMainProcessWindow): void {
   *   window.setVibrancy("hud");
   * }
   * ```
   */
  setVibrancy(type: "hud" | "under-window" | null): void;

  /**
   * Sets whether the system draws a shadow around the window.
   *
   * @param hasShadow False while a transparent macOS window shows clear, where the system's shadow also lies under the window and keeps a trace of what it showed before; true otherwise.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function flatten(window: IMainProcessWindow): void {
   *   window.setHasShadow(false);
   * }
   * ```
   */
  setHasShadow(hasShadow: boolean): void;

  /**
   * Describes the window to the Windows taskbar: its app ID, its icon and the command that starts this build again.
   *
   * @param options The taskbar details.
   * @example
   * ```ts
   * import { type IMainProcessWindow, TaskbarIdentity } from "@noldova/desktop.electron";
   *
   * export async function describeAsync(window: IMainProcessWindow): Promise<void> {
   *   window.setAppDetails((await TaskbarIdentity.createAsync(true, "/opt/noldova-desktop/noldova-desktop", "", "", [], "/opt/noldova-desktop")).toAppDetails());
   * }
   * ```
   */
  setAppDetails(options: AppDetailsOptions): void;

  /**
   * Shows an image as the window's icon, which Linux's window list shows. On Windows a taskbar button shows it only
   * when no Start menu shortcut is registered for the window's app ID and no relaunch icon was set before the button
   * appeared; otherwise the button keeps that icon.
   *
   * @param iconPath The image's absolute path.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function showLightIcon(window: IMainProcessWindow): void {
   *   window.setIcon("/noldova-desktop/assets/icons/icon-light-512.png");
   * }
   * ```
   */
  setIcon(iconPath: string): void;

  /**
   * The window's bounds when it is neither maximized nor minimized.
   *
   * @returns The bounds in screen pixels.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function widthOf(window: IMainProcessWindow): number {
   *   return window.getNormalBounds().width;
   * }
   * ```
   */
  getNormalBounds(): Rectangle;

  /**
   * The bounds of the window's content, as the window is now.
   *
   * @returns The bounds in screen pixels.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function topOf(window: IMainProcessWindow): number {
   *   return window.getContentBounds().y;
   * }
   * ```
   */
  getContentBounds(): Rectangle;

  /**
   * The window's media source id, `window:<id>:<n>`, whose id is its window handle on Windows, its window number on macOS
   * and its X11 window on Linux; the main process reads the app's windows for the runtime from it, except under Wayland.
   *
   * @returns The media source id.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function sourceOf(window: IMainProcessWindow): string {
   *   return window.getMediaSourceId();
   * }
   * ```
   */
  getMediaSourceId(): string;

  /**
   * The window's title, which its page sets; the main process reports it to the runtime as the main window's title.
   *
   * @returns The title.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function titleOf(window: IMainProcessWindow): string {
   *   return window.getTitle();
   * }
   * ```
   */
  getTitle(): string;

  /**
   * Moves or resizes the window.
   *
   * @param bounds The new position, size or both, in screen pixels.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function resize(window: IMainProcessWindow): void {
   *   window.setBounds({ width: 1280, height: 800 });
   * }
   * ```
   */
  setBounds(bounds: Partial<Rectangle>): void;

  /**
   * Whether the window is maximized.
   *
   * @returns `true` when the window is maximized.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function isLarge(window: IMainProcessWindow): boolean {
   *   return window.isMaximized();
   * }
   * ```
   */
  isMaximized(): boolean;

  /**
   * Whether the window is in full screen.
   *
   * @returns `true` when the window is in full screen.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function fillsTheScreen(window: IMainProcessWindow): boolean {
   *   return window.isFullScreen();
   * }
   * ```
   */
  isFullScreen(): boolean;

  /**
   * Puts the window in full screen or takes it out. On macOS the window gets a space of its own.
   *
   * @param isFullScreen Whether the window is in full screen.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function fill(window: IMainProcessWindow): void {
   *   window.setFullScreen(true);
   * }
   * ```
   */
  setFullScreen(isFullScreen: boolean): void;

  /**
   * Fills the display with the window on macOS without a space of its own, or puts it back; does nothing elsewhere.
   *
   * @param isFullScreen Whether the window fills the display.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function fillInSpace(window: IMainProcessWindow): void {
   *   window.setSimpleFullScreen(true);
   * }
   * ```
   * @deprecated Use `setFullScreen`: this one hides the menu bar and the Dock on every display.
   */
  setSimpleFullScreen(isFullScreen: boolean): void;

  /**
   * Maximizes the window.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function enlarge(window: IMainProcessWindow): void {
   *   window.maximize();
   * }
   * ```
   */
  maximize(): void;

  /**
   * Returns a maximized window to its normal size.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function toggleMaximized(window: IMainProcessWindow): void {
   *   if (window.isMaximized())
   *     window.unmaximize();
   *   else
   *     window.maximize();
   * }
   * ```
   */
  unmaximize(): void;

  /**
   * Minimizes the window.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function hide(window: IMainProcessWindow): void {
   *   window.minimize();
   * }
   * ```
   */
  minimize(): void;

  /**
   * Whether the window is shown.
   *
   * @returns `true` when the window is visible.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function showOnce(window: IMainProcessWindow): void {
   *   if (!window.isVisible())
   *     window.show();
   * }
   * ```
   */
  isVisible(): boolean;

  /**
   * Whether the window has been destroyed.
   *
   * @returns `true` when the window is gone.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function closeIfOpen(window: IMainProcessWindow): void {
   *   if (!window.isDestroyed())
   *     window.close();
   * }
   * ```
   */
  isDestroyed(): boolean;

  /**
   * Whether the window is minimized.
   *
   * @returns `true` when the window is minimized.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function bringBack(window: IMainProcessWindow): void {
   *   if (window.isMinimized())
   *     window.restore();
   * }
   * ```
   */
  isMinimized(): boolean;

  /**
   * Whether the window has the keyboard focus.
   *
   * @returns `true` when the window is focused.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function isInUse(windows: readonly IMainProcessWindow[]): boolean {
   *   return windows.some(t => t.isFocused());
   * }
   * ```
   */
  isFocused(): boolean;

  /**
   * The windows open over this one, such as a pop-up a page opened.
   *
   * @returns The open child windows.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function isInUse(window: IMainProcessWindow): boolean {
   *   return window.isFocused() || window.getChildWindows().some(t => t.isFocused());
   * }
   * ```
   */
  getChildWindows(): readonly Pick<IMainProcessWindow, "isFocused">[];

  /**
   * Shows the window.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function reveal(window: IMainProcessWindow): void {
   *   window.show();
   * }
   * ```
   */
  show(): void;

  /**
   * Hides the window.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function conceal(window: IMainProcessWindow): void {
   *   window.hide();
   * }
   * ```
   */
  hide(): void;

  /**
   * Restores a minimized window.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function unminimize(window: IMainProcessWindow): void {
   *   window.restore();
   * }
   * ```
   */
  restore(): void;

  /**
   * Gives the window the keyboard focus.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function bringForward(window: IMainProcessWindow): void {
   *   window.focus();
   * }
   * ```
   */
  focus(): void;

  /**
   * Asks the window to close, which raises its `close` event first.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function dismiss(window: IMainProcessWindow): void {
   *   window.close();
   * }
   * ```
   */
  close(): void;

  /**
   * Closes the window at once, without its `close` event and without asking
   * its page; its `closed` event still comes.
   *
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function drop(window: IMainProcessWindow): void {
   *   window.destroy();
   * }
   * ```
   */
  destroy(): void;

  /**
   * Listens for the window being asked to close, which the listener may cancel; for the window being resized, moved,
   * maximized or restored from maximized; or for its page no longer responding or responding again.
   *
   * @param event The event's name.
   * @param listener Receives the cancellable event when the window is asked to close; called with nothing otherwise.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function keepOpen(window: IMainProcessWindow): void {
   *   window.on("close", event => event.preventDefault());
   * }
   * ```
   */
  on(event: "close", listener: (event: IPreventableEvent) => void): unknown;

  /**
   * Listens for the window having been resized.
   *
   * @param event The event's name.
   * @param listener Called after each resize.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "resize", listener: () => void): unknown;

  /**
   * Listens for the end of a resize, which Electron reports on macOS and Windows.
   *
   * @param event The event's name.
   * @param listener Called once the window has been resized.
   * @returns Electron's own return value, which the main process does not use.
   * @deprecated Use `"resize"`, which every system reports.
   */
  on(event: "resized", listener: () => void): unknown;

  /**
   * Listens for the window having been moved.
   *
   * @param event The event's name.
   * @param listener Called after each move.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "move", listener: () => void): unknown;

  /**
   * Listens for the end of a move, which Electron reports on macOS and Windows.
   *
   * @param event The event's name.
   * @param listener Called once the window has been moved.
   * @returns Electron's own return value, which the main process does not use.
   * @deprecated Use `"move"`, which every system reports.
   */
  on(event: "moved", listener: () => void): unknown;

  /**
   * Listens for the window being about to move.
   *
   * @param event The event's name.
   * @param listener Called before each move.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "will-move", listener: () => void): unknown;

  /**
   * Listens for the window being about to be resized.
   *
   * @param event The event's name.
   * @param listener Called before each resize.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "will-resize", listener: () => void): unknown;

  /**
   * Listens for the window being maximized.
   *
   * @param event The event's name.
   * @param listener Called each time the window is maximized.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "maximize", listener: () => void): unknown;

  /**
   * Listens for the window being restored from maximized.
   *
   * @param event The event's name.
   * @param listener Called each time the window leaves the maximized state.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "unmaximize", listener: () => void): unknown;

  /**
   * Listens for the window entering full screen.
   *
   * @param event The event's name.
   * @param listener Called each time the window has entered full screen.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "enter-full-screen", listener: () => void): unknown;

  /**
   * Listens for the window leaving full screen.
   *
   * @param event The event's name.
   * @param listener Called each time the window has left full screen.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "leave-full-screen", listener: () => void): unknown;

  /**
   * Listens for the window's page no longer responding.
   *
   * @param event The event's name.
   * @param listener Called each time the page stops responding.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "unresponsive", listener: () => void): unknown;

  /**
   * Listens for the window's page responding again after it stopped.
   *
   * @param event The event's name.
   * @param listener Called each time the page responds again.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "responsive", listener: () => void): unknown;

  /**
   * Listens for the window being shown.
   *
   * @param event The event's name.
   * @param listener Called each time the window is shown.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "show", listener: () => void): unknown;

  /**
   * Listens for the window being hidden.
   *
   * @param event The event's name.
   * @param listener Called each time the window is hidden.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "hide", listener: () => void): unknown;

  /**
   * Listens for the window being minimized.
   *
   * @param event The event's name.
   * @param listener Called each time the window has been minimized.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "minimize", listener: () => void): unknown;

  /**
   * Listens for the window coming back from being minimized.
   *
   * @param event The event's name.
   * @param listener Called each time the window has come back.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "restore", listener: () => void): unknown;

  /**
   * Listens for the window gaining the focus.
   *
   * @param event The event's name.
   * @param listener Called each time the window gains the focus.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "focus", listener: () => void): unknown;

  /**
   * Listens for the window losing the focus.
   *
   * @param event The event's name.
   * @param listener Called each time the window loses the focus.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "blur", listener: () => void): unknown;

  /**
   * Listens for the window's page setting its title.
   *
   * @param event The event's name.
   * @param listener Called with the new title each time the page sets one.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "page-title-updated", listener: (event: IPreventableEvent, title: string) => void): unknown;

  /**
   * Listens for a command of a mouse's own program or a keyboard's browser keys, such as `browser-backward`, on Windows and Linux.
   *
   * @param event The event's name.
   * @param listener Called with the command.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "app-command", listener: (event: IPreventableEvent, command: string) => void): unknown;

  /**
   * Listens for a swipe between pages on macOS.
   *
   * @param event The event's name.
   * @param listener Called with the swipe's direction, `up`, `right`, `down` or `left`.
   * @returns Electron's own return value, which the main process does not use.
   */
  on(event: "swipe", listener: (event: IPreventableEvent, direction: string) => void): unknown;

  /**
   * Listens once for the window having closed.
   *
   * @param event The event's name.
   * @param listener Called when the window is gone.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function onGone(window: IMainProcessWindow, gone: () => void): void {
   *   window.once("closed", gone);
   * }
   * ```
   */
  once(event: "closed", listener: () => void): unknown;
}

/**
 * The parent port of an Electron utility process, through which it answers the process that started it.
 */
export interface IParentPort {
  /**
   * Sends a message to the parent process.
   *
   * @param message A structured-cloneable value.
   * @example
   * ```ts
   * import type { IParentPort } from "@noldova/desktop.electron";
   *
   * export function answer(port: IParentPort): void {
   *   port.postMessage({ processId: 4120, failure: null });
   * }
   * ```
   */
  postMessage(message: unknown): void;

  /**
   * Listens once for the parent process's next message.
   *
   * @param event The event's name.
   * @param listener Called when the message arrives.
   * @returns Electron's own return value, which the main process does not use.
   * @example
   * ```ts
   * import type { IParentPort } from "@noldova/desktop.electron";
   *
   * export function onAcknowledged(port: IParentPort, acknowledged: () => void): void {
   *   port.once("message", acknowledged);
   * }
   * ```
   */
  once(event: "message", listener: () => void): unknown;
}

/**
 * The file operations {@link PathCommand} links the command with, as Node.js's `fs/promises` provides them.
 */
export interface IPathCommandFiles {
  /**
   * Reads a file's own status, without following a link.
   *
   * @param file The file to read.
   * @returns Its status; rejects with an error whose `code` is `ENOENT` when nothing is there.
   * @example
   * ```ts
   * import type { IPathCommandFiles } from "@noldova/desktop.electron";
   *
   * export async function isLinkAsync(files: IPathCommandFiles, file: string): Promise<boolean> {
   *   return (await files.lstat(file)).isSymbolicLink();
   * }
   * ```
   */
  lstat(file: string): Promise<Stats>;

  /**
   * Reads where a link points.
   *
   * @param link The link to read.
   * @returns The path it points to.
   * @example
   * ```ts
   * import type { IPathCommandFiles } from "@noldova/desktop.electron";
   *
   * export function targetAsync(files: IPathCommandFiles): Promise<string> {
   *   return files.readlink("/usr/local/bin/noldova-desktop");
   * }
   * ```
   */
  readlink(link: string): Promise<string>;

  /**
   * Removes a file or a link.
   *
   * @param file The file to remove.
   * @returns A promise that settles once it is removed.
   * @example
   * ```ts
   * import type { IPathCommandFiles } from "@noldova/desktop.electron";
   *
   * export function unlinkAsync(files: IPathCommandFiles): Promise<void> {
   *   return files.rm("/usr/local/bin/noldova-desktop");
   * }
   * ```
   */
  rm(file: string): Promise<void>;

  /**
   * Makes a folder and any folders above it that are missing.
   *
   * @param folder The folder to make.
   * @param options Always recursive.
   * @returns The first folder it made, or `undefined` when all were there.
   * @example
   * ```ts
   * import type { IPathCommandFiles } from "@noldova/desktop.electron";
   *
   * export async function prepareAsync(files: IPathCommandFiles): Promise<void> {
   *   await files.mkdir("/usr/local/bin", { recursive: true });
   * }
   * ```
   */
  mkdir(folder: string, options: { readonly recursive: true }): Promise<string | undefined>;

  /**
   * Makes a link.
   *
   * @param target The path the link points to.
   * @param link The link to make.
   * @returns A promise that settles once the link is made; rejects with an error whose `code` of `EACCES` or `EPERM`
   * makes {@link PathCommand.installAsync} ask for an administrator.
   * @example
   * ```ts
   * import type { IPathCommandFiles } from "@noldova/desktop.electron";
   *
   * export function linkAsync(files: IPathCommandFiles): Promise<void> {
   *   return files.symlink("/Applications/Noldova Desktop Sample.app/Contents/Resources/bin/noldova-desktop", "/usr/local/bin/noldova-desktop");
   * }
   * ```
   */
  symlink(target: string, link: string): Promise<void>;
}

/**
 * How {@link ProfileFolderHost} reaches a profile's single-instance lock, as Node.js's `fs/promises` provides it.
 */
export interface IProfileLockFiles {
  /**
   * Opens the lock's file on Windows.
   *
   * @param file The file.
   * @param flags How to open it.
   * @returns A promise of the open file; rejects with code `EBUSY` while another instance holds it.
   * @example
   * ```ts
   * import type { IProfileLockFiles } from "@noldova/desktop.electron";
   *
   * export async function openAsync(locks: IProfileLockFiles, file: string): Promise<void> {
   *   await (await locks.open(file, "r+")).close();
   * }
   * ```
   */
  open(file: string, flags: string): Promise<Pick<FileHandle, "close">>;

  /**
   * Reads where the link to the lock's socket points, on macOS and Linux.
   *
   * @param link The link.
   * @returns A promise of the socket's path; rejects with code `ENOENT` when no instance holds the lock.
   * @example
   * ```ts
   * import type { IProfileLockFiles } from "@noldova/desktop.electron";
   *
   * export function socketAsync(locks: IProfileLockFiles): Promise<string> {
   *   return locks.readlink("/home/person/.noldova/desktop/main/SingletonSocket");
   * }
   * ```
   */
  readlink(link: string): Promise<string>;
}

/**
 * What the main process asks of an Electron profile's folder once Electron refused its single-instance lock, for
 * {@link RefusedStart}.
 */
export interface IProfileFolderHost {
  /**
   * Finds whether another instance holds the profile's lock.
   *
   * @param profile The profile folder.
   * @returns A promise of who holds it; it never rejects.
   * @example
   * ```ts
   * import { ProfileHolder, type IProfileFolderHost } from "@noldova/desktop.electron";
   *
   * export async function isOpenAsync(profiles: IProfileFolderHost, profile: string): Promise<boolean> {
   *   return await profiles.findHolderAsync(profile) === ProfileHolder.OtherInstance;
   * }
   * ```
   */
  findHolderAsync(profile: string): Promise<ProfileHolder>;

  /**
   * Creates the profile folder when it is missing.
   *
   * @param profile The profile folder.
   * @returns A promise that rejects with the system's error when the folder can't be created.
   * @example
   * ```ts
   * import type { IProfileFolderHost } from "@noldova/desktop.electron";
   *
   * export function createAsync(profiles: IProfileFolderHost): Promise<void> {
   *   return profiles.createAsync("/home/person/.noldova/desktop/main");
   * }
   * ```
   */
  createAsync(profile: string): Promise<void>;

  /**
   * Writes a small file in a folder and removes it.
   *
   * @param folder The profile folder, or the temporary folder, where the lock's socket goes on macOS and Linux.
   * @returns A promise that rejects with the system's error when the file can't be written.
   * @example
   * ```ts
   * import type { IProfileFolderHost } from "@noldova/desktop.electron";
   *
   * export function isWritableAsync(profiles: IProfileFolderHost, folder: string): Promise<boolean> {
   *   return profiles.tryWritingAsync(folder).then(() => true, () => false);
   * }
   * ```
   */
  tryWritingAsync(folder: string): Promise<void>;

  /**
   * Reads how much room a folder's drive has.
   *
   * @param folder The folder, which may be missing.
   * @returns A promise of the free bytes.
   * @example
   * ```ts
   * import type { IProfileFolderHost } from "@noldova/desktop.electron";
   *
   * export async function hasRoomAsync(profiles: IProfileFolderHost, folder: string): Promise<boolean> {
   *   return await profiles.readFreeBytesAsync(folder) > 100_000_000;
   * }
   * ```
   */
  readFreeBytesAsync(folder: string): Promise<number>;

  /**
   * Removes a file, or a folder with all it holds, and ignores a failure.
   *
   * @param folder The file or the folder.
   * @returns A promise that never rejects.
   * @example
   * ```ts
   * import type { IProfileFolderHost } from "@noldova/desktop.electron";
   *
   * export function forgetAsync(profiles: IProfileFolderHost, standIn: string): Promise<void> {
   *   return profiles.removeAsync(standIn);
   * }
   * ```
   */
  removeAsync(folder: string): Promise<void>;
}

/**
 * The reads the main process checks an item with before it goes to the system's trash, as Node.js's `fs/promises`
 * provides them.
 */
export interface IDiskFiles {
  /**
   * Reads a file's own status, without following it when it is a link.
   *
   * @param file The file.
   * @returns A promise of its status; rejects with code `ENOENT` when it is missing.
   * @example
   * ```ts
   * import type { IDiskFiles } from "@noldova/desktop.electron";
   *
   * export async function sizeAsync(files: IDiskFiles, file: string): Promise<number> {
   *   return (await files.lstat(file)).size;
   * }
   * ```
   */
  lstat(file: string): Promise<IDiskFileStatus>;

  /**
   * Finds a file's real path, following every link on the way.
   *
   * @param file The file.
   * @returns A promise of its real path; rejects with code `ENOENT` when it is missing.
   * @example
   * ```ts
   * import type { IDiskFiles } from "@noldova/desktop.electron";
   *
   * export function realPathAsync(files: IDiskFiles): Promise<string> {
   *   return files.realpath("/data/modules/notes");
   * }
   * ```
   */
  realpath(file: string): Promise<string>;

  /**
   * Reads the size of the volume a folder is on.
   *
   * @param folder The folder.
   * @returns A promise of the volume's size, in blocks.
   * @example
   * ```ts
   * import type { IDiskFiles } from "@noldova/desktop.electron";
   *
   * export async function volumeSizeAsync(files: IDiskFiles): Promise<number> {
   *   const { bsize, blocks } = await files.statfs("C:\\");
   *   return bsize * blocks;
   * }
   * ```
   */
  statfs(folder: string): Promise<IDiskSpace>;
}

/**
 * The part of a file's own status the main process reads before the file goes to the system's trash, as Node.js's
 * `Stats` provides it.
 */
export interface IDiskFileStatus extends IShownPathStatus {
  /**
   * The file's size in bytes.
   */
  readonly size: number;

  /**
   * The number of the volume the file is on.
   */
  readonly dev: number;
}

/**
 * The size of a volume, as Node.js's `StatsFs` provides it.
 */
export interface IDiskSpace {
  /**
   * The size of a block in bytes.
   */
  readonly bsize: number;

  /**
   * How many blocks the volume has.
   */
  readonly blocks: number;
}

/**
 * The files the main process reads and moves: those it checks a path with before it shows or opens a file, and the
 * listing and rename that put a macOS app's copy in its install folder, as Node.js's `fs/promises` provides them.
 */
export interface IMainProcessFiles extends IShownPathFiles {
  /**
   * Renames a file or folder, which fails rather than replacing a folder that holds anything.
   *
   * @param from The file or folder to rename.
   * @param to Its new path.
   * @returns A promise that resolves once it is renamed; rejects when it can't be.
   * @example
   * ```ts
   * import type { IMainProcessFiles } from "@noldova/desktop.electron";
   *
   * export function placeAsync(files: IMainProcessFiles): Promise<void> {
   *   return files.rename("/Applications/Sample Makers/.123-Sample.app", "/Applications/Sample Makers/Sample.app");
   * }
   * ```
   */
  rename(from: string, to: string): Promise<void>;

  /**
   * Lists the names of a folder's entries.
   *
   * @param folder The folder.
   * @returns A promise of the entries' names; rejects with code `ENOENT` when the folder is missing.
   * @example
   * ```ts
   * import type { IMainProcessFiles } from "@noldova/desktop.electron";
   *
   * export function listAsync(files: IMainProcessFiles): Promise<string[]> {
   *   return files.readdir("/Applications/Sample Makers");
   * }
   * ```
   */
  readdir(folder: string): Promise<string[]>;
}

/**
 * The file reads the main process checks a path with before it shows the file in its folder or opens it, as Node.js's
 * `fs/promises` provides them.
 */
export interface IShownPathFiles {
  /**
   * Reads a file's own status, without following a link.
   *
   * @param file The file to read.
   * @returns Its status; rejects when nothing can be read there.
   * @example
   * ```ts
   * import type { IShownPathFiles } from "@noldova/desktop.electron";
   *
   * export async function isLinkAsync(files: IShownPathFiles, file: string): Promise<boolean> {
   *   return (await files.lstat(file)).isSymbolicLink();
   * }
   * ```
   */
  lstat(file: string): Promise<IShownPathStatus>;

  /**
   * Reads where a link points, without looking at what is there.
   *
   * @param link The link to read.
   * @returns The path it points to, as the link holds it.
   * @example
   * ```ts
   * import type { IShownPathFiles } from "@noldova/desktop.electron";
   *
   * export function targetAsync(files: IShownPathFiles): Promise<string> {
   *   return files.readlink("/home/person/Documents/notes.md");
   * }
   * ```
   */
  readlink(link: string): Promise<string>;

  /**
   * Reads the path a file has once every link and mapped drive in it is resolved.
   *
   * @param file The file to read.
   * @returns Its real path; rejects when nothing can be read there.
   * @example
   * ```ts
   * import type { IShownPathFiles } from "@noldova/desktop.electron";
   *
   * export function realPathAsync(files: IShownPathFiles): Promise<string> {
   *   return files.realpath("Z:\\Reports\\report.pdf");
   * }
   * ```
   */
  realpath(file: string): Promise<string>;
}

/**
 * The part of a file's own status the main process reads to check a path, as Node.js's `Stats` provides it.
 */
export interface IShownPathStatus {
  /**
   * The file's kind and permission bits, as the system holds them.
   */
  readonly mode: number;

  /**
   * Whether the file is a regular file.
   *
   * @example
   * ```ts
   * import type { IShownPathStatus } from "@noldova/desktop.electron";
   *
   * export function isRegular(status: IShownPathStatus): boolean {
   *   return status.isFile();
   * }
   * ```
   */
  isFile(): boolean;

  /**
   * Whether the file is a folder.
   *
   * @example
   * ```ts
   * import type { IShownPathStatus } from "@noldova/desktop.electron";
   *
   * export function isFolder(status: IShownPathStatus): boolean {
   *   return status.isDirectory();
   * }
   * ```
   */
  isDirectory(): boolean;

  /**
   * Whether the file is a link, read without following it.
   *
   * @example
   * ```ts
   * import type { IShownPathStatus } from "@noldova/desktop.electron";
   *
   * export function isLink(status: IShownPathStatus): boolean {
   *   return status.isSymbolicLink();
   * }
   * ```
   */
  isSymbolicLink(): boolean;
}

/**
 * An Electron utility process, as the main process uses one.
 */
export interface IUtilityProcess {
  /**
   * Sends a message to the utility process; messages wait until it is ready.
   *
   * @param message A structured-cloneable value.
   * @example
   * ```ts
   * import type { IUtilityProcess } from "@noldova/desktop.electron";
   *
   * export function ask(child: IUtilityProcess): void {
   *   child.postMessage({ executable: "node", arguments: [], errorFile: "start.log", environment: {} });
   * }
   * ```
   */
  postMessage(message: unknown): void;

  /**
   * Listens once for the utility process's first message or its exit.
   *
   * @param event `message` or `exit`.
   * @param listener Receives the message, or the exit code.
   * @returns The utility process, for chaining.
   * @example
   * ```ts
   * import type { IUtilityProcess } from "@noldova/desktop.electron";
   *
   * export function watch(child: IUtilityProcess, exits: unknown[]): void {
   *   child.once("exit", code => exits.push(code));
   * }
   * ```
   */
  once(event: "message" | "exit", listener: (value: unknown) => void): this;
}

/**
 * Electron's `utilityProcess`, as the main process uses it.
 */
export interface IUtilityProcessHost {
  /**
   * Starts a utility process. Chromium's launcher gives it only the handles it lists, none of the main process's other handles.
   *
   * @param modulePath The script the utility process runs.
   * @param args The script's arguments.
   * @param options The utility process's standard streams, the name it shows in task managers, its environment and,
   * when given, the folder it starts in, which the program it starts inherits.
   * @returns The utility process.
   * @example
   * ```ts
   * import type { IUtilityProcess, IUtilityProcessHost } from "@noldova/desktop.electron";
   *
   * export function start(host: IUtilityProcessHost, script: string): IUtilityProcess {
   *   return host.fork(script, [], { stdio: "ignore", serviceName: "Example", env: process.env });
   * }
   * ```
   */
  fork(modulePath: string, args: string[], options: { stdio: "ignore"; serviceName: string; env: NodeJS.ProcessEnv; cwd?: string }): IUtilityProcess;
}

/** Receives system links and asks the operating system which app handles each web scheme. */
export interface IBrowserHost {
  /** The module that receives external links. */
  readonly moduleId: string;
  /**
   * Listens for links sent by the operating system.
   * @param receive Receives an untrusted address.
   */
  listen(receive: (address: string) => void): void;
  /**
   * Reads the two associations.
   * @param ask Whether the person requested a choice.
   * @param log Records a failure to show the system choice.
   * @returns The HTTP and HTTPS answers in that order, each null if unknown.
   */
  defaultsAsync(ask: boolean, log: (message: string) => void): Promise<readonly (boolean | null)[]>;
}

/**
 * The app's own microphone, as a hidden page of Noldova Desktop's own opens it.
 */
export interface IMicrophoneHost {
  /**
   * The scheme the hidden page is served from, registered before Electron is ready.
   */
  readonly scheme: CustomScheme;

  /**
   * The id of the module that takes the sound. The person's yes counts for this module only.
   */
  readonly receiver: string;

  /**
   * Reads whose device folder this is: the account that runs the app and the folder on this disk, as one text. The
   * person's yes counts only while the text stays the same, so a copy of the folder holds none.
   *
   * @param deviceFolder The device folder's full path.
   * @returns A promise of the text; it rejects when the folder can't be read.
   * @example
   * ```ts
   * import type { IMicrophoneHost } from "@noldova/desktop.electron";
   *
   * export function readOwnerAsync(host: IMicrophoneHost): Promise<string> {
   *   return host.readOwnerAsync("/home/ada/.notes/device");
   * }
   * ```
   */
  readOwnerAsync(deviceFolder: string): Promise<string>;

  /**
   * Opens the microphone.
   *
   * @param listener What is told when it opened, heard sound or failed.
   * @returns The open microphone.
   * @example
   * ```ts
   * import type { IMicrophoneCapture, IMicrophoneHost, IMicrophoneListener } from "@noldova/desktop.electron";
   *
   * export function open(host: IMicrophoneHost, listener: IMicrophoneListener): IMicrophoneCapture {
   *   return host.open(listener);
   * }
   * ```
   */
  open(listener: IMicrophoneListener): IMicrophoneCapture;
}

/**
 * An open microphone.
 */
export interface IMicrophoneCapture {
  /**
   * Closes it and the page that held it; its listener hears nothing more.
   *
   * @example
   * ```ts
   * import type { IMicrophoneCapture } from "@noldova/desktop.electron";
   *
   * export function close(capture: IMicrophoneCapture): void {
   *   capture.close();
   * }
   * ```
   */
  close(): void;
}

/**
 * What hears an open microphone.
 */
export interface IMicrophoneListener {
  /**
   * The microphone opened.
   *
   * @example
   * ```ts
   * import type { IMicrophoneListener } from "@noldova/desktop.electron";
   *
   * export function tellOpened(listener: IMicrophoneListener): void {
   *   listener.onOpened();
   * }
   * ```
   */
  onOpened(): void;

  /**
   * The next piece of sound.
   *
   * @param samples Signed 16-bit little-endian samples, one channel, 16,000 a second.
   *
   * @example
   * ```ts
   * import type { IMicrophoneListener } from "@noldova/desktop.electron";
   *
   * export function tellSilence(listener: IMicrophoneListener): void {
   *   listener.onSound(new Uint8Array(3_200));
   * }
   * ```
   */
  onSound(samples: Uint8Array): void;

  /**
   * The microphone couldn't open, or stopped by itself.
   *
   * @param reason Why, for the log.
   *
   * @example
   * ```ts
   * import type { IMicrophoneListener } from "@noldova/desktop.electron";
   *
   * export function tellFailed(listener: IMicrophoneListener): void {
   *   listener.onFailed("No microphone was found.");
   * }
   * ```
   */
  onFailed(reason: string): void;
}

/**
 * The parts of Electron's main-process API the main process uses, which the real modules satisfy and package tests replace
 * with fakes.
 */
export interface IElectron {
  /** Only the declared browser module accepts system links. */
  readonly browser?: IBrowserHost;

  /**
   * The app's own microphone; left out in an app that names no `desktop.product.microphoneModule`, which then never uses
   * the microphone for its own window.
   */
  readonly microphone?: IMicrophoneHost;

  /**
   * The application's lifecycle.
   */
  readonly app: IApplicationHost;

  /**
   * The main process's side of IPC.
   */
  readonly ipcMain: IIpcHost;

  /**
   * The sessions, for their permission handlers.
   */
  readonly session: ISessionHost;

  /**
   * The protocol module, for registering the scheme of files runtime parts share before the app is ready.
   */
  readonly protocol: ISchemeRegistry;

  /**
   * The application menu.
   */
  readonly menu: IMenuHost;

  /**
   * The system clipboard, for copying text the window asks to copy.
   */
  readonly clipboard: IClipboardHost;

  /**
   * The system's file manager and browser, for opening the log folder and links.
   */
  readonly shell: IShellHost;

  /**
   * Native message boxes, for a window whose page cannot draw.
   */
  readonly dialog: IDialogHost;

  /**
   * The operating system's notifications, for notifications posted while no window is focused.
   */
  readonly notifications: INotificationHost;

  /**
   * The tray, for the icon in the Windows notification area, the macOS menu bar or the Linux tray.
   */
  readonly tray: ITrayHost;

  /**
   * Electron's `globalShortcut`, for the stop key taken system-wide while an agent session is open.
   */
  readonly shortcuts: IShortcutHost;

  /**
   * The system's theme, for the window's icon and the tray icon.
   */
  readonly theme: IThemeHost;

  /**
   * Electron's `autoUpdater`, Squirrel.Mac on macOS, which installs a staged update as the main process quits.
   */
  readonly nativeUpdater: INativeUpdater;

  /**
   * The web views of the windows' module panes.
   */
  readonly webViews: IWebViewEngine;

  /**
   * Electron's `safeStorage`, for encrypting the runtime's secrets with the system's keyring.
   */
  readonly safeStorage: ISecretStorageHost;

  /**
   * Electron's `powerSaveBlocker`, which keeps the computer awake while a
   * module asks for it.
   */
  readonly powerSaveBlocker: IPowerSaveHost;

  /**
   * Electron's `powerMonitor`, which tells on macOS that the system shuts down.
   */
  readonly powerMonitor: IPowerMonitorHost;

  /**
   * The displays, for placing a window on one that shows it.
   */
  readonly screen: IDisplayHost;

  /**
   * Creates a native window.
   *
   * @param options The window's options.
   * @returns The window.
   * @example
   * ```ts
   * import type { IMainProcessWindow, IElectron } from "@noldova/desktop.electron";
   *
   * export function openHidden(electron: IElectron): IMainProcessWindow {
   *   return electron.createWindow({ width: 1280, height: 800, show: false });
   * }
   * ```
   */
  createWindow(options: BrowserWindowConstructorOptions): IMainProcessWindow;

  /**
   * Prepares a layer above a window's page, which its page then opens.
   *
   * @param window The window.
   * @returns The layer, hidden until it is shown.
   * @example
   * ```ts
   * import type { IElectron, IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function allowLayer(electron: IElectron, window: IMainProcessWindow): void {
   *   const layer = electron.createLayer(window);
   *   window.webContents.setWindowOpenHandler(() => layer.opening);
   * }
   * ```
   */
  createLayer(window: IMainProcessWindow): IWindowLayer;

  /**
   * Prepares a plain dark cover for a window's whole content. Keep it for as long as the window is open: it loads once, on
   * macOS when the window's first web view comes and otherwise at the first `showAsync`, which then gives `false`.
   *
   * @param window The window.
   * @returns The cover, hidden until it is shown.
   * @example
   * ```ts
   * import type { IElectron, IMainProcessWindow } from "@noldova/desktop.electron";
   *
   * export function coverChanges(electron: IElectron, window: IMainProcessWindow): (change: () => void) => Promise<void> {
   *   const cover = electron.createCover(window);
   *   return async change => {
   *     const isCovered = await cover.showAsync();
   *     change();
   *     if (isCovered)
   *       cover.hide();
   *   };
   * }
   * ```
   */
  createCover(window: IMainProcessWindow): IWindowCover;
}

/**
 * The exception every exception of the Electron package extends, so that a
 * caller can catch any failure the package raises in one place.
 */
export declare class ElectronException extends Exception {
  /**
   * Creates the exception.
   *
   * @param message What failed.
   * @param options The failure that caused it, if any.
   * @example
   * ```ts
   * import { ElectronException } from "@noldova/desktop.electron";
   *
   * export function fail(): never {
   *   throw new ElectronException("The main process could not finish the request.");
   * }
   * ```
   */
  public constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when this device's identity file cannot be read or holds no valid identity.
 */
export declare class DeviceIdentityException extends ElectronException {
  /**
   * The path of the identity file that cannot be read or holds no valid identity.
   */
  public readonly file: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param file The path of the identity file.
   * @param options The underlying error, if any.
   * @example
   * ```ts
   * import { DeviceIdentityException } from "@noldova/desktop.electron";
   *
   * export const failure: DeviceIdentityException = new DeviceIdentityException("/home/person/.config/noldova-desktop/device.json");
   * ```
   */
  public constructor(file: string, options?: ExceptionOptions);
}

/**
 * The engine's theme, whose `shouldUseDarkColors` stays on the Linux desktop's own look while `themeSource` gives the app's pages another one.
 * On Linux the engine no longer tells the desktop's look then, so this asks the settings portal on the session bus, through `/usr/bin/gdbus`, and
 * asks again whenever the portal signals a change. Without an answer it keeps the look the engine told last. While `themeSource` is `system`, and always on
 * Windows and macOS, it gives what the engine tells and runs nothing.
 */
export declare class DesktopTheme implements IThemeHost {
  /**
   * Creates the theme; it asks the desktop nothing until `themeSource` gives the pages a look of the app's own.
   *
   * @param theme The engine's theme, such as Electron's `nativeTheme`.
   * @param platform The platform, as `process.platform` names it.
   * @param programs Runs `gdbus`.
   * @param environment The environment `gdbus` runs in, which names the session bus.
   * @param delayAsync Waits the given milliseconds before the monitor starts again.
   * @example
   * ```ts
   * import { nativeTheme } from "electron";
   *
   * import { ChildProgramHost, DesktopTheme } from "@noldova/desktop.electron";
   *
   * export const theme: DesktopTheme = new DesktopTheme(nativeTheme, process.platform, new ChildProgramHost(process.platform, 5000), process.env,
   *   t => new Promise<void>(resolve => setTimeout(resolve, t)));
   * ```
   */
  public constructor(theme: IThemeHost, platform: string, programs: IProgramHost, environment: NodeJS.ProcessEnv, delayAsync: (milliseconds: number) => Promise<void>);

  /**
   * The look every page of the app is told, and the engine's own menus take: the system's, or always light or dark.
   */
  public get themeSource(): "system" | "light" | "dark";

  /**
   * Tells the pages another look, and on Linux starts or stops asking the desktop for its own.
   */
  public set themeSource(source: "system" | "light" | "dark");

  /**
   * Whether applications are asked for dark colors; on Linux by the desktop, whatever `themeSource` is.
   */
  public get shouldUseDarkColors(): boolean;

  /**
   * Whether the system's own surfaces, such as the Windows taskbar, are dark.
   */
  public get shouldUseDarkColorsForSystemIntegratedUI(): boolean;

  /**
   * Listens for a change of the theme, also of the Linux desktop's own look that the engine doesn't tell.
   *
   * @param event The event's name.
   * @param listener Called each time the theme changes.
   * @example
   * ```ts
   * import type { DesktopTheme } from "@noldova/desktop.electron";
   *
   * export function follow(theme: DesktopTheme, paint: (isDark: boolean) => void): void {
   *   theme.on("updated", () => paint(theme.shouldUseDarkColors));
   * }
   * ```
   */
  public on(event: "updated", listener: () => void): void;

  /**
   * Stops a listener that `on` added.
   *
   * @param event The event's name.
   * @param listener The listener to stop.
   * @example
   * ```ts
   * import type { DesktopTheme } from "@noldova/desktop.electron";
   *
   * export function stop(theme: DesktopTheme, listener: () => void): void {
   *   theme.off("updated", listener);
   * }
   * ```
   */
  public off(event: "updated", listener: () => void): void;

  /**
   * Stops asking the desktop for good, as the app quits.
   *
   * @example
   * ```ts
   * import type { DesktopTheme } from "@noldova/desktop.electron";
   *
   * export function close(theme: DesktopTheme): void {
   *   theme.release();
   * }
   * ```
   */
  public release(): void;
}

/**
 * This device's identity: a random id the main process creates once and keeps outside the data directory, so state tied
 * to a device, such as window bounds, never travels with the data.
 */
export declare class DeviceIdentity {
  /**
   * Reads the identity from the folder's `device.json`, creating the folder and a new identity when there is none.
   *
   * @param folder The folder that keeps the identity.
   * @returns A promise of the identity, a lowercase UUID.
   * @throws DeviceIdentityException as a rejection when the file cannot be read or holds no valid identity.
   * @example
   * ```ts
   * import { DeviceIdentity } from "@noldova/desktop.electron";
   *
   * export const id: string = await DeviceIdentity.readOrCreateAsync("/home/person/.local/state/noldova/desktop");
   * ```
   */
  public static readOrCreateAsync(folder: string): Promise<string>;
}

/**
 * Where the main process finds the window and its preload, and which platform it runs on.
 */
export declare class MainProcessSettings {
  /**
   * The operating system, as Node.js names it, such as `win32`, `darwin` or `linux`.
   */
  public readonly platform: string;

  /**
   * The built window's `index.html`.
   */
  public readonly windowIndexPath: string;

  /**
   * The compiled preload script the window runs before its page.
   */
  public readonly preloadPath: string;

  /**
   * Whether the app opens more than one window, as its product's `manyWindows` says; false for an app that keeps one window,
   * which offers no New Window and keeps no list of windows.
   */
  public readonly isManyWindows: boolean;

  /**
   * Whether the system can draw the window translucent: Windows 11 from build 22621 with acrylic, macOS with vibrancy, and a
   * Wayland session on Linux, whose compositor shows a transparent window; false where the window stays opaque.
   */
  public readonly canBeTranslucent: boolean;

  /**
   * Whether this instance runs elevated, as administrator, on Windows: its windows mark it in the window row, and it keeps its
   * own data directory, profile and window files; false elsewhere.
   */
  public readonly isElevated: boolean;

  /**
   * Whether the app offers Window opacity, as its product's `windowOpacity` says; on macOS only such an app's windows are created
   * so that they can turn translucent while open.
   */
  public readonly offersWindowOpacity: boolean;

  /**
   * Creates the settings.
   *
   * @param platform The operating system; not whitespace only.
   * @param windowIndexPath The built window's `index.html`; not whitespace only.
   * @param preloadPath The compiled preload script; not whitespace only.
   * @param isManyWindows Whether the app opens more than one window; false when left out.
   * @param canBeTranslucent Whether the system can draw the window translucent; false when left out.
   * @param isElevated Whether this instance runs elevated on Windows; false when left out.
   * @param offersWindowOpacity Whether the app offers Window opacity; false when left out.
   * @throws ArgumentException synchronously when a value is empty or whitespace only.
   * @example
   * ```ts
   * import { MainProcessSettings } from "@noldova/desktop.electron";
   *
   * export const settings: MainProcessSettings = new MainProcessSettings("linux", "/repository/_build/window/browser/index.html", "/repository/preload.cjs");
   * ```
   */
  public constructor(platform: string, windowIndexPath: string, preloadPath: string, isManyWindows?: boolean, canBeTranslucent?: boolean, isElevated?: boolean, offersWindowOpacity?: boolean);

  /**
   * Locates the window and the preload relative to the installed main process package.
   *
   * @param moduleDirectory The folder of the main process's compiled entry point.
   * @param platform The operating system.
   * @param isManyWindows Whether the app opens more than one window; false when left out.
   * @param canBeTranslucent Whether the system can draw the window translucent; false when left out.
   * @param isElevated Whether this instance runs elevated on Windows; false when left out.
   * @param offersWindowOpacity Whether the app offers Window opacity; false when left out.
   * @returns The settings for a build run from the repository.
   * @example
   * ```ts
   * import { MainProcessSettings } from "@noldova/desktop.electron";
   *
   * export const settings: MainProcessSettings = MainProcessSettings.fromModule("/repository/node_modules/@noldova/desktop.electron", "darwin");
   * ```
   */
  public static fromModule(moduleDirectory: string, platform: string, isManyWindows?: boolean, canBeTranslucent?: boolean, isElevated?: boolean, offersWindowOpacity?: boolean): MainProcessSettings;

  /**
   * The address of the window's `index.html` on the window page scheme, `desktop-window://app/index.html`, the only page
   * the window may show; its origin is `desktop-window://app`.
   */
  public get windowUrl(): string;

  /**
   * The folder that holds the window's `index.html`, the only folder `WindowPageServer` serves.
   */
  public get windowFolder(): string;

  /**
   * Whether the platform is macOS.
   */
  public get isMac(): boolean;
}

/**
 * The work area of one display, in screen pixels.
 */
export declare class ScreenArea {
  /**
   * The left edge.
   */
  public readonly x: number;

  /**
   * The top edge.
   */
  public readonly y: number;

  /**
   * The width.
   */
  public readonly width: number;

  /**
   * The height.
   */
  public readonly height: number;

  /**
   * Creates the area.
   *
   * @param x The left edge.
   * @param y The top edge.
   * @param width The width.
   * @param height The height.
   * @example
   * ```ts
   * import { ScreenArea } from "@noldova/desktop.electron";
   *
   * export const area: ScreenArea = new ScreenArea(0, 0, 1920, 1040);
   * ```
   */
  public constructor(x: number, y: number, width: number, height: number);

  /**
   * Makes the area of a rectangle, such as a display's work area.
   *
   * @param rectangle The rectangle.
   * @returns The area.
   * @example
   * ```ts
   * import { ScreenArea } from "@noldova/desktop.electron";
   *
   * export const area: ScreenArea = ScreenArea.of({ x: 0, y: 25, width: 1024, height: 743 });
   * ```
   */
  public static of(rectangle: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): ScreenArea;

  /**
   * Counts the pixels a rectangle shares with the area.
   *
   * @param x The rectangle's left edge.
   * @param y The rectangle's top edge.
   * @param width The rectangle's width.
   * @param height The rectangle's height.
   * @returns The number of shared pixels, 0 when the rectangle does not overlap the area.
   * @example
   * ```ts
   * import { ScreenArea } from "@noldova/desktop.electron";
   *
   * export const shared: number = new ScreenArea(0, 0, 1920, 1040).overlapArea(1900, 100, 800, 600);
   * ```
   */
  public overlapArea(x: number, y: number, width: number, height: number): number;

  /**
   * Tells whether a size fits in the area.
   *
   * @param width The width.
   * @param height The height.
   * @returns `true` when neither side is larger than the area's.
   * @example
   * ```ts
   * import { ScreenArea } from "@noldova/desktop.electron";
   *
   * export const fits: boolean = new ScreenArea(0, 25, 1024, 743).fits(1280, 800);
   * ```
   */
  public fits(width: number, height: number): boolean;
}

/**
 * The frame that sent an IPC message.
 */
export declare class SenderInfo {
  /**
   * The URL of the sending frame.
   */
  public readonly frameUrl: string;

  /**
   * Whether the frame is the window's main frame.
   */
  public readonly isTopLevel: boolean;

  /**
   * The id of the sending web contents.
   */
  public readonly contentsId: number;

  /**
   * Creates the description.
   *
   * @param frameUrl The URL of the sending frame.
   * @param isTopLevel Whether the frame is the main frame.
   * @param contentsId The id of the sending web contents.
   * @example
   * ```ts
   * import { SenderInfo } from "@noldova/desktop.electron";
   *
   * export const sender: SenderInfo = new SenderInfo("file:///repository/_build/window/browser/index.html", true, 1);
   * ```
   */
  public constructor(frameUrl: string, isTopLevel: boolean, contentsId: number);
}

/**
 * Where starting the runtime stands, with what the window shows for it: the location of data from before the shell,
 * the descriptions of an older build's work, a newer build's version, or why the runtime could not start.
 */
export declare class StartupState {
  /**
   * Where starting stands.
   */
  public readonly kind: StartupStateKind;

  /**
   * What the window shows. During startup this can include an operation, elapsed time, a visible explanation and text to reserve space for.
   */
  public readonly details: readonly string[];

  private constructor();

  /**
   * The state while starting or attaching.
   *
   * @param description The current startup operation, if known.
   * @param elapsed The time spent on that operation.
   * @param explanation The text to reserve space for during an update and whether to show it yet.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.connecting();
   * ```
   */
  public static connecting(description?: string, elapsed?: string, explanation?: StartExplanation): StartupState;

  /**
   * The state while another runtime that still holds the data directory is waited for.
   *
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.closing();
   * ```
   */
  public static closing(): StartupState;

  /**
   * The state when data from before the shell must be moved aside first.
   *
   * @param location Where the data is.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.preShellData("/home/person/.noldova/desktop");
   * ```
   */
  public static preShellData(location: string): StartupState;

  /**
   * The state when an older build's runtime has work in progress.
   *
   * @param descriptions The work.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.workInProgress(["A reply"]);
   * ```
   */
  public static workInProgress(descriptions: readonly string[]): StartupState;

  /**
   * The state while waiting for an older build's work.
   *
   * @param descriptions The work still in progress.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.waitingForWork(["A reply"]);
   * ```
   */
  public static waitingForWork(descriptions: readonly string[]): StartupState;

  /**
   * The state when a newer build's runtime owns the data directory and this build cannot start it.
   *
   * @param version The newer build's product version.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.newerBuild("2.0.0");
   * ```
   */
  public static newerBuild(version: string): StartupState;

  /**
   * The state when a runtime that doesn't answer holds the data directory.
   * Its details are the process, with its program's name when that differs from the app's, and the program's full path.
   *
   * @param leftover The runtime the person may end, or null when it could not be confirmed.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.leftoverRuntime(null);
   * ```
   */
  public static leftoverRuntime(leftover: LeftoverRuntime | null): StartupState;

  /**
   * The state when the folder with the runtime's key can't be made private to the person's account. Its detail is the folder's full path.
   *
   * @param folder The folder's full path.
   * @param isOfAnotherAccount Whether the folder belongs to another account.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.keyFolderNotPrivate("/Volumes/Shared/data", false);
   * ```
   */
  public static keyFolderNotPrivate(folder: string, isOfAnotherAccount: boolean): StartupState;

  /**
   * The state when the runtime could not be started or reached.
   *
   * @param message Why.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.failed("The runtime did not start in time.");
   * ```
   */
  public static failed(message: string): StartupState;

  /**
   * The state while Noldova Desktop Sample saves the window's work and closes for an update.
   *
   * @param version The version being installed.
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.updating("0.3.0");
   * ```
   */
  public static updating(version: string): StartupState;

  /**
   * The state once connected.
   *
   * @returns The state.
   * @example
   * ```ts
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const state: StartupState = StartupState.ready();
   * ```
   */
  public static ready(): StartupState;

  /**
   * Writes the state for the window.
   *
   * @returns The JSON form: `kind` and `details`.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { StartupState } from "@noldova/desktop.electron";
   *
   * export const json: JsonObject = StartupState.failed("The runtime did not start in time.").toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The colors and title-bar height the window painted, which the main process gives its native title bar
 * before it shows the window.
 */
export declare class WindowAppearance {
  /**
   * The window's background color.
   */
  public readonly background: string;

  /**
   * The title bar's color.
   */
  public readonly titleBar: string;

  /**
   * The title bar's text and symbol color.
   */
  public readonly titleBarText: string;

  /**
   * The title bar's height in device-independent pixels.
   */
  public readonly titleBarHeight: number;

  /**
   * Whether the page asks for a translucent window, because the person's window opacity is below 100 or a window part asks
   * for one. The main process then clears the window's background where the system can draw it translucent, and keeps it
   * opaque elsewhere.
   */
  public readonly isTranslucent: boolean;

  /**
   * Whether the page asks for the system's material, which blurs what shows through a translucent window. It is a request, not
   * what the system draws: Linux has no such material, so a translucent window always shows clear there, and a macOS window
   * that opened at full opacity keeps the material while it is translucent, until it is opened again below 100.
   */
  public readonly isBlurred: boolean;

  /**
   * Creates the appearance.
   *
   * @param background A hexadecimal, `rgb()` or `rgba()` color.
   * @param titleBar A hexadecimal, `rgb()` or `rgba()` color.
   * @param titleBarText A hexadecimal, `rgb()` or `rgba()` color.
   * @param titleBarHeight A positive whole number of pixels.
   * @param isTranslucent Whether the page asks for a translucent window; false when left out.
   * @param isBlurred Whether the page asks for the system's material behind a translucent window; true when left out.
   * @throws ArgumentException synchronously for a color in another form.
   * @throws ArgumentOutOfRangeException synchronously for a height that is not a positive integer.
   * @example
   * ```ts
   * import { WindowAppearance } from "@noldova/desktop.electron";
   *
   * export const appearance: WindowAppearance = new WindowAppearance("#181818", "#181818", "#CCCCCC", 32);
   * ```
   */
  public constructor(background: string, titleBar: string, titleBarText: string, titleBarHeight: number, isTranslucent?: boolean, isBlurred?: boolean);

  /**
   * Reads an appearance received from the window.
   *
   * @param value The untrusted message payload.
   * @returns The appearance; it asks for an opaque window when the payload has no `translucent` field, and for the material when it has no `blurred` field.
   * @throws JsonException synchronously when the payload is not an appearance, naming the field.
   * @example
   * ```ts
   * import { WindowAppearance } from "@noldova/desktop.electron";
   *
   * export const appearance: WindowAppearance = WindowAppearance.fromJson({ background: "#F8F8F8", titleBar: "#F8F8F8", titleBarText: "#1E1E1E", titleBarHeight: 32 });
   * ```
   */
  public static fromJson(value: unknown): WindowAppearance;

  /**
   * Writes the appearance as the window sends it.
   *
   * @returns The appearance as JSON.
   * @example
   * ```ts
   * import { WindowAppearance } from "@noldova/desktop.electron";
   *
   * export const message: string = JSON.stringify(new WindowAppearance("#181818", "#181818", "#CCCCCC", 32).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A window's place and size on the screen, as the main process saves and restores it.
 */
export declare class WindowState {
  /**
   * The left edge in screen pixels, or `null` to let the operating system place the window.
   */
  public readonly x: number | null;

  /**
   * The top edge in screen pixels, or `null` to let the operating system place the window.
   */
  public readonly y: number | null;

  /**
   * The width in pixels.
   */
  public readonly width: number;

  /**
   * The height in pixels.
   */
  public readonly height: number;

  /**
   * Whether the window is maximized; the other values then describe its normal bounds.
   */
  public readonly isMaximized: boolean;

  /**
   * Creates the state.
   *
   * @param x The left edge, an integer, or `null` together with `y`.
   * @param y The top edge, an integer, or `null` together with `x`.
   * @param width The width; an integer of at least the window's minimum width, 640.
   * @param height The height; an integer of at least the window's minimum height, 480.
   * @param isMaximized Whether the window is maximized.
   * @throws ArgumentException synchronously when only one coordinate is given.
   * @throws ArgumentOutOfRangeException synchronously for a coordinate that is not an integer or a size below the
   * minimum.
   * @example
   * ```ts
   * import { WindowState } from "@noldova/desktop.electron";
   *
   * export const state: WindowState = new WindowState(100, 80, 1280, 800, false);
   * ```
   */
  public constructor(x: number | null, y: number | null, width: number, height: number, isMaximized: boolean);

  /**
   * The state of a window that has not been placed yet: 1280 by 800 pixels, but no more than nine tenths of the work area
   * on each side and no less than the minimum size, where the operating system puts it.
   *
   * @param area The work area of the display the window opens on.
   * @returns The default state.
   * @example
   * ```ts
   * import { ScreenArea, WindowState } from "@noldova/desktop.electron";
   *
   * export const state: WindowState = WindowState.createDefault(new ScreenArea(0, 25, 1024, 743));
   * ```
   */
  public static createDefault(area: ScreenArea): WindowState;

  /**
   * The state of a new window opened from another: the source's size, no larger than the work area of the display that
   * shows most of the source, 32 pixels down and right of it; a side that would pass that work area's edge starts at
   * the edge instead. Not maximized.
   *
   * @param source The normal bounds of the window the new one opens from.
   * @param workAreas The work areas of every display.
   * @param primary The primary display's work area, used when no display shows the source.
   * @returns The new window's state.
   * @example
   * ```ts
   * import { ScreenArea, WindowState } from "@noldova/desktop.electron";
   *
   * export const state: WindowState = WindowState.cascadeFrom(new ScreenArea(100, 80, 1280, 800), [new ScreenArea(0, 0, 1920, 1040)],
   *   new ScreenArea(0, 0, 1920, 1040));
   * ```
   */
  public static cascadeFrom(source: ScreenArea, workAreas: readonly ScreenArea[], primary: ScreenArea): WindowState;

  /**
   * Reads a saved state, growing a size below the window's minimum to it.
   *
   * @param value The saved JSON.
   * @returns The state.
   * @throws JsonException synchronously when the value is not a valid state, naming the field.
   * @example
   * ```ts
   * import { WindowState } from "@noldova/desktop.electron";
   *
   * export const state: WindowState = WindowState.fromJson({ x: null, y: null, width: 1280, height: 800, maximized: true });
   * ```
   */
  public static fromJson(value: unknown): WindowState;

  /**
   * Places the state's bounds on the connected displays. Bounds that a display shows and that fit its work area are kept,
   * on the display that shows most of them, when at least 160 pixels of their top row lie on one work area; otherwise
   * they move by the least into that display's work area, so the window's title row stays in reach. Otherwise the window is centered on that display, or on the primary display
   * when no display shows it or it has no position; a size that fits the work area is kept, and a larger one shrinks to no
   * more than nine tenths of the work area on each side.
   *
   * @param workAreas The work areas of the connected displays.
   * @param primary The work area of the primary display.
   * @returns The bounds to apply.
   * @example
   * ```ts
   * import { ScreenArea, WindowState } from "@noldova/desktop.electron";
   *
   * const primary: ScreenArea = new ScreenArea(0, 0, 1920, 1040);
   * export const bounds: ScreenArea = new WindowState(3000, 100, 1280, 800, false).placeOn([primary], primary);
   * ```
   */
  public placeOn(workAreas: readonly ScreenArea[], primary: ScreenArea): ScreenArea;

  /**
   * Returns whether at least 160 pixels of the bounds' top row lie on one work area, so the person can reach the window's
   * title row; `false` for a state without a position.
   *
   * @param workAreas The work areas of the connected displays.
   * @returns Whether the title row is in reach.
   * @example
   * ```ts
   * import { ScreenArea, WindowState } from "@noldova/desktop.electron";
   *
   * export const isInReach: boolean = new WindowState(1910, 100, 900, 700, false).isInReach([new ScreenArea(0, 0, 1920, 1040)]);
   * ```
   */
  public isInReach(workAreas: readonly ScreenArea[]): boolean;

  /**
   * Writes the state for saving.
   *
   * @returns The state as JSON.
   * @example
   * ```ts
   * import { ScreenArea, WindowState } from "@noldova/desktop.electron";
   *
   * export const saved: string = JSON.stringify(WindowState.createDefault(new ScreenArea(0, 0, 1920, 1040)).toJson());
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Runs the command line through the app's own program in Node mode, for a package that has no command of its own, such
 * as the AppImage: `<App>.AppImage --command-line <args>` answers like the command, opening no window. The main process
 * checks for the flag before anything else, takes only the arguments after it, runs the command line to its end while
 * holding its own thread, so Chromium never goes on to set up its display, and exits with the command line's exit code.
 */
export declare class CommandLineRelay {
  /**
   * Creates the relay.
   *
   * @param run Runs the command line's process to its end, as `child_process.spawnSync` does.
   * @param program The app's program, which runs the entry with `ELECTRON_RUN_AS_NODE=1`.
   * @param entry The command line's entry script.
   * @param environment The command line's environment, to which the relay adds `ELECTRON_RUN_AS_NODE=1`.
   * @param error Where the relay writes that the command line could not start.
   * @example
   * ```ts
   * import { spawnSync } from "node:child_process";
   *
   * import { CommandLineRelay } from "@noldova/desktop.electron";
   *
   * export const relay: CommandLineRelay = new CommandLineRelay((program, args, options) => spawnSync(program, [...args], options), process.execPath,
   *   "/opt/Sample/resources/app.asar/node_modules/@noldova/desktop.cli/services/cli-entry.js", process.env, process.stderr);
   * ```
   */
  public constructor(run: (program: string, programArguments: readonly string[], options: SpawnSyncOptions) => SpawnSyncReturns<string | Buffer>, program: string, entry: string,
    environment: NodeJS.ProcessEnv, error: Writable);

  /**
   * Reads the command line's arguments from the main process's arguments.
   *
   * @param argv The main process's arguments.
   * @returns The arguments after the first `--command-line`, or `null` when there is none.
   * @example
   * ```ts
   * import { CommandLineRelay } from "@noldova/desktop.electron";
   *
   * export const commandLine: readonly string[] | null = CommandLineRelay.readArguments(process.argv);
   * ```
   */
  public static readArguments(argv: readonly string[]): readonly string[] | null;

  /**
   * Runs the command line with the arguments to its end, sharing the main process's standard input, output and error.
   *
   * @param commandArguments The command line's arguments.
   * @returns The command line's exit code; 128 plus the signal's number when a signal ended it, and 1 when it could not start or nothing says how it ended.
   * @example
   * ```ts
   * import type { CommandLineRelay } from "@noldova/desktop.electron";
   *
   * export function relayStatus(relay: CommandLineRelay): number {
   *   return relay.relay(["status", "--json"]);
   * }
   * ```
   */
  public relay(commandArguments: readonly string[]): number;
}

/**
 * Starts the main process's entry, which loads no package before it: the entry finds `--command-line` with only
 * Node's and its own package-free modules, then either loads the relay and exits with the command line's exit code,
 * or loads the app's main process. A call whose packages are missing or half installed ends with a message and exit
 * code 1, rather than leaving an app process behind.
 */
export declare class CommandLineStart {
  /**
   * Reads the command line's arguments from the main process's arguments.
   *
   * @param argv The main process's arguments.
   * @returns The arguments after the first `--command-line`, or `null` when there is none.
   * @example
   * ```ts
   * import { CommandLineStart } from "@noldova/desktop.electron";
   *
   * export const commandLine: readonly string[] | null = CommandLineStart.readArguments(process.argv);
   * ```
   */
  public static readArguments(argv: readonly string[]): readonly string[] | null;

  /**
   * Runs the command line when the arguments hold `--command-line`, and exits with its exit code, 1 when the relay
   * could not load or run, writing why; otherwise starts the app.
   *
   * @param argv The main process's arguments.
   * @param relayAsync Loads the relay, runs the command line with the arguments after the first `--command-line`
   * and returns its exit code.
   * @param startAppAsync Loads and starts the app's main process, when there is no command line.
   * @param exit Ends the main process with the command line's exit code.
   * @param error Where the start writes that the command line could not load.
   * @returns A promise that settles once the app has started, or once `exit` was called.
   * @example
   * ```ts
   * import { CommandLineStart } from "@noldova/desktop.electron";
   *
   * await CommandLineStart.startAsync(process.argv, async commandArguments => {
   *   const { relayAsync } = await import("./relay.js");
   *   return await relayAsync(commandArguments);
   * }, async () => {
   *   await import("./app-main.js");
   * }, code => process.exit(code), process.stderr);
   * ```
   */
  public static startAsync(argv: readonly string[], relayAsync: (commandArguments: readonly string[]) => Promise<number>, startAppAsync: () => Promise<void>,
    exit: (code: number) => void, error: Writable): Promise<void>;
}

/**
 * Asks one window to save before it closes, and decides whether it may close: a window that reports a failed save,
 * or a document it asked that stays open, stays open. A timeout permits closing unless the page reported unsaved text.
 * A window that holds its request is waited for past the timeout.
 */
export declare class CloseCoordinator {
  /**
   * Creates the coordinator.
   *
   * @param send Sends a close request with its id, and what it asks, to the window; returns `false` when there's nothing to ask, so the window may close.
   * @param timeout How long to wait for an answer, in milliseconds; a positive integer.
   * @throws ArgumentOutOfRangeException synchronously when the timeout is not a positive integer.
   * @example
   * ```ts
   * import { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export const coordinator: CloseCoordinator = new CloseCoordinator(() => true, 5000);
   * ```
   */
  public constructor(send: (requestId: string, kind: CloseRequestKind) => boolean, timeout: number);

  /**
   * Whether the page last reported unsaved text and hasn't gone away since.
   */
  public get hasUnsavedText(): boolean;

  /**
   * Whether the page reported unsaved text that isn't kept on the device, so ending it now loses that. Once the page was asked for its last
   * text, only the answer to that says whether it is kept.
   */
  public get losesText(): boolean;

  /**
   * The unsaved texts that ending the page now loses and the person hasn't agreed to lose, each by its registration and edit number.
   */
  public get unacceptedLosses(): readonly string[];

  /**
   * Whether the page was asked for its last text and answered, or its time to answer is over.
   */
  public get isLastTextSettled(): boolean;

  /**
   * Whether the page was not asked for its last text yet, or reported something after it answered.
   */
  public get isLastTextDue(): boolean;

  /**
   * The page's unsaved texts kept on the device since the newest close began, each only as long as it isn't edited.
   */
  public get kept(): readonly KeptModuleText[];

  /**
   * Whether the newest refusal came from a page with unsaved text that didn't answer in time, not from the page's own answer.
   */
  public get isKeptByTimeout(): boolean;

  /**
   * Whether a request waits for the person rather than for the page: a document asks them, the question about unsaved text is open, or they agreed
   * to lose that text.
   */
  public get isLeftToPerson(): boolean;

  /**
   * What the page couldn't save, from its newest answer; empty again once the next request starts.
   */
  public get failures(): readonly SaveFailure[];

  /**
   * Provides the native question for a page that reported unsaved text and timed out.
   * Without a question, or if the question fails, the window stays open.
   *
   * @param confirmAsync Asks whether to close anyway. The signal cancels an obsolete question.
   * @example
   * ```ts
   * import type { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export function keepDrafts(coordinator: CloseCoordinator): void {
   *   coordinator.onUnsavedTextTimeout(() => Promise.resolve(false));
   * }
   * ```
   */
  public onUnsavedTextTimeout(confirmAsync: (signal: AbortSignal) => Promise<boolean>): void;

  /**
   * Follows the page's reports about unsaved text, also the end of its page.
   *
   * @param onReported Called after each report, once {@link CloseCoordinator.hasUnsavedText} says so.
   * @example
   * ```ts
   * import type { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export function follow(coordinator: CloseCoordinator, tell: (hasText: boolean) => void): void {
   *   coordinator.onTextReported(() => tell(coordinator.hasUnsavedText));
   * }
   * ```
   */
  public onTextReported(onReported: () => void): void;

  /**
   * Records whether this page has unsaved text. Releasing the page clears the report.
   * `false` while the native question is open takes the question away and lets the waiting close go on.
   *
   * @param value The flag from the trusted page.
   * @param drafts The page's unsaved texts, each by its registration and edit number; without them each report names one new text.
   * @returns Whether the flag was a boolean and the texts a list of strings.
   * @example
   * ```ts
   * import type { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export function reportDraft(coordinator: CloseCoordinator): boolean {
   *   return coordinator.setUnsavedText(true);
   * }
   * ```
   */
  public setUnsavedText(value: unknown, drafts?: unknown): boolean;

  /**
   * Begins keeping the page's unsaved texts on the device.
   *
   * @param drafts All the page's unsaved texts, each by its registration and edit number, those that are kept first and in their order.
   * @returns Records what is kept once it's on the disk, and, without `drafts`, whether that is all of the page's unsaved text; a text
   * edited meanwhile doesn't count as kept, and nothing does once the attempt to close it began in ended.
   * @example
   * ```ts
   * import type { CloseCoordinator, KeptModuleText } from "@noldova/desktop.electron";
   *
   * export async function keepAsync(coordinator: CloseCoordinator, texts: readonly KeptModuleText[], write: () => Promise<void>): Promise<void> {
   *   const settle = coordinator.startKeeping();
   *   await write();
   *   settle(texts, true);
   * }
   * ```
   */
  public startKeeping(drafts?: unknown): (texts: readonly KeptModuleText[], isComplete: boolean) => void;

  /**
   * Takes one text out of {@link CloseCoordinator.kept}, because its module saved it.
   *
   * @param moduleId The module's id.
   * @param key The text's key.
   * @example
   * ```ts
   * import type { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export function forgetPlan(coordinator: CloseCoordinator): void {
   *   coordinator.forgetKept("notes", "plan");
   * }
   * ```
   */
  public forgetKept(moduleId: string, key: string): void;

  /**
   * Asks the window to save.
   *
   * @param kind What the request asks; `Close` by default.
   * @returns Whether the window may close. A timeout with unsaved text needs explicit consent,
   * shared across overlapping requests and the save phases of the same quit.
   * @example
   * ```ts
   * import { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * const coordinator = new CloseCoordinator(t => coordinator.answer(t, true), 5000);
   * export const canClose: boolean = await coordinator.requestAsync();
   * ```
   */
  public requestAsync(kind?: CloseRequestKind): Promise<boolean>;

  /**
   * Asks the page to keep its unsaved texts as they are now and to answer whether none would be lost. Without an
   * answer in time, every unsaved text it reported and didn't take back would be lost.
   *
   * @param limit How long to wait, in milliseconds; the coordinator's own time limit when left out.
   * @returns A promise that settles once the page answered the newest such question or its time is over.
   * @example
   * ```ts
   * import type { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export async function canEndAsync(coordinator: CloseCoordinator): Promise<boolean> {
   *   await coordinator.askLastTextAsync();
   *   return !coordinator.losesText;
   * }
   * ```
   */
  public askLastTextAsync(limit?: number): Promise<void>;

  /**
   * Ends the attempt to close or quit: its questions, late answers, copies and what the person agreed to lose count no more.
   *
   * @example
   * ```ts
   * import type { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export function goOn(coordinator: CloseCoordinator): void {
   *   coordinator.endAttempt();
   * }
   * ```
   */
  public endAttempt(): void;

  /**
   * Takes the window's answer to a request.
   *
   * @param requestId The request's id, as the window sent it.
   * @param isSaved Whether the window saved.
   * @param failures What the window couldn't save, as {@link SaveFailure.listFrom} reads it; nothing by default.
   * @returns `true` when the answer settled a waiting request; `false` for an unknown or late id or a malformed answer.
   * @example
   * ```ts
   * import { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export const isAccepted: boolean = new CloseCoordinator(() => true, 5000).answer("unknown", true);
   * ```
   */
  public answer(requestId: unknown, isSaved: unknown, failures?: unknown): boolean;

  /**
   * Waits past the timeout for a request, while the window asks its documents whether they may close; their questions
   * can take as long as the person does.
   *
   * @param requestId The request's id, as the window sent it.
   * @returns `true` when the request was waiting on its timeout; `false` for an unknown, settled or already held id.
   * @example
   * ```ts
   * import { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * export const isHeld: boolean = new CloseCoordinator(() => true, 5000).hold("unknown");
   * ```
   */
  public hold(requestId: unknown): boolean;

  /**
   * Releases requests awaiting the page, including held requests, when the page goes away or reloads.
   * Clears the unsaved text report and cancels any outstanding native question.
   *
   * @example
   * ```ts
   * import { CloseCoordinator } from "@noldova/desktop.electron";
   *
   * new CloseCoordinator(() => true, 5000).release();
   * ```
   */
  public release(): void;
}

/**
 * Asks in the window where an update began whether to wait for the work in progress or to stop it, listing the work by
 * data directory. Waiting keeps the list current, reading the work again each time a runtime reports a change of its
 * work or disconnects, and goes on once none is left. The question then stays in the window until it is withdrawn, so
 * the person can still choose Stop or Cancel, and work that starts meanwhile joins its list when it asks again.
 * Cancel, or a window that can no longer ask, ends the update with nothing changed.
 */
export declare class UpdateWorkQuestion implements IUpdateWorkAsker {
  /**
   * Creates the question.
   *
   * @param findPromptAsync Finds the window that asks, or `null` when none can; it is called once, for the first question.
   * @example
   * ```ts
   * import { type IQuitPrompt, UpdateWorkQuestion } from "@noldova/desktop.electron";
   *
   * export function create(prompt: IQuitPrompt): UpdateWorkQuestion {
   *   return new UpdateWorkQuestion(() => Promise.resolve(prompt));
   * }
   * ```
   */
  public constructor(findPromptAsync: () => Promise<IQuitPrompt | null>);

  /**
   * What the person has chosen so far: `Wait` from when they chose to wait, `Stop` or `Cancel` once they chose it;
   * `null` while they have chosen nothing.
   */
  public get choice(): QuitChoice | null;

  /**
   * Shows the question and settles with the person's choice. Asked again after a wait, it goes on waiting, with the new
   * list; once the person chose Stop or Cancel, it answers that at once.
   *
   * @param work The work in progress, each named with its data directory.
   * @param readWorkAsync Reads the work again while the person waits; a runtime that has gone leaves the list.
   * @param waitForChangeAsync Resolves once the work may have changed since the last reading, at once when a change
   * came meanwhile, or rejects when the signal aborts.
   * @returns A promise of the choice: `Stop`, `Cancel`, or `Wait` once the person waited until no work was left.
   * @throws Error Rejected with the error of a reading that fails while the person waits.
   * @example
   * ```ts
   * import type { QuitChoice, UpdateWorkQuestion } from "@noldova/desktop.electron";
   *
   * export function askAsync(question: UpdateWorkQuestion, readWorkAsync: () => Promise<readonly string[]>): Promise<QuitChoice> {
   *   return question.askAsync(["Indexing the project (/work/data)"], readWorkAsync, () => Promise.resolve());
   * }
   * ```
   */
  public askAsync(work: readonly string[], readWorkAsync: () => Promise<readonly string[]>, waitForChangeAsync: (signal: AbortSignal) => Promise<void>): Promise<QuitChoice>;

  /**
   * Takes the person's choice from the window that asks.
   *
   * @param prompt The window that answered.
   * @param choice `Wait`, `Stop` or `Cancel`.
   * @returns `true` when the answer was taken; `false` for another window, an unknown choice, a second Wait or a
   * question that is not shown.
   * @example
   * ```ts
   * import { type IQuitPrompt, QuitChoice, type UpdateWorkQuestion } from "@noldova/desktop.electron";
   *
   * export function stop(question: UpdateWorkQuestion, prompt: IQuitPrompt): boolean {
   *   return question.answer(prompt, QuitChoice.Stop);
   * }
   * ```
   */
  public answer(prompt: IQuitPrompt, choice: unknown): boolean;

  /**
   * Counts as Cancel once the window that asks closes, so the restart is cancelled rather than left waiting for good.
   *
   * @param prompt The window that closed; any other window changes nothing.
   * @example
   * ```ts
   * import type { IQuitPrompt, UpdateWorkQuestion } from "@noldova/desktop.electron";
   *
   * export function closed(question: UpdateWorkQuestion, prompt: IQuitPrompt): void {
   *   question.dismiss(prompt);
   * }
   * ```
   */
  public dismiss(prompt: IQuitPrompt): void;

  /**
   * Takes the question away from the window, once the work is being stopped or the update has ended.
   *
   * @example
   * ```ts
   * import type { UpdateWorkQuestion } from "@noldova/desktop.electron";
   *
   * export function end(question: UpdateWorkQuestion): void {
   *   question.withdraw();
   * }
   * ```
   */
  public withdraw(): void;
}

/**
 * Asks one window to save before Noldova Desktop Sample stops for an update, and collects what did not save: a window that is gone
 * or does not answer in time counts as not saved, since an update is never worth an unsaved change. It also asks the window to
 * save some modules before one of them is turned off; then a window that is gone holds nothing any more and counts as saved.
 */
export declare class UpdateSaveCoordinator {
  /**
   * Creates the coordinator.
   *
   * @param send Sends a save request with its id to the window, with the modules it is about, or `null` for all of them;
   * returns `false` when the window is gone.
   * @param timeout How long to wait for an answer, in milliseconds; a positive integer.
   * @throws ArgumentOutOfRangeException synchronously when the timeout is not a positive integer.
   * @example
   * ```ts
   * import { UpdateSaveCoordinator } from "@noldova/desktop.electron";
   *
   * export const coordinator: UpdateSaveCoordinator = new UpdateSaveCoordinator(() => true, 5000);
   * ```
   */
  public constructor(send: (requestId: string, moduleIds: readonly string[] | null) => boolean, timeout: number);

  /**
   * Asks the window to save.
   *
   * @param window The window's number among the main process's open windows, from 1, which names it when it is gone or
   * does not answer.
   * @returns A promise of what did not save: the window's own list, or one problem naming the window when it is gone
   * or did not answer in time; empty when everything saved.
   * @example
   * ```ts
   * import { UpdateSaveCoordinator } from "@noldova/desktop.electron";
   *
   * const coordinator = new UpdateSaveCoordinator(t => coordinator.answer(t, []), 5000);
   * export const problems: readonly string[] = await coordinator.requestAsync(1);
   * ```
   */
  public requestAsync(window: number): Promise<readonly string[]>;

  /**
   * Asks the window to save some modules' unsaved work, as before one of them is turned off.
   *
   * @param moduleIds The ids of the modules to save.
   * @returns A promise of the modules that did not save, each with its name as the title and its reason as the text: the
   * window's own list, one for each module at most, or one failure with an empty title and text when it did not answer in time; empty when
   * everything saved or the window is gone, since it then holds nothing any more.
   * @example
   * ```ts
   * import { type SaveFailure, UpdateSaveCoordinator } from "@noldova/desktop.electron";
   *
   * const coordinator: UpdateSaveCoordinator = new UpdateSaveCoordinator(t => coordinator.answer(t, []), 5000);
   * export const failures: readonly SaveFailure[] = await coordinator.requestModulesAsync(["notes"]);
   * ```
   */
  public requestModulesAsync(moduleIds: readonly string[]): Promise<readonly SaveFailure[]>;

  /**
   * Takes the window's answer to a request.
   *
   * @param requestId The request's id, as the window sent it.
   * @param problems What the window could not save: a list of texts for {@link UpdateSaveCoordinator.requestAsync}, and a list of
   * {@link SaveFailure} records, one for each module at most, for {@link UpdateSaveCoordinator.requestModulesAsync}.
   * @returns `true` when the answer settled a waiting request; `false` for an unknown or late id or a malformed answer.
   * @example
   * ```ts
   * import { type SaveFailure, UpdateSaveCoordinator } from "@noldova/desktop.electron";
   *
   * const coordinator: UpdateSaveCoordinator = new UpdateSaveCoordinator(
   *   t => coordinator.answer(t, [{ title: "Notes", text: "The disk is full.", isKept: false }]), 5000);
   * export const failures: readonly SaveFailure[] = await coordinator.requestModulesAsync(["notes"]);
   * ```
   */
  public answer(requestId: unknown, problems: unknown): boolean;

  /**
   * Settles every waiting request, as when the window is gone: {@link UpdateSaveCoordinator.requestAsync} with one problem that
   * names the window, and {@link UpdateSaveCoordinator.requestModulesAsync} with an empty list.
   *
   * @example
   * ```ts
   * import { UpdateSaveCoordinator } from "@noldova/desktop.electron";
   *
   * new UpdateSaveCoordinator(() => true, 5000).release();
   * ```
   */
  public release(): void;
}

/**
 * Fills the display with a window while a web view's page is full screen in it, and puts the window back as it was. The
 * page itself already covers the window then. On macOS that is the system's own full screen, a space of its own on
 * the window's display, so every other display keeps its menu bar and its Dock, and a plain dark cover hides the window's
 * content until it has painted at its new size, for at most 2 seconds. A window the person had already put in full screen
 * stays so.
 */
export declare class PageFullScreen {
  /**
   * Creates the state of a window with no page full screen.
   *
   * @param window The window.
   * @param bounds Keeps the window's bounds; it keeps saving those from before the page went full screen until it leaves.
   * @param platform The operating system's name, as Node reports it.
   * @param cover Hides the window's content on macOS while the system changes its size; nothing hides it when left out or
   * `null`.
   * @example
   * ```ts
   * import { type IMainProcessWindow, PageFullScreen, type WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function follow(window: IMainProcessWindow, bounds: WindowBoundsKeeper): PageFullScreen {
   *   return new PageFullScreen(window, bounds, "linux");
   * }
   * ```
   */
  public constructor(window: IMainProcessWindow, bounds: WindowBoundsKeeper, platform: string, cover?: IWindowCover | null);

  /**
   * Fills the display with the window, unless it is in full screen already; does nothing while a page is full screen.
   *
   * @param endPage Ends the page's full screen at once, without waiting for the page.
   * @param whenPaintedAsync Resolves once the page has painted at the size it has when this is called; the cover goes then.
   * Left out, the cover goes once the window's own page has painted.
   * @example
   * ```ts
   * import type { PageFullScreen } from "@noldova/desktop.electron";
   *
   * export function enter(full: PageFullScreen, endPage: () => void): void {
   *   full.enter(endPage);
   * }
   * ```
   */
  public enter(endPage: () => void, whenPaintedAsync?: () => Promise<unknown>): void;

  /**
   * Puts the window back where {@link PageFullScreen.enter} found it, maximized again when it was; does nothing when it
   * didn't fill the display. On macOS the system puts it back, with an animation: the earlier bounds are saved until that
   * has ended, or the person resizes, moves or maximizes the window. The window is then moved to them if the system left it
   * elsewhere, and a page that goes full screen meanwhile fills the display. An entry the system doesn't
   * answer within 3 seconds, with the window not full screen, counts as refused.
   *
   * @example
   * ```ts
   * import type { PageFullScreen } from "@noldova/desktop.electron";
   *
   * export function leave(full: PageFullScreen): void {
   *   full.leave();
   * }
   * ```
   */
  public leave(): void;

  /**
   * Ends the full screen of the page that is in it, when one is, as before the window asks the person something. The
   * window goes back at once, whether or not the page still answers.
   *
   * @returns `true` when a page was full screen.
   * @example
   * ```ts
   * import type { PageFullScreen } from "@noldova/desktop.electron";
   *
   * export function uncover(full: PageFullScreen): boolean {
   *   return full.end();
   * }
   * ```
   */
  public end(): boolean;
}

/**
 * One open window: it shows once its page has painted and its startup has settled, or unpainted after a limit; asks
 * its guard whether it may close, then its page to save; and keeps its bounds.
 */
export declare class OpenWindow implements IQuitPrompt {
  /**
   * The native window.
   */
  public readonly window: IMainProcessWindow;

  /**
   * The key the window's bounds and layout are kept under, which stays across restarts: `main` for the first window,
   * and `window-` and a random UUID for each other one.
   */
  public readonly key: string;

  /**
   * Asks the page to save before the window closes.
   */
  public readonly coordinator: CloseCoordinator;

  /**
   * Asks the page to save before Noldova Desktop Sample stops for an update.
   */
  public readonly updateSaves: UpdateSaveCoordinator;

  /**
   * Restores and keeps the window's bounds.
   */
  public readonly bounds: WindowBoundsKeeper;

  /**
   * Fills the display with the window while a web view's page is full screen in it.
   */
  public readonly pageFullScreen: PageFullScreen;

  /**
   * Limits how many errors from the window's page reach the main process log: ten a minute, then one notice.
   */
  public readonly errors: WindowErrorLimit;

  /**
   * The appearance the window was last painted in, or `null` until it is painted.
   */
  public appearance: WindowAppearance | null;

  /**
   * Takes charge of a window that is not yet shown.
   *
   * @param window The window, created hidden.
   * @param displays The displays, for placing restored bounds.
   * @param log Records why a window was shown unpainted and saves that failed.
   * @param guard Decides whether the window may close, or quits Noldova Desktop Sample instead.
   * @param platform The operating system's name, as Node reports it.
   * @param isWayland Whether the app runs on Wayland, whose compositor places each window it shows, so the window's bounds
   * keep the saved position rather than the system's, and `comeForward` shows a window again; false when left out.
   * @param key The key the window's bounds and layout are kept under; `main` when left out.
   * @param cover Hides the window's content on macOS while a page goes in and out of full screen; nothing hides it when left
   * out or `null`.
   * @example
   * ```ts
   * import { type ICloseGuard, type IMainProcessLog, type IMainProcessWindow, type IDisplayHost, OpenWindow } from "@noldova/desktop.electron";
   *
   * export function track(window: IMainProcessWindow, displays: IDisplayHost, log: IMainProcessLog, guard: ICloseGuard): OpenWindow {
   *   return new OpenWindow(window, displays, log, guard, "win32");
   * }
   * ```
   */
  public constructor(window: IMainProcessWindow, displays: IDisplayHost, log: IMainProcessLog, guard: ICloseGuard, platform: string, isWayland?: boolean, key?: string,
    cover?: IWindowCover | null);

  /**
   * Shows the page the question about work in progress, or takes it away.
   *
   * @param question The question, or `null` to take it away.
   * @returns Whether the page can show it: false when the window is gone or its page has crashed.
   * @example
   * ```ts
   * import { type OpenWindow, QuitQuestion } from "@noldova/desktop.electron";
   *
   * export function ask(open: OpenWindow): boolean {
   *   return open.show(new QuitQuestion(["Indexing the project"], false, false));
   * }
   * ```
   */
  public show(question: QuitQuestion | null): boolean;

  /**
   * Follows the question about work in progress, so something else can ask it when the page doesn't show it in time.
   *
   * @param onQuestion Runs with each question the page is told, and with `null` once it is taken away or the page can't
   * show it.
   * @param onQuestionShown Runs once the page has shown the question.
   * @param onPageLeft Runs when the page ends or the window loads another, which doesn't hold the question.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function follow(open: OpenWindow, asked: string[]): void {
   *   open.followQuestion(t => void asked.push(...t?.descriptions ?? []), () => void asked.splice(0), () => void asked.push("The page has gone"));
   * }
   * ```
   */
  public followQuestion(onQuestion: (question: QuitQuestion | null) => void, onQuestionShown: () => void, onPageLeft: () => void): void;

  /**
   * Notes that the page has shown the question about work in progress.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function shown(open: OpenWindow): void {
   *   open.markQuestionShown();
   * }
   * ```
   */
  public markQuestionShown(): void;

  /**
   * Tells the page that an update failed after the person chose to install it, so it shows why and offers to try again.
   *
   * @param reason Why the update failed, as the person reads it.
   * @returns Whether the page can show it: false when the window is gone or its page has crashed.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function tell(open: OpenWindow): boolean {
   *   return open.tellUpdateFailure("Another update of Noldova Desktop Sample is under way.");
   * }
   * ```
   */
  public tellUpdateFailure(reason: string): boolean;

  /**
   * Whether the window is in front, by the last `focus` or `blur` it sent; false before the first. On macOS it stays true
   * while a sheet or a panel of the app over the window has the keys.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function isInFront(open: OpenWindow): boolean {
   *   return open.isInFront;
   * }
   * ```
   */
  public get isInFront(): boolean;

  /**
   * Whether the page has really painted. It stays false for a window shown unpainted when its paint wait ran out.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function isPainted(open: OpenWindow): boolean {
   *   return open.isPagePainted;
   * }
   * ```
   */
  public get isPagePainted(): boolean;

  /**
   * Notes that the page has painted, and shows the window if its startup has settled.
   * When the window was already shown unpainted, it logs how long after opening the page painted.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function painted(open: OpenWindow): void {
   *   open.markPainted();
   * }
   * ```
   */
  public markPainted(): void;

  /**
   * Waits until the page has painted, or the window was shown unpainted.
   *
   * @returns A promise of `true` then, or `false` when the window closed first.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function readyAsync(open: OpenWindow): Promise<boolean> {
   *   return open.whenPaintedAsync();
   * }
   * ```
   */
  public whenPaintedAsync(): Promise<boolean>;

  /**
   * Waits until the page has really painted, which may come after the window was shown unpainted.
   *
   * @returns A promise of `true` then, or `false` when the window closed first.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function paintedAsync(open: OpenWindow): Promise<boolean> {
   *   return open.whenPagePaintedAsync();
   * }
   * ```
   */
  public whenPagePaintedAsync(): Promise<boolean>;

  /**
   * Keeps the path the window is to open, the one it was launched with, until its page takes it.
   *
   * @param path The file or folder's path, resolved against the folder the launch ran in.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function give(open: OpenWindow, path: string): void {
   *   open.giveOpenPath(path);
   * }
   * ```
   */
  public giveOpenPath(path: string): void;

  /**
   * Gives the page the path the window is to open, once: a page that loads again gets none.
   *
   * @returns The path, or `null` when the window has none or gave it already.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function take(open: OpenWindow): string | null {
   *   return open.takeOpenPath();
   * }
   * ```
   */
  public takeOpenPath(): string | null;

  /**
   * Keeps a command for the page to run, such as one the person chose in the tray menu, and tells the page so.
   * A page that still loads takes it once its modules are ready, after the commands given before it.
   *
   * @param command The command.
   *
   * @example
   * ```ts
   * import type { CommandRun } from "@noldova/desktop.protocol";
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function give(open: OpenWindow, command: CommandRun): void {
   *   open.giveCommand(command);
   * }
   * ```
   */
  public giveCommand(command: CommandRun): void;

  /**
   * Tells the window's page that the system's file or folder dialog a window
   * part asked for opens on this window now, so the next waiting command may
   * run though the one that asked goes on. A dialog the main process refuses,
   * such as a second one, is never told.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function tellOpened(open: OpenWindow): void {
   *   open.tellFileDialogOpened();
   * }
   * ```
   */
  public tellFileDialogOpened(): void;

  /**
   * Gives the page the next command it is to run, once, the oldest first.
   *
   * @returns The command, or `null` when the window has none left.
   *
   * @example
   * ```ts
   * import type { CommandRun } from "@noldova/desktop.protocol";
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function take(open: OpenWindow): CommandRun | null {
   *   return open.takeCommand();
   * }
   * ```
   */
  public takeCommand(): CommandRun | null;

  /**
   * Asks the page's documents that have a close check whether they may close, as a quit does before any window saves;
   * nothing saves. A crashed page counts as allowing close. A document asking holds the request until the
   * page answers, goes away or reloads. Otherwise a five-second timeout permits closing unless the page
   * reported unsaved text, in which case the person decides.
   *
   * @returns A promise of whether every document the page asked may close.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function askAsync(open: OpenWindow): Promise<boolean> {
   *   return open.askAsync();
   * }
   * ```
   */
  public askAsync(): Promise<boolean>;

  /**
   * Asks the page to save, without asking its documents, then saves the window's bounds. A page that has crashed counts as saved
   * at once. A five-second timeout with unsaved text requires consent to close, shared across the phases of one quit.
   *
   * @returns A promise of whether the page saved; a failed bounds save is logged and does not count.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function saveAsync(open: OpenWindow): Promise<boolean> {
   *   return open.saveAsync();
   * }
   * ```
   */
  public saveAsync(): Promise<boolean>;

  /**
   * Asks the window's page to save the window parts of modules that are about to be turned off.
   *
   * @param moduleIds The ids of the modules.
   * @returns A promise of the modules that did not save, each with its name as the title and its reason as the text, or one
   * failure with an empty title and text when the page doesn't answer within five seconds; empty when everything saved, or
   * when the window has shown nothing yet and holds no unsaved text.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export async function canTurnOffAsync(open: OpenWindow): Promise<boolean> {
   *   return (await open.saveModulesAsync(["clock"])).length === 0;
   * }
   * ```
   */
  public saveModulesAsync(moduleIds: readonly string[]): Promise<readonly SaveFailure[]>;

  /**
   * Whether the person is already told why this window isn't closed yet, as {@link ICloseGuard.coverAsync} says.
   *
   * @param signal Ends the wait when the second question is no longer needed.
   * @returns A promise of whether they were told.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function isCoveredAsync(open: OpenWindow): Promise<boolean> {
   *   return open.coverAsync(new AbortController().signal);
   * }
   * ```
   */
  public coverAsync(signal: AbortSignal): Promise<boolean>;

  /**
   * Closes the window at once, without its guard or another save, because Noldova Desktop Sample is exiting.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function exit(open: OpenWindow): void {
   *   open.closeNow();
   * }
   * ```
   */
  public closeNow(): void;

  /**
   * Settles the startup after a delay, whatever the runtime does by then.
   *
   * @param milliseconds The delay.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function settleSoon(open: OpenWindow): void {
   *   open.settleWithin(2_000);
   * }
   * ```
   */
  public settleWithin(milliseconds: number): void;

  /**
   * Notes that the startup has settled, and shows the window if its page has painted.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function settled(open: OpenWindow): void {
   *   open.settle();
   * }
   * ```
   */
  public settle(): void;

  /**
   * Shows the window after a limit even when its page has not painted by then, settling its startup, and records why:
   * the page is still loading, has crashed, or loaded without reporting its paint. A page that loads but whose app
   * never starts, so the window would stay blank, is loaded again, once, and the log says so; a page still loading at the
   * limit is judged when its load ends.
   *
   * @param milliseconds The limit.
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function showWithin(open: OpenWindow): void {
   *   open.showUnpaintedWithin(10_000);
   * }
   * ```
   */
  public showUnpaintedWithin(milliseconds: number): void;

  /**
   * Shows the window now, painted or not, settling its startup.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function showAtOnce(open: OpenWindow): void {
   *   open.showNow();
   * }
   * ```
   */
  public showNow(): void;

  /**
   * Brings the window forward, restoring it when minimized. A window not shown yet is left to show once it is
   * painted and settled, so focusing it never shows it early: it shows focused then, maximized when its restored
   * bounds were. On Wayland the compositor allows it only to a click that gave the app an activation token, such as
   * one on a system notification; `comeForward` needs none.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function bringForward(open: OpenWindow): void {
   *   open.focus();
   * }
   * ```
   */
  public focus(): void;

  /**
   * Brings the window forward as `focus` does, for a request that carries no activation token, such as a click in the
   * tray's menu. On Wayland a window that isn't focused is hidden and shown again, since the compositor refuses to
   * bring it forward otherwise; it keeps its size, and the compositor places it as it does a new window.
   *
   * @example
   * ```ts
   * import type { OpenWindow } from "@noldova/desktop.electron";
   *
   * export function openFromTray(open: OpenWindow): void {
   *   open.comeForward();
   * }
   * ```
   */
  public comeForward(): void;
}

/**
 * Checks the installation's launch barrier when the main process starts, before it opens a window. While another main process
 * holds the barrier, it tells the person with the operating system's message box that Noldova Desktop Sample is installing an update,
 * and the main process exits. A barrier whose holder is gone after a handoff to another version may mean an installer is
 * still running, so it asks the person and removes the barrier only when they choose to open Noldova Desktop Sample. A barrier left
 * before the handoff is removed silently, and the main process's log says so.
 */
export declare class UpdateBarrierGate {
  /**
   * Creates the gate.
   *
   * @param installation The installation whose launch barrier it checks.
   * @param productVersion The main process's product version, which settles a barrier handed off to it.
   * @param dialog Shows the operating system's message box.
   * @param log Writes a line to the main process's log.
   * @example
   * ```ts
   * import { type IDialogHost, UpdateBarrierGate } from "@noldova/desktop.electron";
   * import type { Installation } from "@noldova/desktop.runtime";
   *
   * export function create(installation: Installation, dialog: IDialogHost): UpdateBarrierGate {
   *   return new UpdateBarrierGate(installation, "0.2.0", dialog, t => console.log(t));
   * }
   * ```
   */
  public constructor(installation: Pick<Installation, "readAsync" | "readTextAsync" | "checkAsync" | "removeAsync">, productVersion: string, dialog: Pick<IDialogHost, "showMessageBox">, log: (text: string) => void);

  /**
   * Checks the barrier and, when it holds, asks as {@link askAsync} does. A barrier that cannot be read lets the
   * main process start, and the runtime's launch reports it.
   *
   * @returns A promise of `true` when the main process may start, `false` when it exits.
   * @throws Error Rejected when the message box fails or the barrier cannot be removed.
   * @example
   * ```ts
   * import type { UpdateBarrierGate } from "@noldova/desktop.electron";
   *
   * export async function startAsync(gate: UpdateBarrierGate, open: () => void): Promise<void> {
   *   if (await gate.passAsync())
   *     open();
   * }
   * ```
   */
  public passAsync(): Promise<boolean>;

  /**
   * Tells the person what a barrier means: `Held` shows that Noldova Desktop Sample is installing an update, with OK; `Unfinished`
   * asks with Quit, the default, and Open Noldova Desktop Sample; `None` asks nothing. Open Noldova Desktop Sample reads and judges the barrier
   * again, since the person may have taken minutes, and removes it only while it is unchanged: a barrier that holds
   * by then is reported as `Held` is, and one that replaced it is judged in turn. When it cannot be removed, the
   * main process's log says why and an error box tells the person that Noldova Desktop Sample will quit.
   *
   * @param status What the barrier means for this installation.
   * @returns A promise of `true` when the main process may start, `false` when it exits.
   * @throws Error Rejected when a message box fails.
   * @example
   * ```ts
   * import type { UpdateBarrierGate } from "@noldova/desktop.electron";
   * import { UpdateBarrierStatus } from "@noldova/desktop.runtime";
   *
   * export function askAsync(gate: UpdateBarrierGate): Promise<boolean> {
   *   return gate.askAsync(UpdateBarrierStatus.Unfinished);
   * }
   * ```
   */
  public askAsync(status: UpdateBarrierStatus): Promise<boolean>;
}

/**
 * Ends the main process when its main process fails with an exception it does not catch or a rejection it does not handle,
 * because its state can no longer be trusted. It records each failure with its stack and asks once, with a native
 * message box of its own, whether to restart the application or quit, exiting with 0 either way; the log folder opens on
 * request and the box asks again. Until the main process log and its folder are attached, records go redacted to standard
 * error and the box offers only restarting or quitting. Restarting relaunches the application and exits; quitting exits.
 * Both exit at once, without the windows' close guard or the quit question, which would run through the failed process;
 * work in the runtime goes on. A box that cannot be shown is recorded, and the application exits with 1. It records the
 * first 100 failures of a run and then once that more follow, so a failure that recording causes ends there.
 */
export declare class MainProcessRecovery {
  /**
   * Prepares the recovery, before anything else the main process does; the main process passes each failure to
   * {@link MainProcessRecovery.receive}.
   *
   * @param app Waits until the application is ready, relaunches it and exits.
   * @param dialog Shows the message box.
   * @param errorOutput Receives the records until a log is attached.
   * @param redactor Redacts those records.
   * @example
   * ```ts
   * import { type IApplicationHost, type IMainProcessEnvironment, type IDialogHost, MainProcessFailureKind, MainProcessRecovery } from "@noldova/desktop.electron";
   * import { DiagnosticRedactor } from "@noldova/desktop.runtime";
   *
   * export function install(app: IApplicationHost, dialog: IDialogHost, mainProcess: IMainProcessEnvironment): MainProcessRecovery {
   *   const recovery = new MainProcessRecovery(app, dialog, mainProcess.errorOutput, new DiagnosticRedactor(mainProcess.homeFolder));
   *   mainProcess.onUncaughtException(error => recovery.receive(error, MainProcessFailureKind.UncaughtException));
   *   mainProcess.onUnhandledRejection(reason => recovery.receive(reason, MainProcessFailureKind.UnhandledRejection));
   *   return recovery;
   * }
   * ```
   */
  public constructor(app: IApplicationHost, dialog: IDialogHost, errorOutput: Writable, redactor: DiagnosticRedactor);

  /**
   * Records later failures and choices in the main process log, offers its folder in the box, and releases the main process's
   * watchers and helper programs before it exits, logging a release that fails.
   *
   * @param log The main process log.
   * @param openLogFolderAsync Opens the log folder; its promise tells whether it opened.
   * @param release Stops what the main process started that would outlive it, as a quit does.
   * @example
   * ```ts
   * import type { IMainProcessLog, MainProcessRecovery } from "@noldova/desktop.electron";
   *
   * export function attach(recovery: MainProcessRecovery, log: IMainProcessLog): void {
   *   recovery.attach(log, () => Promise.resolve(true), () => undefined);
   * }
   * ```
   */
  public attach(log: IMainProcessLog, openLogFolderAsync: () => Promise<boolean>, release: () => void): void;

  /**
   * Records a failure and, for the first one, asks the person whether to restart or quit. The box shows the message
   * of an {@link UnusableFolderException} before its advice.
   *
   * @param error The error or the rejection's reason, recorded with its stack.
   * @param kind How the main process failed.
   * @example
   * ```ts
   * import { MainProcessFailureKind, type MainProcessRecovery } from "@noldova/desktop.electron";
   *
   * export function fail(recovery: MainProcessRecovery): void {
   *   recovery.receive(new Error("The main process failed."), MainProcessFailureKind.UncaughtException);
   * }
   * ```
   */
  public receive(error: unknown, kind: MainProcessFailureKind): void;
}

/**
 * Keeps a window usable when its page's renderer process is gone or stops responding. It records each episode, its
 * outcome and the person's choice in the main process log, and asks with a native message box, because the page cannot draw:
 * a gone page offers Reload or Quit, or the log folder and Quit when it went again soon after a reload, so a page that
 * fails while loading never becomes a loop; a page that stops responding offers Wait or Reload once per episode, and the
 * box closes when the page responds again. Reload ends the page's renderer and reloads once it has gone; a renderer that
 * has not gone within a limit has its process ended, and a page with no renderer process of its own to end, or whose
 * process cannot be ended, is reloaded at once.
 */
export declare class WindowRecovery {
  /**
   * Starts watching a window.
   *
   * @param open The window.
   * @param dialog Shows the message boxes.
   * @param log Records each episode, its outcome and the person's choice.
   * @param process Ends a renderer process that did not stop when asked.
   * @param quit Quits the application.
   * @param openLogFolderAsync Opens the log folder; its promise tells whether it opened.
   * @param reloadCrashLimit How soon after a reload a page that goes again is offered the log folder instead, in
   * milliseconds.
   * @param rendererEndLimit How long a renderer asked to stop may take before its process is ended, in milliseconds.
   * @param now Reads the time in milliseconds, to tell how long ago the last reload was; `Date.now` by default.
   * @example
   * ```ts
   * import { type IMainProcessLog, type IMainProcessEnvironment, type IDialogHost, type OpenWindow, WindowRecovery } from "@noldova/desktop.electron";
   *
   * export function recover(open: OpenWindow, dialog: IDialogHost, log: IMainProcessLog, mainProcess: IMainProcessEnvironment): WindowRecovery {
   *   return new WindowRecovery(open, dialog, log, mainProcess, () => process.exit(0), () => Promise.resolve(true), 10_000, 5_000);
   * }
   * ```
   */
  public constructor(
    open: OpenWindow,
    dialog: IDialogHost,
    log: IMainProcessLog,
    process: IMainProcessEnvironment,
    quit: () => void,
    openLogFolderAsync: () => Promise<boolean>,
    reloadCrashLimit: number,
    rendererEndLimit: number,
    now?: () => number);
}

/**
 * The Electron main process: one sandboxed instance with one window, which it shows once the page has painted its
 * theme, or unpainted after ten seconds, and closes once the page has saved. Closing the last window quits it, except
 * on macOS and while its tray icon shows, where it keeps running and says so once on the device; a quit saves every
 * window before it asks the runtime to stop. It records its diagnostics in `logs/main.log` once the data directory
 * is usable, and on standard error.
 */
export declare class MainProcess {
  private constructor();

  /**
   * Starts the main process: chooses the data directory and keeps Electron's profile in its `mainProcess` folder (unless
   * `--user-data-dir=` gives one), claims the single-instance lock, checks the launch barrier and, once it passes, starts
   * or attaches to the runtime at once, without waiting for Electron, which runs from the main process's program in Node
   * mode. It opens the window when Electron is ready; the window reads the start's state as it loads and gets the runtime
   * events held until then, so the window works the same whether the runtime is ready before it or after. The files it reads
   * before Electron is ready (the folders a restarted version kept, the app's icons, the checkout's path and the shipped
   * dictionaries) are read without blocking, so an ES module entry point awaits the returned promise at its top level,
   * which Electron waits for before it becomes ready.
   *
   * @param electron Electron's main-process API.
   * @param process The main process's process; `--data-dir=` in its arguments gives the data directory.
   * @param moduleUrl The URL of the main process's compiled entry point, which locates the window, the preload and, in a
   * development run, the checkout.
   * @param createLauncher Creates the runtime launcher for the chosen settings and the installation, in the device folder, that the main process's program belongs to;
   * the launcher's log is the main process's.
   * @param readDeviceAsync Reads this device's identity from a folder: the one `--device-dir=` in the process's
   * arguments gives, otherwise the operating system's local application data. A failure leaves window bounds unkept.
   * @param createDeviceFile Creates the store of one of this device's files in the same folder: `appearance.json`, the
   * last appearance preferences, which the main process reads before it opens a window, so the window's first frame already
   * has them, and keeps as the window reports them; and `device-state.json`, which records the one-time hints the
   * device has shown and the value of `desktop.trayIcon` the main process follows, so the icon starts from it;
   * `launcher-entries.json`, the modules' entries the jump list on Windows shows while the app doesn't run, which an
   * instance that runs as administrator neither reads nor writes;
   * `kept-texts.json`, the unsaved texts the modules asked to keep while a window closes or the app quits, until their
   * module has saved them;
   * `window-list.json`, the keys of the windows open at the last quit, in the order they were last focused; and
   * `window-state.json`, the first window's bounds, with `window-state-<key>.json` for each other window. It also creates
   * `window-storage.json` in the profile's folder, which records that the window's page stored its localStorage there.
   * @param createPathCommand Creates the service that links the command line on the macOS PATH for the program the
   * main process runs from; the window's "Install command in PATH" command runs it and shows what happened.
   * @param recordMainProcessAsync Records this main process in its installation, as {@link MainProcessRecord.recordAsync} does, while
   * the main process checks the launch barrier, so an update waits for it to quit. A main process it could not record is logged
   * and starts anyway.
   * @param readUpdateFeed Reads the update feed the build names, or `null` for a build that names none, whose updates stay Off.
   * A main process that doesn't run from a packaged build checks only a feed on this machine, at `127.0.0.1`, `localhost` or
   * `[::1]`; for any other feed it logs the feed's host, creates no updater and its updates stay Off.
   * @param createUpdater Creates the updater of the installation and the handoff of its platform, given the feed to check
   * and the data directory's `logs` folder for the handoff's programs, or gives `null` when the feed has no update
   * information for this platform, whose updates stay Off; the updater's log is the main process's. The
   * {@link UpdateController} it drives keeps `update-ready.json` in the installation's folder, follows
   * `desktop.updateChecks`, pushes each state on `desktop:updateState` and posts `desktop.updateReady` once over the
   * runtime connection. Before the updater starts, the handoff removes what an earlier one left. Restart to update runs
   * an {@link UpdateStop} that connects through an {@link UpdateTargetConnector}, asks section 9's question in a window
   * through an {@link UpdateWorkQuestion} and calls the handoff, with an {@link AppImageRestart} on Linux; a quit asked
   * for meanwhile, `noldova-desktop quit` included, waits until the handoff has finished or failed. Once the handoff has
   * succeeded, and only then, the main process quits without asking anything again: on macOS it closes its windows and calls
   * `nativeUpdater.quitAndInstall`, so the new version starts, and elsewhere it exits at once. When `quitAndInstall`
   * throws, Squirrel reports an `error`, or macOS hasn't quit within 10 seconds, the main process logs it, tells the person
   * that macOS installs the update but Noldova Desktop Sample can't open again by itself, and exits.
   * @param createUpdateLock Creates the lock that lets one main process of the installation check at a time; the lock's log
   * is the main process's.
   * @param tray The tray menu's items in their order, as the build's `desktop.product.tray` lists them and `ProductInfo.tray`
   * reads them, or `null` for the menu every app gets without a list: the work, the unread notifications, Stop agents, Open, Do not
   * disturb and Quit. The main process takes the stop key system-wide only when the list holds the `agents` item. Restart to update
   * stays first while an update is ready, and a separator at either end of the menu or next to another one is left out.
   * @param isManyWindows Whether the app opens more than one window, as the build's `desktop.product.manyWindows` says and
   * `ProductInfo.isManyWindows` reads it; false when left out, and the app then keeps one window, offers no New Window and keeps no
   * `window-list.json`, and launching it again brings that window forward.
   * @param offersAgentControl Whether the app offers Stop agents and Resume agents, true for an app that names a permissions module,
   * as `ProductInfo.permissionsModule` reads it; true when left out. When false, the tray menu leaves the `agents` item out, listed or
   * not, and the main process neither takes the stop key system-wide nor lists it among the app's shortcuts.
   * @param isTrayIconOnByDefault Whether the tray icon shows until the main process knows the person's choice, as
   * `ShellSettings.isTrayIconOnByDefault` says; true except on macOS when left out.
   * @param offersWindowOpacity Whether the app offers Window opacity, as the build's `desktop.product.windowOpacity` says and
   * `ProductInfo.hasWindowOpacity` reads it; false when left out, and its macOS windows are then created as ordinary ones.
   * @param fixedSettings The values of Noldova Desktop's own settings the app doesn't show, by name, as `ProductInfo.isFixed` and
   * the settings' defaults say. The start uses them, and not what the device keeps or `isTrayIconOnByDefault`, for the tray icon and for the text sizes of a
   * window's first paint; none when left out.
   * @returns Settles once the main process has started, before Electron is ready; it rejects when the data folder can't be used.
   * @example
   * ```ts
   * import { ProcessPresence, RuntimeBuild, RuntimeLauncher } from "@noldova/desktop.runtime";
   * import { MainProcess, MainProcessRecord, DeviceFileStore, DeviceIdentity, type IMainProcessEnvironment, type IElectron, PathCommand, UpdateCheckLock } from "@noldova/desktop.electron";
   *
   * export function launchAsync(electron: IElectron, process: IMainProcessEnvironment): Promise<void> {
   *   return MainProcess.startAsync(
   *     electron,
   *     process,
   *     "file:///repository/node_modules/@noldova/desktop.electron/main.js",
   *     (settings, installation, log) => new RuntimeLauncher(settings, RuntimeBuild.identity, installation, log),
   *     t => DeviceIdentity.readOrCreateAsync(t),
   *     (folder, fileName) => new DeviceFileStore(folder, fileName),
   *     t => PathCommand.forBundle(t, () => Promise.resolve()),
   *     t => MainProcessRecord.recordAsync(t, ProcessPresence.create(process.platform), process.processId),
   *     () => null,
   *     () => null,
   *     (t, log) => new UpdateCheckLock(t.folder, () => Promise.resolve(null), () => Promise.resolve(false), log));
   * }
   * ```
   */
  public static startAsync(
    electron: IElectron,
    process: IMainProcessEnvironment,
    moduleUrl: string,
    createLauncher: (settings: LaunchSettings, installation: Installation, log: (text: string) => void) => IRuntimeLauncher,
    readDeviceAsync: (folder: string) => Promise<string>,
    createDeviceFile: (folder: string, fileName: string) => IDeviceFileStore,
    createPathCommand: (executablePath: string) => PathCommand,
    recordMainProcessAsync: (installation: Installation) => Promise<boolean>,
    readUpdateFeed: () => string | null,
    createUpdater: (installation: Installation, feed: string, logsFolder: string, log: (text: string) => void) => IUpdateSetup | null,
    createUpdateLock: (installation: Installation, log: (text: string) => void) => IUpdateCheckLock,
    tray?: readonly ProductTrayItem[] | null,
    isManyWindows?: boolean,
    offersAgentControl?: boolean,
    isTrayIconOnByDefault?: boolean,
    offersWindowOpacity?: boolean,
    fixedSettings?: JsonObject): Promise<void>;
}

/**
 * Records a main process in its installation, so an update can find it while it has no runtime connection.
 */
export declare class MainProcessRecord {
  /**
   * Stamps the main process's process with its start time and records it in the installation.
   *
   * @param installation The installation the main process's program belongs to.
   * @param presence Stamps the main process's process.
   * @param processId The main process's process id.
   * @returns A promise of whether the main process was recorded; false when its process is not in the process table.
   * @throws Error Rejected when the process table cannot be read or the record cannot be written.
   * @example
   * ```ts
   * import { type Installation, ProcessPresence } from "@noldova/desktop.runtime";
   * import { MainProcessRecord } from "@noldova/desktop.electron";
   *
   * export function recordAsync(installation: Installation): Promise<boolean> {
   *   return MainProcessRecord.recordAsync(installation, ProcessPresence.create(process.platform), process.pid);
   * }
   * ```
   */
  public static recordAsync(installation: Pick<Installation, "recordMainProcessAsync">, presence: Pick<ProcessPresence, "stampAsync">, processId: number): Promise<boolean>;
}

/**
 * Quits a main process that has no runtime connection once another main process's update reaches `Closing`, or has handed
 * off to install a version other than this build's (`HandedOff`), so it does not keep running the installation's files while
 * they are replaced.
 */
export declare class UpdateBarrierWatch {
  /**
   * Creates the watch.
   *
   * @param updates The main process's side of an update: its process id, the barrier, whether the update has ended and how
   * to quit.
   * @param folder The installation's folder, which holds the barrier; the watch reads the barrier on each change in it.
   * @param isConnected Whether the main process has a runtime connection, which tells it about an update itself.
   * @param onChange Called on each change in the folder, before the barrier is read, as {@link RuntimeStartup.barrierChanged} takes it.
   * @param log Writes a line to the main process's log, such as a folder that can't be watched.
   * @param now The time in milliseconds, which bounds how long the watch checks again by itself; `Date.now` by default.
   * @param schedule Runs a check again after a delay in milliseconds and returns what cancels it; a timer that doesn't keep
   * the process running by default.
   * @param platform The platform it runs on; `process.platform` by default.
   * @example
   * ```ts
   * import { type IUpdateHost, type RuntimeStartup, UpdateBarrierWatch } from "@noldova/desktop.electron";
   *
   * export function watch(updates: IUpdateHost, folder: string, isConnected: () => boolean, startup: RuntimeStartup): UpdateBarrierWatch {
   *   return new UpdateBarrierWatch(updates, folder, isConnected, () => startup.barrierChanged(), console.error);
   * }
   * ```
   */
  public constructor(updates: Pick<IUpdateHost, "processId" | "readBarrierAsync" | "hasUpdateEndedAsync" | "quit">, folder: string, isConnected: () => boolean,
    onChange: () => void, log: (text: string) => void, now?: () => number, schedule?: (wait: number, run: () => void) => () => void, platform?: string);

  /**
   * Checks the barrier once and, while the main process has no runtime connection, follows the installation's folder and checks
   * the barrier on each change in it; starting it again changes nothing. A folder that can't be followed is written to the log
   * once, and is tried again after the next {@link UpdateBarrierWatch.pause}.
   *
   * @example
   * ```ts
   * import type { UpdateBarrierWatch } from "@noldova/desktop.electron";
   *
   * export function begin(watch: UpdateBarrierWatch): void {
   *   watch.start();
   * }
   * ```
   */
  public start(): void;

  /**
   * Leaves the installation's folder alone, for when the main process has a runtime connection, until
   * {@link UpdateBarrierWatch.checkAsync} finds that connection lost.
   *
   * @example
   * ```ts
   * import type { UpdateBarrierWatch } from "@noldova/desktop.electron";
   *
   * export function connect(watch: UpdateBarrierWatch): void {
   *   watch.pause();
   * }
   * ```
   */
  public pause(): void;

  /**
   * Stops watching the installation's folder, and cancels a check waiting to run again. A check still running when the watch
   * stops quits nothing and doesn't run again; starting the watch again lifts this.
   *
   * @example
   * ```ts
   * import type { UpdateBarrierWatch } from "@noldova/desktop.electron";
   *
   * export function end(watch: UpdateBarrierWatch): void {
   *   watch.stop();
   * }
   * ```
   */
  public stop(): void;

  /**
   * Checks the barrier once, unless the main process is connected; a check asked for while one is running makes that one
   * check again when it ends. It quits the main process, and stops, when the barrier is `Closing`, or `HandedOff` for a version
   * other than this build's, for another main process whose update has not ended; a barrier it cannot read, or an update it cannot tell has ended, keeps the main process running for now and writes the error to
   * the log. After a file-system failure that can pass, such as `EPERM` or `EBUSY`, it checks again by itself, 0.1 s later
   * and then twice as long after each of its own checks that fails, until a check succeeds, the main process is connected
   * again or the watch stops. A check asked for while one waits to run again only logs its failure. It gives up, and logs that
   * it did, when the 4th of its own checks fails or 5 s after the first failure; a check asked for later, such as when the
   * runtime is lost again or the folder changes, that fails starts a new round of checks again. Any other failure, such as a barrier that is not JSON, is not checked again by itself.
   *
   * @returns A promise of whether it quit the main process.
   * @example
   * ```ts
   * import type { UpdateBarrierWatch } from "@noldova/desktop.electron";
   *
   * export function checkAsync(watch: UpdateBarrierWatch): Promise<boolean> {
   *   return watch.checkAsync();
   * }
   * ```
   */
  public checkAsync(): Promise<boolean>;
}

/**
 * One JSON object the main process keeps for this device in a file outside the data directory, such as the last appearance
 * preferences, so the next start has it before it reaches the runtime.
 */
export interface IDeviceFileStore {
  /**
   * Reads the object kept last.
   *
   * @returns A promise of the object, or `null` when none is kept; it rejects when the kept file cannot be read.
   * @example
   * ```ts
   * import type { IDeviceFileStore } from "@noldova/desktop.electron";
   *
   * export async function hasAppearanceAsync(store: IDeviceFileStore): Promise<boolean> {
   *   return await store.readAsync() !== null;
   * }
   * ```
   */
  readAsync(): Promise<JsonObject | null>;

  /**
   * Keeps the object, replacing the one kept before; writes happen one at a time, in order.
   *
   * @param value The object to keep.
   * @param isLasting Whether the promise waits until the disk itself has the bytes, so they outlast the computer going down; `false` by default.
   * @returns A promise that settles once it is kept.
   * @example
   * ```ts
   * import type { IDeviceFileStore } from "@noldova/desktop.electron";
   *
   * export function keepDarkAsync(store: IDeviceFileStore): Promise<void> {
   *   return store.writeAsync({ "desktop.mode": "Dark" });
   * }
   * ```
   */
  writeAsync(value: JsonObject, isLasting?: boolean): Promise<void>;

  /**
   * Removes the kept object, after any write still in progress; nothing kept is not a failure.
   *
   * @returns A promise that settles once it is removed.
   * @example
   * ```ts
   * import type { IDeviceFileStore } from "@noldova/desktop.electron";
   *
   * export function forgetAsync(store: IDeviceFileStore): Promise<void> {
   *   return store.deleteAsync();
   * }
   * ```
   */
  deleteAsync(): Promise<void>;
}

/**
 * Puts the dictionaries that ship with the main process where Electron's spell checker finds them.
 */
export declare class SpellingDictionaries {
  /**
   * Puts each dictionary the folder's `dictionaries.json` lists into the profile's `Dictionaries` folder, where
   * Electron's spell checker finds it, unless it is already there. It runs before the application is ready, because
   * Electron reads that folder as it becomes ready, and without blocking the main process. A dictionary whose entry is
   * not valid or whose file cannot be copied is left out and logged.
   *
   * @param sourceFolder The folder of the shipped dictionaries.
   * @param profileFolder The profile folder, Electron's `userData`.
   * @param log Receives each line to log.
   * @returns The languages of the dictionaries in the profile, in the list's order; none when the list cannot be read.
   * @example
   * ```ts
   * import { SpellingDictionaries } from "@noldova/desktop.electron";
   *
   * export function installAsync(profile: string): Promise<readonly string[]> {
   *   return SpellingDictionaries.installAsync("/opt/noldova-desktop/assets/dictionaries", profile, line => console.error(line));
   * }
   * ```
   */
  public static installAsync(sourceFolder: string, profileFolder: string, log: (text: string) => void): Promise<readonly string[]>;

  /**
   * Gives the profile's `Dictionaries` folder as a `file:` URL ending in a slash, the address the spell checker gives
   * Chromium for downloads. Chromium cannot download from a `file:` URL, so a missing dictionary fails at once without
   * a connection, and no local process can answer in its place as one listening on a loopback port could.
   *
   * @param profileFolder The profile folder, Electron's `userData`.
   * @returns The folder's `file:` URL with a trailing slash.
   * @example
   * ```ts
   * import { SpellingDictionaries } from "@noldova/desktop.electron";
   *
   * export function addressOf(profile: string): string {
   *   return SpellingDictionaries.addressOf(profile);
   * }
   * ```
   */
  public static addressOf(profileFolder: string): string;
}

/**
 * Applies the spelling settings to the window's session. On Windows and Linux it checks only in shipped languages and
 * points the dictionary download address at the profile's own dictionary folder as a `file:` URL, from which Chromium
 * cannot download, so a dictionary is never downloaded; on macOS the system checker chooses the languages and only
 * checking on or off applies.
 */
export declare class SpellChecker {
  /**
   * Creates the spell checker.
   *
   * @param host Gives the session once the application is ready.
   * @param languages The shipped languages in the profile, in their order.
   * @param address The dictionary download address, the profile's own dictionary folder as a `file:` URL, which Chromium cannot download from.
   * @param platform The operating system, as `process.platform` names it.
   * @param readSystemLanguages Lists the operating system's preferred languages.
   * @param log Receives each line to log.
   * @example
   * ```ts
   * import { type ISpellCheckHost, SpellChecker } from "@noldova/desktop.electron";
   *
   * export function create(session: ISpellCheckHost): SpellChecker {
   *   return new SpellChecker(() => session, ["en-US"], "file:///home/person/.noldova-desktop/mainProcess/Dictionaries/", "linux", () => ["en-US"], line => console.error(line));
   * }
   * ```
   */
  public constructor(host: () => ISpellCheckHost, languages: readonly string[], address: string, platform: string, readSystemLanguages: () => readonly string[], log: (text: string) => void);

  /**
   * Points the dictionary download at the profile's own dictionary folder and checks in the languages an empty choice means, before any window opens.
   *
   * @example
   * ```ts
   * import type { SpellChecker } from "@noldova/desktop.electron";
   *
   * export function start(checker: SpellChecker): void {
   *   checker.start();
   * }
   * ```
   */
  public start(): void;

  /**
   * Turns checking on or off and checks in the chosen languages that ship, in their shipped order. With none of them,
   * it checks in the operating system's languages that ship, or else in the first shipped language. A language list
   * the session refuses is logged.
   *
   * @param isChecking Whether misspelled words are marked.
   * @param chosen The chosen language tags.
   * @example
   * ```ts
   * import type { SpellChecker } from "@noldova/desktop.electron";
   *
   * export function checkInEnglish(checker: SpellChecker): void {
   *   checker.apply(true, ["en-US"]);
   * }
   * ```
   */
  public apply(isChecking: boolean, chosen: readonly string[]): void;

  /**
   * Keeps another session's spell checking on the same settings: it gets them now, once the window has sent them, and at each later change.
   *
   * @param host The session to keep, such as a web view's profile.
   * @example
   * ```ts
   * import type { ISpellCheckHost, SpellChecker } from "@noldova/desktop.electron";
   *
   * export function checkToo(checker: SpellChecker, profile: ISpellCheckHost): void {
   *   checker.follow(profile);
   * }
   * ```
   */
  public follow(host: ISpellCheckHost): void;

  /**
   * Adds a word to the session's dictionary on every platform. On Linux that dictionary is Noldova Desktop Sample's own file in the
   * profile; on Windows and macOS it is the system's user dictionary, which other applications share.
   *
   * @param word The word to add.
   * @returns Whether the session took the word.
   * @example
   * ```ts
   * import type { SpellChecker } from "@noldova/desktop.electron";
   *
   * export function learn(checker: SpellChecker): boolean {
   *   return checker.addWord("Noldova Desktop Sample");
   * }
   * ```
   */
  public addWord(word: string): boolean;

  /**
   * Describes what the window may offer.
   *
   * @returns `languages`, the shipped languages, none on macOS; and `fallback`, the language an empty choice checks in
   * when none of the operating system's languages ships, or `null`.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { SpellChecker } from "@noldova/desktop.electron";
   *
   * export function describe(checker: SpellChecker): JsonObject {
   *   return checker.toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Keeps the device's own state in one keyed device file: the one-time hints it has shown, such as where Noldova Desktop Sample went
 * when its last window closed into the tray, and the tray icon setting the main process follows, written as it changes. It
 * reads the file once and writes one change at a time, so changes never overwrite each other.
 */
export declare class DeviceState {
  /**
   * Creates the state.
   *
   * @param store The device file that holds the state, keyed by name.
   * @param log Records a file that cannot be read or written.
   * @example
   * ```ts
   * import { DeviceFileStore, DeviceState } from "@noldova/desktop.electron";
   *
   * export const state: DeviceState = new DeviceState(new DeviceFileStore("/home/person/.local/state/noldova/desktop", "device-state.json"), console.error);
   * ```
   */
  public constructor(store: IDeviceFileStore, log: (text: string) => void);

  /**
   * Reads the state, from the file the first time and from memory after that. A file that is missing or damaged counts as
   * empty. One that cannot be read now does too, but is read again the next time and never written over until then.
   *
   * @returns A promise of the state, which never rejects.
   * @example
   * ```ts
   * import type { DeviceState } from "@noldova/desktop.electron";
   *
   * export async function readTrayIconAsync(state: DeviceState): Promise<unknown> {
   *   return (await state.readAsync())["trayIcon"];
   * }
   * ```
   */
  public readAsync(): Promise<JsonObject>;

  /**
   * Shows a hint unless this device has shown it before, then records that it has; a hint is tried at most once a
   * run, and one that could not show is not recorded.
   *
   * @param key The hint's name in the state, such as `trayCloseHintShown`.
   * @param showAsync Shows the hint and resolves to whether the operating system showed it.
   * @returns A promise that settles once the hint is recorded or left alone.
   * @example
   * ```ts
   * import type { DeviceState } from "@noldova/desktop.electron";
   *
   * export function hintAsync(state: DeviceState): Promise<void> {
   *   return state.showOnceAsync("trayCloseHintShown", () => Promise.resolve(true));
   * }
   * ```
   */
  public showOnceAsync(key: string, showAsync: () => Promise<boolean>): Promise<void>;

  /**
   * Records a value under a key, after any change already being written; a failed write is logged.
   *
   * @param key The value's name in the state, such as `trayIcon`.
   * @param value The value.
   * @returns A promise that settles once the value is written or its failure logged.
   * @example
   * ```ts
   * import type { DeviceState } from "@noldova/desktop.electron";
   *
   * export function rememberAsync(state: DeviceState, isShown: boolean): Promise<void> {
   *   return state.rememberAsync("trayIcon", isShown);
   * }
   * ```
   */
  public rememberAsync(key: string, value: JsonValue): Promise<void>;
}

/**
 * The modules' unsaved texts that a window hands over when a quit or a close can't wait for the modules to save, in one file on the device.
 * Every method takes what a page sent, and answers nothing to a page that isn't trusted.
 */
export declare class KeptTexts {
  /**
   * Creates the keeper.
   *
   * @param store The file.
   * @param log Writes a line to the main process's log; no line holds any of the texts.
   * @param onKept Runs once a window's texts are on the disk, and once it's known that they can't be kept.
   * @param isOpen Whether a window with a key is open.
   * @example
   * ```ts
   * import { DeviceFileStore, KeptTexts } from "@noldova/desktop.electron";
   *
   * export const texts: KeptTexts = new KeptTexts(new DeviceFileStore("/home/person/.local/state/noldova/desktop", "kept-texts.json"), () => undefined, () => undefined, () => false);
   * ```
   */
  public constructor(store: IDeviceFileStore, log: (text: string) => void, onKept: (open: OpenWindow) => void, isOpen: (windowKey: string) => boolean);

  /**
   * Keeps a window's texts beside those kept before; the window's own one under the same module and key is replaced, and another window's stays. At most 100
   * are kept. A write that fails leaves what was there, and none of the window's texts counts as kept then.
   *
   * @param open The trusted window, or `null` when the sender isn't trusted.
   * @param value The texts, each as {@link KeptModuleText.toJson} writes it.
   * @param isComplete Whether they are all of the page's unsaved text; an empty list with `false` says that none of it can be kept.
   * @param drafts All the page's unsaved texts, each by its registration and edit number, those in `value` first and in its order; `isComplete` alone counts without them.
   * @returns A promise of whether they are on the disk.
   * @example
   * ```ts
   * import type { KeptModuleText, KeptTexts, OpenWindow } from "@noldova/desktop.electron";
   *
   * export function keepAsync(texts: KeptTexts, open: OpenWindow, kept: KeptModuleText): Promise<boolean> {
   *   return texts.keepAsync(open, [kept.toJson()], true);
   * }
   * ```
   */
  public keepAsync(open: OpenWindow | null, value: unknown, isComplete: unknown, drafts?: unknown): Promise<boolean>;

  /**
   * Reads the texts kept for one module by this window, and by windows that aren't open any more. Two windows may have kept one under the same key.
   *
   * @param open The trusted window, or `null` when the sender isn't trusted.
   * @param moduleId The module's id.
   * @returns A promise of the texts in the wire form of `KeptText`; none when the file can't be read.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { KeptTexts, OpenWindow } from "@noldova/desktop.electron";
   *
   * export function readAsync(texts: KeptTexts, open: OpenWindow): Promise<readonly JsonObject[]> {
   *   return texts.readAsync(open, "notes");
   * }
   * ```
   */
  public readAsync(open: OpenWindow | null, moduleId: unknown): Promise<readonly JsonObject[]>;

  /**
   * Removes the texts of a key that {@link KeptTexts.readAsync} gives this window, because their module saved or discarded them. The file goes with the last one.
   *
   * @param open The trusted window, or `null` when the sender isn't trusted.
   * @param moduleId The module's id.
   * @param key The text's key.
   * @returns A promise of whether the device no longer has them.
   * @example
   * ```ts
   * import type { KeptTexts, OpenWindow } from "@noldova/desktop.electron";
   *
   * export function forgetAsync(texts: KeptTexts, open: OpenWindow): Promise<boolean> {
   *   return texts.forgetAsync(open, "notes", "plan");
   * }
   * ```
   */
  public forgetAsync(open: OpenWindow | null, moduleId: unknown, key: unknown): Promise<boolean>;
}

/**
 * Keeps one JSON object in a named file in a device folder, writing a temporary file and renaming it so an interrupted
 * write never leaves a partial file.
 */
export declare class DeviceFileStore implements IDeviceFileStore {
  /**
   * Creates the store.
   *
   * @param folder The device folder.
   * @param fileName The file's name in the folder, such as `appearance.json`.
   * @throws {ArgumentException} When the file name is empty or whitespace.
   * @example
   * ```ts
   * import { DeviceFileStore } from "@noldova/desktop.electron";
   *
   * export const store: DeviceFileStore = new DeviceFileStore("/home/person/.local/state/noldova/desktop", "appearance.json");
   * ```
   */
  public constructor(folder: string, fileName: string);

  /**
   * Reads the object kept last, after any write still in progress. A read that fails is tried again twice, shortly after.
   *
   * @returns A promise of the object, or `null` when the file does not exist; it rejects when the file is there but cannot be read.
   * @throws {JsonException} Asynchronously when the file is not JSON or holds JSON that is not an object.
   * @example
   * ```ts
   * import { DeviceFileStore } from "@noldova/desktop.electron";
   *
   * export function readAsync(folder: string): Promise<unknown> {
   *   return new DeviceFileStore(folder, "appearance.json").readAsync();
   * }
   * ```
   */
  public readAsync(): Promise<JsonObject | null>;

  /**
   * Keeps the object, after any write still in progress, creating the folder when needed. Only the person's own account can read the file.
   *
   * @param value The object to keep.
   * @param isLasting Whether the promise waits until the disk itself has the bytes, so they outlast the computer going down; `false` by default.
   * @returns A promise that settles once it is kept, and rejects when it could not be written.
   * @example
   * ```ts
   * import { DeviceFileStore } from "@noldova/desktop.electron";
   *
   * export function keepAsync(folder: string): Promise<void> {
   *   return new DeviceFileStore(folder, "appearance.json").writeAsync({ "desktop.mode": "Light" });
   * }
   * ```
   */
  public writeAsync(value: JsonObject, isLasting?: boolean): Promise<void>;

  /**
   * Removes the kept file, after any write still in progress; a missing file is not a failure.
   *
   * @returns A promise that settles once it is removed, and rejects when it could not be.
   * @example
   * ```ts
   * import { DeviceFileStore } from "@noldova/desktop.electron";
   *
   * export function forgetAsync(folder: string): Promise<void> {
   *   return new DeviceFileStore(folder, "update-ready.json").deleteAsync();
   * }
   * ```
   */
  public deleteAsync(): Promise<void>;
}

/**
 * Starts or attaches to the runtime and turns each refusal into a {@link StartupState} the window shows, then carries
 * out the person's choice: move data from before the shell aside, wait for or stop an older build's work, or try again.
 */
export declare class RuntimeStartup {
  /**
   * Creates the startup.
   *
   * @param launcher Starts or attaches to the runtime.
   * @param publish Receives each new state.
   * @param handOver Hands the person over to a newer build; returns `false` when this build cannot, so the window
   * shows {@link StartupStateKind.NewerBuild}.
   * @param waitInterval How long to pause between attempts while waiting for an older build's work, in milliseconds.
   * @param forward Receives each event the runtime sends on the current connection.
   * @param log Receives each launch or connection failure, and the full description of any other failure.
   * @param now Reads the current time, in milliseconds.
   * @param wait Resolves after the given number of milliseconds, or rejects once the signal aborts.
   * @param updates Reads the launch barrier, saves the windows and quits, while it follows an update.
   * @param showFolder Shows a folder in the system's file manager. Defaults to showing nothing.
   * @example
   * ```ts
   * import { setTimeout as delay } from "node:timers/promises";
   *
   * import { type IRuntimeLauncher, type IUpdateHost, RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export function create(launcher: IRuntimeLauncher, updates: IUpdateHost): RuntimeStartup {
   *   return new RuntimeStartup(
   *     launcher, state => console.log(state.kind), () => false, 2000, event => console.log(event.name.text), message => console.error(message),
   *     Date.now, (milliseconds, signal) => delay(milliseconds, undefined, { signal }), updates);
   * }
   * ```
   */
  public constructor(
    launcher: IRuntimeLauncher,
    publish: (state: StartupState) => void,
    handOver: (handover: RuntimeHandover) => boolean,
    waitInterval: number,
    forward: (event: Event) => void,
    log: (message: string) => void,
    now: () => number,
    wait: (milliseconds: number, signal: AbortSignal) => Promise<void>,
    updates: IUpdateHost,
    showFolder?: (folder: string) => void);

  /**
   * The latest state.
   */
  public get current(): StartupState;

  /**
   * The connection to the runtime while the state is {@link StartupStateKind.Ready}; otherwise `null`.
   */
  public get connection(): IRuntimeConnection | null;

  /**
   * Starts or attaches to the runtime, stopping an older build's runtime only when it is idle. Reconnects when the
   * runtime disconnects until {@link close}. A connection that ends within 30 seconds of being ready ends soon: after
   * the first such end in a row it reconnects at once, then after 1, 2, 4 and 8 seconds, and the sixth is logged and
   * shown as a failure with its cause and an offer to try again, which counts afresh. A start or reconnection that
   * fails for any reason other than data from before the shell, an older build's work or a newer build is logged, an
   * unexpected failure in full, and shows the failure with an offer to try again. A connection that replaces the
   * current one, as when it starts again while ready, closes the one it replaces, whose end then reconnects nothing.
   *
   * When the runtime announces `desktop.updating`, the state becomes {@link StartupStateKind.Updating} with the version
   * the launch barrier names, the windows save, and the runtime is told what did not save with `desktop.updateSaved`;
   * `desktop.updateEnded` makes it ready again. A runtime that disconnects meanwhile is not reconnected: it checks at
   * once whether the update has ended, again at once on each {@link barrierChanged}, a change it keeps when it comes
   * during a check, and again every second, since the barrier's holder can end without changing the barrier and Node
   * can't wait for the exit of a process it didn't start; it reconnects once the update has ended, and
   * {@link UpdateBarrierWatch} quits the main process once the barrier is `Closing`, or `HandedOff` for a version other than this
   * build's, and held by another main process.
   *
   * @returns A promise that settles once the state is ready or shows why not.
   * @example
   * ```ts
   * import type { RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export async function startAsync(startup: RuntimeStartup): Promise<void> {
   *   await startup.startAsync();
   * }
   * ```
   */
  public startAsync(): Promise<void>;

  /**
   * Carries out the person's choice when it fits the current state: `moveAside` for data from before the shell,
   * `stopWork` or `wait` for an older build's work, and `retry` after a failure. The state is
   * {@link StartupStateKind.Connecting} while a choice attaches, so a second choice made meanwhile, such as `wait`
   * twice, does not fit and attaches nothing.
   *
   * @param action The choice, as the window sends it.
   * @returns A promise of `true` once the choice is carried out, or `false` when it does not fit the state.
   * @example
   * ```ts
   * import type { RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export function moveAsideAsync(startup: RuntimeStartup): Promise<boolean> {
   *   return startup.actAsync("moveAside");
   * }
   * ```
   */
  public actAsync(action: unknown): Promise<boolean>;

  /**
   * Waits for the runtime to give up the data directory and ends it and the processes it started when it doesn't, as
   * `IRuntimeLauncher.endUnstoppedAsync` does; the main process calls it as it quits, after the runtime was asked to stop.
   * The connection stays open meanwhile, so the runtime can still answer the settings it saves before it ends, and is then
   * closed as {@link close} does. No new connection follows when the runtime ends it.
   *
   * @param cancelled Ends the wait without ending anything, because the person cancelled the quit. With it, the connection isn't closed at the end, and
   * a new one follows a runtime that ended only once {@link resume} is called.
   * @returns A promise of whether a runtime was ended.
   * @throws The rejections of `IRuntimeLauncher.endUnstoppedAsync`.
   * @example
   * ```ts
   * import type { RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export function endAsync(startup: RuntimeStartup): Promise<boolean> {
   *   return startup.endUnstoppedAsync();
   * }
   * ```
   */
  public endUnstoppedAsync(cancelled?: AbortSignal): Promise<boolean>;

  /**
   * Goes on after a cancelled quit: when the runtime ended while {@link endUnstoppedAsync} waited, it is started and connected again, and otherwise nothing changes.
   *
   * @example
   * ```ts
   * import type { RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export function cancelled(startup: RuntimeStartup): void {
   *   startup.resume();
   * }
   * ```
   */
  public resume(): void;

  /**
   * Closes the connection as {@link close} does and ends the runtime and the processes it started without waiting for them, as
   * `IRuntimeLauncher.endNowAsync` does; the main process calls it when the person quits now.
   *
   * @returns A promise of whether a runtime was ended.
   * @throws The rejections of `IRuntimeLauncher.endNowAsync`.
   * @example
   * ```ts
   * import type { RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export function endNowAsync(startup: RuntimeStartup): Promise<boolean> {
   *   return startup.endNowAsync();
   * }
   * ```
   */
  public endNowAsync(): Promise<boolean>;

  /**
   * Tells it that the installation's folder, which holds the launch barrier, changed, so a runtime gone during an
   * update is checked for again at once.
   *
   * @example
   * ```ts
   * import type { RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export function follow(startup: RuntimeStartup): void {
   *   startup.barrierChanged();
   * }
   * ```
   */
  public barrierChanged(): void;

  /**
   * Closes the connection and stops reconnecting and waiting, ending a wait at once.
   *
   * @example
   * ```ts
   * import type { RuntimeStartup } from "@noldova/desktop.electron";
   *
   * export function quit(startup: RuntimeStartup): void {
   *   startup.close();
   * }
   * ```
   */
  public close(): void;
}

/**
 * Judges a web view's addresses against its allowed origins. The address checks hold for every request of the view's profile: the URL
 * parses, is at most 32768 characters long, has a web scheme and no credentials, isn't link-local, unspecified or one of the app's own
 * loopback endpoints, and reaches a loopback or private host only when an exact allowed origin names it; a WebSocket connects only to an
 * allowed origin. An unlimited check, for an app without agents, refuses no kind of address but the app's own endpoints.
 * The navigation checks add that a page or a frame loads only an allowed origin, or the empty page.
 */
export declare class WebViewOriginCheck {
  /**
   * Creates the check.
   *
   * @param localOrigins The origins the app's settings mark as local addresses, which may connect to a loopback or private address; none by
   * default.
   * @param neverAllowedPorts The loopback ports of the app's own endpoints, refused even when an allowed origin names them, or a function
   * read at each check that answers them, or `null` while they are unknown, when every loopback port is refused; none by default.
   * @param areSitesOpen Whether sites may load at all: when `false`, every HTTP, HTTPS and WebSocket address is refused; `true` by default.
   * @param isUnlimited Whether no kind of address is refused but the app's own endpoints, as in an app without agents; `false` by default.
   * @param waitForPortsAsync Waits until the ports of the app's own endpoints are known, or can't be read; at once by default.
   * @param takesLogins Whether an address with a user name or a password in it is allowed too, which counts only when `isUnlimited` is `true`; `false` by default.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const check: WebViewOriginCheck = new WebViewOriginCheck([], () => new Set([4600]));
   * ```
   */
  public constructor(localOrigins?: readonly string[], neverAllowedPorts?: readonly number[] | (() => ReadonlySet<number> | null),
    areSitesOpen?: boolean, isUnlimited?: boolean, waitForPortsAsync?: () => Promise<void>, takesLogins?: boolean);

  /**
   * Whether no kind of address is refused but the app's own endpoints.
   */
  public readonly isUnlimited: boolean;

  /**
   * Whether an address with a user name or a password in it is allowed too.
   */
  public readonly takesLogins: boolean;

  /**
   * Classifies an IP address, judging an IPv6 address that carries an IPv4 address, IPv4-mapped, IPv4-compatible or NAT64, as that IPv4
   * address.
   *
   * @param address An IPv4 or IPv6 address, with or without brackets.
   * @returns Its kind; the shared address space `100.64.0.0/10` is private.
   * @throws ArgumentException synchronously when the text is not an IP address.
   * @example
   * ```ts
   * import { WebAddressKind, WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const kind: WebAddressKind = WebViewOriginCheck.classify("::ffff:7f00:1");
   * ```
   */
  public static classify(address: string): WebAddressKind;

  /**
   * Whether a text is an allowed-origin entry: an `http:` or `https:` origin as the URL standard writes it, such as `https://example.com`, or
   * one whose host is a name that starts with a `*.` wildcard, such as `https://*.example.com`.
   *
   * @param text The text.
   * @returns True when it is an entry.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isEntry: boolean = WebViewOriginCheck.isEntry("https://*.example.com");
   * ```
   */
  public static isEntry(text: string): boolean;

  /**
   * Whether a text is a site's origin as the URL standard writes it: an `http:` or `https:` origin, such as `https://example.com`, whose
   * parsed origin is the same text, so a malformed IPv6 address or another spelling of a host, such as `https://127.1`, is not one.
   *
   * @param text The text.
   * @returns True when it is a site's origin.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isSiteOrigin: boolean = WebViewOriginCheck.isSiteOrigin("https://example.com");
   * ```
   */
  public static isSiteOrigin(text: string): boolean;

  /**
   * Finds the origin of an address on this computer or its network: one whose host is an IP address that isn't public, or a loopback name
   * such as `localhost`, or a name nobody owns on the internet: one without a dot, or one that ends in `.local`, `.home.arpa`, `.internal`,
   * `.lan`, `.home` or `.localdomain`. No other name has one, whatever it resolves to.
   *
   * @param url The address; a WebSocket's counts as the `http:` or `https:` one of its host and port.
   * @returns The origin, or `null` when the address isn't such a one.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const origin: string | null = new WebViewOriginCheck().findLocalOrigin("http://192.168.1.1/login");
   * ```
   */
  public findLocalOrigin(url: string): string | null;

  /**
   * The address checks, for any request of the view's profile: a subresource on a public origin, a `data:` or a `blob:` address passes
   * without an allowed origin.
   *
   * @param url The request's address.
   * @param allowed The view's allowed origins.
   * @param allowPublicSockets Whether a `wss:` WebSocket to any public origin may also pass, as in a view opened to public pages. A `ws:`
   * one always needs an allowed origin. The caller must still check resolved addresses.
   * @returns True when the request may go out.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isAllowed: boolean = new WebViewOriginCheck().allowsRequest("http://192.168.1.1/a.png", ["https://example.com"]);
   * ```
   */
  public allowsRequest(url: string, allowed: readonly string[], allowPublicSockets?: boolean): boolean;

  /**
   * The address and navigation checks, for a page or a frame that loads an address: only `http:` and `https:` of an allowed origin,
   * matched exactly or by a wildcard of whole labels, and `about:blank`; a frame may also load `about:srcdoc`.
   *
   * @param url The address it loads.
   * @param allowed The view's allowed origins.
   * @param isFrame Whether a frame, rather than the page, loads it.
   * @param allowPublicNavigation Whether public HTTP(S) pages and frames may also pass the origin check. The caller must still check resolved addresses.
   * @returns True when it may load.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isAllowed: boolean = new WebViewOriginCheck().allowsNavigation("https://a.example.com/", ["https://*.example.com"], false);
   * ```
   */
  public allowsNavigation(url: string, allowed: readonly string[], isFrame: boolean, allowPublicNavigation?: boolean): boolean;

  /**
   * Judges whether a request's name may be looked up: a name that nobody owns on the internet, as {@link WebViewOriginCheck.findLocalOrigin}
   * reads it, belongs to the local network, so it is looked up only where the allowed origins hold its origin. Every other name may be, and
   * an address that can't be read may not.
   *
   * @param url The request's address.
   * @param allowed The view's allowed origins.
   * @returns True when the name may be looked up.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isAllowed: boolean = new WebViewOriginCheck().allowsLookup("http://printer.local/", ["https://example.com"]);
   * ```
   */
  public allowsLookup(url: string, allowed: readonly string[]): boolean;

  /**
   * Whether an address may be one of the app's own endpoints, in a check that refuses no other address: its port is one of theirs, and its
   * host is any name, or a loopback or unspecified IP address. While the ports are unknown, every such host counts, whatever its port.
   *
   * @param url The address.
   * @returns True when it may be one; always `false` in a check that isn't unlimited, which judges the endpoints in its other rules.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isOwn: boolean = new WebViewOriginCheck([], [4600], true, true).isOwnEndpoint("https://example.com:4600/");
   * ```
   */
  public isOwnEndpoint(url: string): boolean;

  /**
   * Checks whether an ordinary HTTP or HTTPS name can be considered for access on the person's network.
   * The caller still checks the route, the addresses and the person's permission.
   *
   * @param url The parsed address.
   * @returns True for an eligible name once the app's ports are known and do not include the destination port.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isEligible: boolean = new WebViewOriginCheck().allowsNetworkName(new URL("https://intranet.example.com/"));
   * ```
   */
  public allowsNetworkName(url: URL): boolean;

  /**
   * Whether an address is refused since the app itself uses its port, as {@link WebViewOriginCheck.isOwnEndpoint} judges it with known ports.
   *
   * @param url The address.
   * @returns True when the app uses the port; `false` while the ports are unknown.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isUsed: boolean = new WebViewOriginCheck([], [4600], true, true).usesPort("http://localhost:4600/");
   * ```
   */
  public usesPort(url: string): boolean;

  /**
   * Waits until the ports of the app's own endpoints are known, then judges whether an address is none of them.
   *
   * @param url The address.
   * @returns True when it is none of them; `false` for a name when the ports can't be read.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export function judgeAsync(check: WebViewOriginCheck): Promise<boolean> {
   *   return check.isPastEndpointsAsync("https://example.com/");
   * }
   * ```
   */
  public isPastEndpointsAsync(url: string): Promise<boolean>;

  /**
   * Gives the check with every rule on addresses, for the HTTP cache, which keeps no answer of a local address in any app.
   *
   * @returns This check when it isn't unlimited, otherwise one with the same endpoints that is not.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const check: WebViewOriginCheck = new WebViewOriginCheck([], [4600], true, true).limited();
   * ```
   */
  public limited(): WebViewOriginCheck;

  /**
   * Judges the address a request connected to, or its name resolved to: a public address passes, a loopback or private one only for a
   * local entry, an allowed origin whose host is an IP address, `localhost`, a name that ends in `.localhost`, or one the settings mark as
   * local; anything else, and an address the check can't judge, is refused.
   * A WebSocket's `ws:` or `wss:` address counts as the `http:` or `https:` origin of its host and port.
   *
   * @param url The request's address.
   * @param allowed The view's allowed origins.
   * @param address The IP address, or `null` when none is known.
   * @returns True when the request may go on.
   * @example
   * ```ts
   * import { WebViewOriginCheck } from "@noldova/desktop.electron";
   *
   * export const isAllowed: boolean = new WebViewOriginCheck().allowsConnection("https://example.com/", ["https://example.com"], "127.0.0.1");
   * ```
   */
  public allowsConnection(url: string, allowed: readonly string[], address: string | null): boolean;
}

/**
 * Decides which frames may use the bridge: only the main frame of the window's own page.
 */
export declare class SenderPolicy {
  /**
   * Creates the policy.
   *
   * @param windowUrl The `file:` URL of the window's page; not whitespace only.
   * @throws ArgumentException synchronously when the URL is empty or whitespace only.
   * @example
   * ```ts
   * import { SenderPolicy } from "@noldova/desktop.electron";
   *
   * export const policy: SenderPolicy = new SenderPolicy("file:///repository/_build/window/browser/index.html");
   * ```
   */
  public constructor(windowUrl: string);

  /**
   * Tells whether a sender is the window's own main frame.
   *
   * @param sender The frame that sent a message.
   * @returns `true` for the main frame showing the window's page.
   * @example
   * ```ts
   * import { SenderInfo, SenderPolicy } from "@noldova/desktop.electron";
   *
   * const url = "file:///repository/_build/window/browser/index.html";
   * export const isTrusted: boolean = new SenderPolicy(url).isTrusted(new SenderInfo(`${url}#settings`, true, 1));
   * ```
   */
  public isTrusted(sender: SenderInfo): boolean;

  /**
   * Tells whether a URL is the window's page, with or without a fragment or query.
   *
   * @param url The URL to check, such as a navigation target.
   * @returns `true` for the window's page.
   * @example
   * ```ts
   * import { SenderPolicy } from "@noldova/desktop.electron";
   *
   * export const isWindow: boolean = new SenderPolicy("file:///repository/_build/window/browser/index.html").isWindowUrl("https://example.com/");
   * ```
   */
  public isWindowUrl(url: string): boolean;
}

/**
 * Shows new notifications through the operating system while no Noldova Desktop Sample window is focused. A notification is new when
 * its sequence is above every one seen since the notifications were last read, by the window or, while none is open, by the tray, so it counts from the same point
 * as the window's toasts; while a window loads, broadcasts wait for its read. Updates, work in progress, notifications
 * from a muted module and those posted while Do not disturb is on for the device never show. An operating system notification closes
 * when its notification is dismissed or replaced, a click on it after that does nothing, and a failure to show one is logged once.
 */
export declare class SystemNotifier {
  /**
   * Creates the notifier.
   *
   * @param host The operating system's notification service.
   * @param log Where the first failure to show a notification is written.
   * @param readIcon Gives the application icon's path for each notification, or null for none, as on macOS, which shows the application's icon by itself.
   * @param isAnyWindowFocused Tells whether a Noldova Desktop Sample window has the focus.
   * @param open Brings Noldova Desktop Sample forward and opens a clicked notification, as the runtime last sent it.
   * @example
   * ```ts
   * import type { IMainProcessLog, INotificationHost } from "@noldova/desktop.electron";
   * import { SystemNotifier } from "@noldova/desktop.electron";
   *
   * export function create(host: INotificationHost, log: IMainProcessLog): SystemNotifier {
   *   return new SystemNotifier(host, log, () => "/noldova-desktop/icon.png", () => false, t => console.log(t.id));
   * }
   * ```
   */
  public constructor(host: INotificationHost, log: IMainProcessLog, readIcon: () => string | null, isAnyWindowFocused: () => boolean, open: (notification: Notification) => void);

  /**
   * Whether broadcasts wait for a read of the notifications, as they do until the first {@link begin} after a start, a reset or a hold.
   */
  public get isWaiting(): boolean;

  /**
   * The number to pass to {@link begin} for a read starting now; a reset or a hold changes it, so a read started before
   * them is ignored.
   */
  public get epoch(): number;

  /**
   * The number of the runtime connection; only a reset changes it, so an answer from an earlier connection is ignored.
   */
  public get connection(): number;

  /**
   * Forgets the runtime's notifications and closes those shown, when the runtime connection ends or starts again.
   *
   * @example
   * ```ts
   * import type { SystemNotifier } from "@noldova/desktop.electron";
   *
   * export function disconnect(notifier: SystemNotifier): void {
   *   notifier.reset();
   * }
   * ```
   */
  public reset(): void;

  /**
   * Holds broadcasts until a read of the notifications started after it answers, as while a window loads or once the last
   * one closed before its read answered.
   *
   * @example
   * ```ts
   * import type { SystemNotifier } from "@noldova/desktop.electron";
   *
   * export function reload(notifier: SystemNotifier): void {
   *   notifier.hold();
   * }
   * ```
   */
  public hold(): void;

  /**
   * Shows notifications above the sequence a window's read returned, including any in a broadcast held since.
   *
   * @param epoch The {@link epoch} when the read started.
   * @param device This device's id, to know when its Do not disturb is on.
   * @param sequence The sequence the read returned.
   * @example
   * ```ts
   * import type { SystemNotifier } from "@noldova/desktop.electron";
   *
   * export function connect(notifier: SystemNotifier, device: string): void {
   *   notifier.begin(notifier.epoch, device, 0);
   * }
   * ```
   */
  public begin(epoch: number, device: string, sequence: number): void;

  /**
   * Goes on after a read that no window made. It shows what came after the last notification seen on this connection, also when
   * the read already holds it. Without one it starts from the read, as {@link begin} does.
   *
   * @param epoch The {@link epoch} when the read started.
   * @param device This device's id, to know when its Do not disturb is on.
   * @param sequence The sequence the read returned.
   * @example
   * ```ts
   * import type { SystemNotifier } from "@noldova/desktop.electron";
   *
   * export function goOn(notifier: SystemNotifier, device: string, sequence: number): void {
   *   notifier.resume(notifier.epoch, device, sequence);
   * }
   * ```
   */
  public resume(epoch: number, device: string, sequence: number): void;

  /**
   * Follows a broadcast of the runtime's notifications.
   *
   * @param broadcast The notifications, the quiet devices and the latest sequence.
   * @example
   * ```ts
   * import type { SystemNotifier } from "@noldova/desktop.electron";
   * import { NotificationBroadcast } from "@noldova/desktop.protocol";
   *
   * export function clear(notifier: SystemNotifier): void {
   *   notifier.receive(new NotificationBroadcast([], [], [], 0));
   * }
   * ```
   */
  public receive(broadcast: NotificationBroadcast): void;
}

/**
 * Puts the command line on the macOS PATH by linking a folder on it, `/usr/local/bin`, to the command inside the app
 * bundle. When the folder cannot be written, it asks for an administrator through the system's prompt.
 */
export declare class PathCommand {
  /**
   * Creates the service for one command and one link.
   *
   * @param target The command inside the app bundle.
   * @param link The link to make on the PATH.
   * @param files The file operations it links with.
   * @param runProgramAsync Runs a program to its end, for the system's administrator prompt, and rejects with an error
   * whose message holds the program's standard error when it fails; `(-128)` in it means the person cancelled.
   * @example
   * ```ts
   * import { lstat, mkdir, readlink, rm, symlink } from "node:fs/promises";
   *
   * import { PathCommand } from "@noldova/desktop.electron";
   *
   * export const command: PathCommand = new PathCommand("/Applications/Noldova Desktop Sample.app/Contents/Resources/bin/noldova-desktop", "/usr/local/bin/noldova-desktop",
   *   { lstat, readlink, rm, mkdir, symlink }, () => Promise.resolve());
   * ```
   */
  public constructor(target: string, link: string, files: IPathCommandFiles, runProgramAsync: (program: string, args: readonly string[]) => Promise<void>);

  /**
   * The link this service makes.
   *
   * @example
   * ```ts
   * import type { PathCommand } from "@noldova/desktop.electron";
   *
   * export function describe(command: PathCommand): string {
   *   return `The command line is linked at ${command.linkPath}.`;
   * }
   * ```
   */
  public get linkPath(): string;

  /**
   * Creates the service for the bundle the main process runs from, with Node.js's file operations: the command is
   * `Contents/Resources/bin/noldova-desktop` and the link `/usr/local/bin/noldova-desktop`.
   *
   * @param executablePath The program the main process runs from, in `Contents/MacOS`.
   * @param runProgramAsync Runs a program to its end, for the system's administrator prompt, and rejects with an error
   * whose message holds the program's standard error when it fails; `(-128)` in it means the person cancelled.
   * @returns The service.
   * @example
   * ```ts
   * import { PathCommand } from "@noldova/desktop.electron";
   *
   * export const command: PathCommand = PathCommand.forBundle("/Applications/Noldova Desktop Sample.app/Contents/MacOS/Noldova Desktop Sample", () => Promise.resolve());
   * ```
   */
  public static forBundle(executablePath: string, runProgramAsync: (program: string, args: readonly string[]) => Promise<void>): PathCommand;

  /**
   * Links the command on the PATH. A link to elsewhere is replaced; a file that is not a link is left alone. When the
   * link's folder cannot be written or read, the system's administrator prompt makes the folder and the link, and
   * leaves alone a file that is not a link, which it finds there with administrator rights.
   *
   * @returns A promise of what happened.
   * @throws PathCommandException, through the promise, when the link cannot be read or made, or the administrator
   * prompt fails for another reason than the person cancelling it.
   * @example
   * ```ts
   * import { type PathCommand, PathCommandOutcome } from "@noldova/desktop.electron";
   *
   * export async function isLinkedAsync(command: PathCommand): Promise<boolean> {
   *   const outcome = await command.installAsync();
   *   return outcome === PathCommandOutcome.Installed || outcome === PathCommandOutcome.AlreadyInstalled;
   * }
   * ```
   */
  public installAsync(): Promise<PathCommandOutcome>;
}

/**
 * The exception thrown when the command cannot be linked on the macOS PATH.
 */
export declare class PathCommandException extends ElectronException {
  /**
   * The path where the command could not be linked.
   */
  public readonly link: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param link The path of the link.
   * @param cause The error that linking gave.
   * @example
   * ```ts
   * import { PathCommandException } from "@noldova/desktop.electron";
   *
   * export const failure: PathCommandException = new PathCommandException("/usr/local/bin/noldova-desktop", new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(link: string, cause: unknown);
}

/**
 * Runs other programs for the main process, without a shell or a window.
 */
export interface IProgramHost {
  /**
   * Runs a program to its end.
   *
   * @param file The program, by its full path.
   * @param programArguments The program's arguments.
   * @param environment The program's environment.
   * @returns A promise of the program's standard output.
   * @throws ProgramException, through the promise, when the program cannot start, ends with an error or runs too long.
   * @example
   * ```ts
   * import type { IProgramHost } from "@noldova/desktop.electron";
   *
   * export function readVersionAsync(programs: IProgramHost): Promise<string> {
   *   return programs.runAsync("/usr/bin/gdbus", ["--version"], process.env);
   * }
   * ```
   */
  runAsync(file: string, programArguments: readonly string[], environment: NodeJS.ProcessEnv): Promise<string>;

  /**
   * Starts a program that keeps running and passes its standard output on as it comes.
   *
   * @param file The program, by its full path.
   * @param programArguments The program's arguments.
   * @param environment The program's environment.
   * @param onOutput Receives each piece of the program's standard output.
   * @param onExit Called once, when the program ends or cannot start.
   * @returns The running program.
   * @example
   * ```ts
   * import type { IProgramHost, StartedProgram } from "@noldova/desktop.electron";
   *
   * export function monitor(programs: IProgramHost): StartedProgram {
   *   return programs.start("/usr/bin/gdbus", ["monitor", "--session"], process.env, t => console.log(t), () => console.log("ended"));
   * }
   * ```
   */
  start(file: string, programArguments: readonly string[], environment: NodeJS.ProcessEnv, onOutput: (text: string) => void, onExit: () => void): StartedProgram;
}

/**
 * A program that an {@link IProgramHost} started.
 */
export declare class StartedProgram {
  /**
   * Creates the running program.
   *
   * @param end Ends the program.
   * @example
   * ```ts
   * import { StartedProgram } from "@noldova/desktop.electron";
   *
   * export const program: StartedProgram = new StartedProgram(() => undefined);
   * ```
   */
  public constructor(end: () => void);

  /**
   * Ends the program; its host's exit callback follows once it has ended.
   *
   * @example
   * ```ts
   * import type { StartedProgram } from "@noldova/desktop.electron";
   *
   * export function end(program: StartedProgram): void {
   *   program.stop();
   * }
   * ```
   */
  public stop(): void;
}

/**
 * Runs other programs as child processes of the main process, with no shell. A detached program starts through an
 * `IProcessStarter`, by default the runtime's `ChildProcessStarter`, which on Linux and macOS starts it through the
 * runtime's POSIX addon with every descriptor but its standard ones closed.
 */
export declare class ChildProgramHost implements IProgramHost {
  /**
   * Creates the host.
   *
   * @param platform The platform, as in `process.platform`.
   * @param timeout How long, in milliseconds, a program run to its end may take before it is ended and fails.
   * @param starter Starts the detached programs; by default the runtime's `ChildProcessStarter` for the platform, which on Windows doesn't hide the program's windows, so an app it starts opens its first window shown.
   * @example
   * ```ts
   * import { ChildProgramHost } from "@noldova/desktop.electron";
   *
   * export const programs: ChildProgramHost = new ChildProgramHost(process.platform, 5000);
   * ```
   */
  public constructor(platform: string, timeout: number, starter?: IProcessStarter);

  /**
   * Runs a program to its end.
   *
   * @param file The program, by its full path.
   * @param programArguments The program's arguments.
   * @param environment The program's environment.
   * @returns A promise of the program's standard output.
   * @throws ProgramException, through the promise, when the program cannot start, ends with an error, runs longer than
   * the timeout or writes more than 64 KiB.
   * @throws ArgumentException, through the promise, when the program's path is empty or whitespace.
   * @example
   * ```ts
   * import type { ChildProgramHost } from "@noldova/desktop.electron";
   *
   * export function readVersionAsync(programs: ChildProgramHost): Promise<string> {
   *   return programs.runAsync("/usr/bin/gdbus", ["--version"], process.env);
   * }
   * ```
   */
  public runAsync(file: string, programArguments: readonly string[], environment: NodeJS.ProcessEnv): Promise<string>;

  /**
   * Starts a program that keeps running and passes its standard output on as it comes.
   *
   * @param file The program, by its full path.
   * @param programArguments The program's arguments.
   * @param environment The program's environment.
   * @param onOutput Receives each piece of the program's standard output.
   * @param onExit Called once, when the program ends or cannot start.
   * @throws {ArgumentException} When the program's path is empty or whitespace.
   * @returns The running program.
   * @example
   * ```ts
   * import type { ChildProgramHost, StartedProgram } from "@noldova/desktop.electron";
   *
   * export function monitor(programs: ChildProgramHost): StartedProgram {
   *   return programs.start("/usr/bin/gdbus", ["monitor", "--session"], process.env, t => console.log(t), () => console.log("ended"));
   * }
   * ```
   */
  public start(file: string, programArguments: readonly string[], environment: NodeJS.ProcessEnv, onOutput: (text: string) => void, onExit: () => void): StartedProgram;

  /**
   * Starts a program in its own session that outlives the main process, with its standard streams ignored.
   *
   * @param file The program, by its full path.
   * @param programArguments The program's arguments.
   * @param environment The program's environment.
   * @param onFailure Called with a `LaunchException`, whose cause is the reason the system gives, when the program
   * cannot be started.
   * @throws {ArgumentException} When the program's path is empty or whitespace.
   * @example
   * ```ts
   * import type { ChildProgramHost } from "@noldova/desktop.electron";
   *
   * export function handOver(programs: ChildProgramHost, executablePath: string, log: (text: string) => void): void {
   *   programs.startDetached(executablePath, ["--data-dir=/home/person/work-data"], process.env, t => log(String(t)));
   * }
   * ```
   */
  public startDetached(file: string, programArguments: readonly string[], environment: NodeJS.ProcessEnv, onFailure: (error: Error) => void): void;

  /**
   * Starts a program in its own session that outlives the main process, with its standard streams ignored, in the given
   * folder.
   *
   * @param file The program, by its full path.
   * @param programArguments The program's arguments.
   * @param environment The program's environment.
   * @param workingDirectory The folder the program starts in.
   * @returns A promise that settles once the program has started.
   * @throws {LaunchException} Asynchronously when the program cannot be started, with the reason the system gives as
   * its cause, including when the folder does not exist.
   * @throws {ArgumentException} Asynchronously when the program's path is empty or whitespace.
   * @example
   * ```ts
   * import type { ChildProgramHost } from "@noldova/desktop.electron";
   *
   * export function relaunchAsync(programs: ChildProgramHost, executablePath: string): Promise<void> {
   *   return programs.startDetachedAsync(executablePath, [], process.env, process.cwd());
   * }
   * ```
   */
  public startDetachedAsync(file: string, programArguments: readonly string[], environment: NodeJS.ProcessEnv, workingDirectory: string): Promise<void>;
}

/**
 * The exception a program host gives when a program cannot start, ends with an error or runs too long.
 */
export declare class ProgramException extends ElectronException {
  /**
   * The path of the program that failed.
   */
  public readonly file: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param file The path of the program.
   * @param cause The error the program gave.
   * @example
   * ```ts
   * import { ProgramException } from "@noldova/desktop.electron";
   *
   * export const failure: ProgramException = new ProgramException("/usr/bin/gdbus", new Error("spawn /usr/bin/gdbus ENOENT"));
   * ```
   */
  public constructor(file: string, cause: Error);
}

/**
 * Tells whether the main process has somewhere to show a tray icon. Windows and macOS always have one. On Linux it asks the
 * session bus, through `/usr/bin/gdbus`, whether a StatusNotifierWatcher has a host registered, and asks again whenever
 * the watcher's name changes owner or the watcher signals a host coming or going. A missing `gdbus`, a missing watcher
 * or a failed answer means no host. When the monitor ends, it asks once and starts the monitor again after a wait that
 * begins at a second and doubles up to a minute, back to a second once the monitor is heard again.
 */
export declare class TrayHostWatcher {
  /**
   * Creates the watcher.
   *
   * @param platform The platform, as `process.platform` names it.
   * @param programs Runs `gdbus`.
   * @param environment The environment `gdbus` runs in, which names the session bus.
   * @param delayAsync Waits the given milliseconds before the monitor starts again.
   * @param onChange Called with the new answer whenever it changes.
   * @example
   * ```ts
   * import { ChildProgramHost, TrayHostWatcher } from "@noldova/desktop.electron";
   *
   * export const watcher: TrayHostWatcher = new TrayHostWatcher(process.platform, new ChildProgramHost(process.platform, 5000), process.env,
   *   t => new Promise<void>(resolve => setTimeout(resolve, t)), t => console.log(t));
   * ```
   */
  public constructor(platform: string, programs: IProgramHost, environment: NodeJS.ProcessEnv, delayAsync: (milliseconds: number) => Promise<void>, onChange: (isAvailable: boolean) => void);

  /**
   * Whether a tray host is there: always on Windows and macOS; on Linux, not until the session bus says so.
   */
  public get isAvailable(): boolean;

  /**
   * Starts watching the session bus on Linux; elsewhere, and when it already watches, it does nothing.
   *
   * @example
   * ```ts
   * import type { TrayHostWatcher } from "@noldova/desktop.electron";
   *
   * export function watch(watcher: TrayHostWatcher): void {
   *   watcher.start();
   * }
   * ```
   */
  public start(): void;

  /**
   * Stops watching, ends the monitor and ignores answers that arrive afterward; the last answer stays.
   *
   * @example
   * ```ts
   * import type { TrayHostWatcher } from "@noldova/desktop.electron";
   *
   * export function close(watcher: TrayHostWatcher): void {
   *   watcher.stop();
   * }
   * ```
   */
  public stop(): void;
}

/**
 * The update's states, which the window shows.
 */
export declare enum UpdateStateKind {
  /**
   * The build names no update feed, so it never checks.
   */
  Off = "Off",
  /**
   * No newer version was found, or no check has run yet.
   */
  UpToDate = "UpToDate",
  /**
   * A check is running.
   */
  Checking = "Checking",
  /**
   * A newer version was found on macOS outside an Applications folder, where nothing downloads.
   */
  Available = "Available",
  /**
   * A newer version is downloading.
   */
  Downloading = "Downloading",
  /**
   * A downloaded, checked version waits for Restart to update.
   */
  Ready = "Ready",
  /**
   * A check the person asked for, or a download, failed.
   */
  Failed = "Failed"
}

/**
 * The exception thrown when the main process cannot use the data folder it was given, whose message names the folder and
 * the reason and is what the start-failure box shows.
 */
export declare class UnusableFolderException extends ElectronException {
  /**
   * The data folder the main process cannot use.
   */
  public readonly folder: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param folder The data folder.
   * @param cause The error that using the folder gave.
   * @example
   * ```ts
   * import { UnusableFolderException } from "@noldova/desktop.electron";
   *
   * export const failure: UnusableFolderException = new UnusableFolderException("/home/person/data", new Error("Failed to set path"));
   * ```
   */
  public constructor(folder: string, cause: unknown);
}

/**
 * The category of a failed update, whose message is the reason the window shows.
 * Its subclasses name each condition: {@link UpdateFeedRefusedException}, {@link UpdateFeedRedirectedException}, {@link UpdateFeedUnreachableException}, {@link UpdateInfoInvalidException}, {@link UpdateDownloadInterruptedException}, {@link UpdateDownloadMismatchException}, {@link UpdateDownloadSpaceException}, {@link UpdateNotSignedException}, {@link UpdateCheckerUnknownException}, {@link UpdateFailedUnexpectedlyException}.
 */
export declare abstract class UpdateException extends ElectronException {
  /**
   * Initializes the message and the cause for a subclass.
   *
   * @param message The complete explanation, from the package's own text.
   * @param options The failure that caused this one, if any.
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when the update feed answers with an HTTP status that isn't a success.
 */
export declare class UpdateFeedRefusedException extends UpdateException {
  /**
   * The HTTP status the update feed answered with.
   */
  public readonly status: number;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param status The HTTP status the update feed answered with.
   * @example
   * ```ts
   * import { UpdateFeedRefusedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateFeedRefusedException = new UpdateFeedRefusedException(404);
   * ```
   */
  public constructor(status: number);
}

/**
 * The exception thrown when the update feed redirects to an address with another protocol.
 */
export declare class UpdateFeedRedirectedException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { UpdateFeedRedirectedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateFeedRedirectedException = new UpdateFeedRedirectedException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when the update feed cannot be reached.
 */
export declare class UpdateFeedUnreachableException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The failure that kept the feed from being reached, if any.
   * @example
   * ```ts
   * import { UpdateFeedUnreachableException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateFeedUnreachableException = new UpdateFeedUnreachableException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The exception thrown when the release's information from the update feed is invalid.
 */
export declare class UpdateInfoInvalidException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The failure that found the information invalid, if any.
   * @example
   * ```ts
   * import { UpdateInfoInvalidException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateInfoInvalidException = new UpdateInfoInvalidException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The exception thrown when an update's download is interrupted.
 */
export declare class UpdateDownloadInterruptedException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The failure that interrupted the download, if any.
   * @example
   * ```ts
   * import { UpdateDownloadInterruptedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateDownloadInterruptedException = new UpdateDownloadInterruptedException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The exception thrown when an update's download doesn't match the release.
 */
export declare class UpdateDownloadMismatchException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The failure that found the mismatch, if any.
   * @example
   * ```ts
   * import { UpdateDownloadMismatchException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateDownloadMismatchException = new UpdateDownloadMismatchException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The drive lacks the room to download a newer version while a ready one waits to be installed.
 */
export declare class UpdateDownloadSpaceException extends UpdateException {
  /**
   * The folder on the drive.
   */
  public readonly folder: string;
  /**
   * The bytes the drive needs free.
   */
  public readonly neededBytes: number;
  /**
   * The bytes it has free.
   */
  public readonly freeBytes: number;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param folder The folder on the drive.
   * @param neededBytes The bytes the drive needs free.
   * @param freeBytes The bytes it has free.
   * @example
   * ```ts
   * import { UpdateDownloadSpaceException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateDownloadSpaceException = new UpdateDownloadSpaceException("/home/person/.cache", 400_000_000, 100_000_000);
   * ```
   */
  public constructor(folder: string, neededBytes: number, freeBytes: number);
}

/**
 * The exception thrown when a downloaded update isn't signed by the publisher.
 */
export declare class UpdateNotSignedException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The failure that refused the signature, if any.
   * @example
   * ```ts
   * import { UpdateNotSignedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateNotSignedException = new UpdateNotSignedException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The exception thrown when the main process cannot identify its own process, so it cannot check for updates.
 */
export declare class UpdateCheckerUnknownException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { UpdateCheckerUnknownException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateCheckerUnknownException = new UpdateCheckerUnknownException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when a check or a download stops on an unexpected error.
 */
export declare class UpdateFailedUnexpectedlyException extends UpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The unexpected error, if any.
   * @example
   * ```ts
   * import { UpdateFailedUnexpectedlyException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateFailedUnexpectedlyException = new UpdateFailedUnexpectedlyException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The runtime options electron-updater gives a custom provider, which {@link FeedProvider} passes on.
 */
export interface IFeedRuntimeOptions {
  /**
   * Whether a download may ask for several byte ranges in one request.
   */
  readonly isUseMultipleRangeRequest: boolean;

  /**
   * The platform the update is for.
   */
  readonly platform: "darwin" | "linux" | "win32";

  /**
   * electron-updater's HTTP executor, which must be its `ElectronHttpExecutor`.
   */
  readonly executor: object;
}

/**
 * The response of the update feed, as `fetch` gives it.
 */
export interface IFeedResponse {
  /**
   * Whether the status is in the 200 range.
   */
  readonly ok: boolean;

  /**
   * The HTTP status.
   */
  readonly status: number;

  /**
   * The URL that answered, after any redirects.
   */
  readonly url: string;

  /**
   * The body as a stream, as `fetch` gives it; optional. The feed provider
   * cancels it when it refuses the answer without reading it, so a server
   * that keeps the body open doesn't hold the connection until the timeout.
   */
  readonly body?: ReadableStream<Uint8Array> | null;

  /**
   * Reads the body as text.
   *
   * @returns A promise of the body.
   * @example
   * ```ts
   * import type { IFeedResponse } from "@noldova/desktop.electron";
   *
   * export function readAsync(response: IFeedResponse): Promise<string> {
   *   return response.text();
   * }
   * ```
   */
  text(): Promise<string>;
}

/**
 * What a main process updates with: its platform's updater and the handoff that installs what the updater made ready.
 */
export interface IUpdateSetup {
  /**
   * The updater, which checks, downloads and validates.
   */
  readonly updater: IUpdater;

  /**
   * The handoff of the main process's platform.
   */
  readonly handoff: IUpdateHandoff;
}

/**
 * Checks for a newer version and downloads it.
 */
export interface IUpdater {
  /**
   * The file the last download in this process gave, where {@link IUpdater.holdAsync} moved it if it did, or `null` before one
   * has and while a download runs that no held package waits beside.
   */
  readonly downloadedFile: string | null;

  /**
   * Checks the feed.
   *
   * @returns A promise of the newer version, or `null` when this one is up to date; it rejects with an
   * {@link UpdateException} that gives the reason.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export async function isUpToDateAsync(updater: IUpdater): Promise<boolean> {
   *   return await updater.checkAsync() === null;
   * }
   * ```
   */
  checkAsync(): Promise<string | null>;

  /**
   * Downloads the version the last check found and checks it against the release.
   *
   * @param version The version the last check found, which names the only file the download may give,
   * {@link IUpdater.formatPackagePath}.
   * @param onProgress Receives the progress as a whole percentage.
   * @returns A promise of the downloaded file; it rejects with an {@link UpdateException} that gives the reason.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function downloadAsync(updater: IUpdater): Promise<string> {
   *   return updater.downloadAsync("1.3.0", t => console.log(`${t}%`));
   * }
   * ```
   */
  downloadAsync(version: string, onProgress: (percent: number) => void): Promise<string>;

  /**
   * Gives the only file a download of a version may give: the version's released package in the updater's cache for
   * the installation.
   *
   * @param version The version.
   * @returns The package's path.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function isPackage(updater: IUpdater, file: string): boolean {
   *   return file === updater.formatPackagePath("1.3.0");
   * }
   * ```
   */
  formatPackagePath(version: string): string;

  /**
   * Gives where a ready version's package is kept while a newer one downloads: the version's released package in a
   * folder of its own beside the downloads.
   *
   * @param version The version.
   * @returns The package's path.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function isHeld(updater: IUpdater, file: string): boolean {
   *   return file === updater.formatHeldPath("1.3.0");
   * }
   * ```
   */
  formatHeldPath(version: string): string;

  /**
   * Gives the signature the update information of the last check carries for a file, which the ready update's record
   * keeps, so a handoff after a restart can check it again.
   *
   * @param file The downloaded package.
   * @returns The signature, in base64, or `null` when the information carries none for the file.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function isSigned(updater: IUpdater, file: string): boolean {
   *   return updater.readSignature(file) !== null;
   * }
   * ```
   */
  readSignature(file: string): string | null;

  /**
   * Moves a ready version's package to {@link IUpdater.formatHeldPath}, unless it is there, and then empties the downloads,
   * since a download of another version empties them too. The next download then needs room for itself and once more
   * for the held package, so that it can still be installed.
   *
   * @param version The ready version.
   * @param file Its package.
   * @returns A promise of the package's path; it rejects with an {@link UpdateException} when it can't be moved, which
   * leaves it where it is.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function holdAsync(updater: IUpdater): Promise<string> {
   *   return updater.holdAsync("1.3.0", updater.formatPackagePath("1.3.0"));
   * }
   * ```
   */
  holdAsync(version: string, file: string): Promise<string>;

  /**
   * Removes the held package, if any.
   *
   * @returns A promise that settles once it is removed or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function dropAsync(updater: IUpdater): Promise<void> {
   *   return updater.dropHeldAsync();
   * }
   * ```
   */
  dropHeldAsync(): Promise<void>;

  /**
   * Removes the package of one version, downloaded or held, such as one that is no newer than the running app.
   *
   * @param version The version whose package is removed.
   * @returns A promise that settles once it is removed or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function dropAsync(updater: IUpdater): Promise<void> {
   *   return updater.dropPackageAsync("1.4.0");
   * }
   * ```
   */
  dropPackageAsync(version: string): Promise<void>;

  /**
   * Cancels the download in progress, if any.
   *
   * @example
   * ```ts
   * import type { IUpdater } from "@noldova/desktop.electron";
   *
   * export function quit(updater: IUpdater): void {
   *   updater.cancel();
   * }
   * ```
   */
  cancel(): void;
}

/**
 * Lets one main process of an installation check for updates at a time.
 */
export interface IUpdateCheckLock {
  /**
   * Takes the lock unless a running main process holds it.
   *
   * @returns A promise of whether this main process now holds the lock.
   * @example
   * ```ts
   * import type { IUpdateCheckLock } from "@noldova/desktop.electron";
   *
   * export function tryAsync(lock: IUpdateCheckLock): Promise<boolean> {
   *   return lock.tryAcquireAsync();
   * }
   * ```
   */
  tryAcquireAsync(): Promise<boolean>;

  /**
   * Lets go of the lock this main process holds, if any.
   *
   * @returns A promise that settles once the lock is let go.
   * @example
   * ```ts
   * import type { IUpdateCheckLock } from "@noldova/desktop.electron";
   *
   * export function releaseAsync(lock: IUpdateCheckLock): Promise<void> {
   *   return lock.releaseAsync();
   * }
   * ```
   */
  releaseAsync(): Promise<void>;
}

/**
 * The part of electron-updater's `AppUpdater` that {@link FeedUpdater} drives.
 */
export interface IAppUpdater {
  /**
   * Whether a check downloads at once.
   */
  autoDownload: boolean;
  /**
   * Whether quitting installs a downloaded update.
   */
  autoInstallOnAppQuit: boolean;
  /**
   * Whether an older version is offered.
   */
  allowDowngrade: boolean;
  /**
   * Whether a prerelease is offered.
   */
  allowPrerelease: boolean;
  /**
   * Whether only changed blocks download.
   */
  disableDifferentialDownload: boolean;
  /**
   * Whether a web installer is refused.
   */
  disableWebInstaller: boolean;
  /**
   * Receives the updater's messages.
   */
  logger: Logger | null;
  /**
   * The file of the updater's own settings.
   */
  updateConfigPath: string | null;
  /**
   * Decides whether a found version is offered.
   */
  isUpdateSupported: (info: UpdateInfo) => boolean | Promise<boolean>;

  /**
   * Sets the feed's provider.
   *
   * @param options The custom provider and its source.
   * @example
   * ```ts
   * import { FeedProvider, type FeedSource, type IAppUpdater } from "@noldova/desktop.electron";
   *
   * export function point(updater: IAppUpdater, source: FeedSource): void {
   *   updater.setFeedURL({ provider: "custom", updateProvider: FeedProvider, source });
   * }
   * ```
   */
  setFeedURL(options: { readonly provider: "custom"; readonly updateProvider: typeof FeedProvider; readonly source: FeedSource }): void;

  /**
   * Checks the feed.
   *
   * @returns A promise of the result, or `null` when the updater is not active.
   * @example
   * ```ts
   * import type { IAppUpdater } from "@noldova/desktop.electron";
   *
   * export async function hasUpdateAsync(updater: IAppUpdater): Promise<boolean> {
   *   return (await updater.checkForUpdates())?.isUpdateAvailable === true;
   * }
   * ```
   */
  checkForUpdates(): Promise<{ readonly isUpdateAvailable: boolean; readonly updateInfo: UpdateInfo } | null>;

  /**
   * Downloads the update the last check found.
   *
   * @param cancellationToken Cancels the download.
   * @returns A promise of the downloaded files.
   * @example
   * ```ts
   * import { CancellationToken } from "electron-updater";
   * import type { IAppUpdater } from "@noldova/desktop.electron";
   *
   * export function downloadAsync(updater: IAppUpdater): Promise<string[]> {
   *   return updater.downloadUpdate(new CancellationToken());
   * }
   * ```
   */
  downloadUpdate(cancellationToken: CancellationToken): Promise<string[]>;

  /**
   * Listens to the download's progress.
   *
   * @param event `download-progress`.
   * @param listener Receives the progress.
   * @returns The updater.
   * @example
   * ```ts
   * import type { IAppUpdater } from "@noldova/desktop.electron";
   *
   * export function watch(updater: IAppUpdater): void {
   *   updater.on("download-progress", t => console.log(t.percent));
   * }
   * ```
   */
  on(event: "download-progress", listener: (info: ProgressInfo) => void): unknown;

  /**
   * Stops listening to the download's progress.
   *
   * @param event `download-progress`.
   * @param listener The listener given to {@link IAppUpdater.on}.
   * @returns The updater.
   * @example
   * ```ts
   * import type { IAppUpdater } from "@noldova/desktop.electron";
   *
   * export function unwatch(updater: IAppUpdater, listener: () => void): void {
   *   updater.removeListener("download-progress", listener);
   * }
   * ```
   */
  removeListener(event: "download-progress", listener: (info: ProgressInfo) => void): unknown;
}

/**
 * What a window part asks the main process for when it asks for files: the module the grants are for, how long they live
 * and whether the person may pick more than one.
 */
export declare class FileGrantRequest {
  /**
   * The module whose runtime part may redeem the grants.
   */
  public readonly module: string;

  /**
   * How long each grant lives, in milliseconds, at most {@link FileGrant.maximumLifetime}.
   */
  public readonly lifetime: number;

  /**
   * Whether the file chooser lets the person pick more than one file.
   */
  public readonly isMultiple: boolean;

  /**
   * Creates the request.
   *
   * @param module The module whose runtime part may redeem the grants.
   * @param lifetime How long each grant lives, in milliseconds.
   * @param isMultiple Whether the person may pick more than one file.
   * @example
   * ```ts
   * import { FileGrantRequest } from "@noldova/desktop.electron";
   *
   * export const request: FileGrantRequest = new FileGrantRequest("notes", 60_000, false);
   * ```
   */
  public constructor(module: string, lifetime: number, isMultiple: boolean);

  /**
   * Reads a request a window's page sent.
   *
   * @param module The module id, never `desktop`.
   * @param options An object with an optional `lifetime`, a positive whole number of milliseconds up to
   * {@link FileGrant.maximumLifetime} and that by default, and an optional `multiple`, `false` by default.
   * @returns The request, or `null` when the module is not a module id or the options are not such an object.
   * @example
   * ```ts
   * import { FileGrantRequest } from "@noldova/desktop.electron";
   *
   * export const request: FileGrantRequest | null = FileGrantRequest.read("notes", { multiple: true });
   * ```
   */
  public static read(module: unknown, options: unknown): FileGrantRequest | null;
}

/**
 * What a window part asks the main process for when it asks the person to choose one file by its path: the extensions
 * the person may pick and the folder the chooser starts in. A folder chooser reads its starting folder from it too, and
 * refuses any extensions.
 */
export declare class FilePathChoice {
  /**
   * The file name extensions the person may pick, without the dot; any file when empty.
   */
  public readonly extensions: readonly string[];

  /**
   * The absolute path of the folder the chooser starts in, or `null` for where the system starts it.
   */
  public readonly folder: string | null;

  /**
   * Creates the choice.
   *
   * @param extensions The file name extensions the person may pick; any file when empty.
   * @param folder The absolute path of the folder the chooser starts in, or `null`.
   * @example
   * ```ts
   * import { FilePathChoice } from "@noldova/desktop.electron";
   *
   * export const choice: FilePathChoice = new FilePathChoice(["exe"], null);
   * ```
   */
  public constructor(extensions: readonly string[], folder: string | null);

  /**
   * Reads a choice a window's page sent.
   *
   * @param options An object with an optional `extensions`, 1 to 32 extensions of 1 to 16 letters and digits each, any
   * file by default, and an optional `folder`, an absolute path without control characters.
   * @returns The choice, or `null` when the options are not such an object.
   * @example
   * ```ts
   * import { FilePathChoice } from "@noldova/desktop.electron";
   *
   * export const choice: FilePathChoice | null = FilePathChoice.read({ extensions: ["exe", "cmd"] });
   * ```
   */
  public static read(options: unknown): FilePathChoice | null;
}

/**
 * A file a window part offers a module: a file the person picked or dropped, by its path, or one they pasted, by its bytes.
 */
export declare class OfferedFile {
  /**
   * The file's name as the person sees it.
   */
  public readonly name: string;

  /**
   * The file's media type in lowercase, `application/octet-stream` when the window didn't know it.
   */
  public readonly mediaType: string;

  /**
   * The file's absolute path, or `null` for a pasted file.
   */
  public readonly path: string | null;

  /**
   * A pasted file's bytes, or `null` for a file with a path and for a paste larger than the main process stages.
   */
  public readonly bytes: Uint8Array | null;

  /**
   * The file's size in bytes as the window saw it; a granted path's size is measured again.
   */
  public readonly size: number;

  /**
   * Creates the offered file.
   *
   * @param name The file's name.
   * @param mediaType The file's media type.
   * @param filePath The file's absolute path, or `null`.
   * @param bytes A pasted file's bytes, or `null`.
   * @param size The file's size in bytes.
   * @example
   * ```ts
   * import { OfferedFile } from "@noldova/desktop.electron";
   *
   * export const pasted: OfferedFile = new OfferedFile("image.png", "image/png", null, new Uint8Array([137, 80, 78, 71]), 4);
   * ```
   */
  public constructor(name: string, mediaType: string, filePath: string | null, bytes: Uint8Array | null, size: number);

  /**
   * The file the person picked in a file chooser, named by its path, with no media type.
   *
   * @param filePath The picked file's absolute path.
   * @returns The offered file.
   * @example
   * ```ts
   * import { OfferedFile } from "@noldova/desktop.electron";
   *
   * export const picked: OfferedFile = OfferedFile.ofPath("/home/ada/report.pdf");
   * ```
   */
  public static ofPath(filePath: string): OfferedFile;

  /**
   * Reads a file a window's page sent: an object with a `name`, a `type` and a `size`, and either an absolute `path` or
   * `bytes` of that size; with neither, a paste that would take its call past 64 MiB, which is then refused. A blank or overlong name
   * becomes the path's last part, or `pasted`; a type that is not a type and subtype becomes `application/octet-stream`.
   *
   * @param value The value the page sent.
   * @returns The offered file, or `null` when the value is not one.
   * @example
   * ```ts
   * import { OfferedFile } from "@noldova/desktop.electron";
   *
   * export const dropped: OfferedFile | null = OfferedFile.read({ name: "report.pdf", type: "application/pdf", path: "/home/ada/report.pdf", size: 1204 });
   * ```
   */
  public static read(value: unknown): OfferedFile | null;
}

/**
 * What the main process answers a window part that asked for files: each granted file's grant, name, media type and size,
 * and why each other file was not granted.
 */
export declare class IssuedFiles {
  /**
   * The answer when no file was granted or refused, such as when the person cancelled the file chooser.
   */
  public static readonly none: IssuedFiles;

  /**
   * Each granted file as `{ grant, name, mediaType, size }`, never its path.
   */
  public readonly granted: readonly JsonObject[];

  /**
   * One sentence for each file not granted, naming the file and why.
   */
  public readonly refused: readonly string[];

  /**
   * Creates the answer.
   *
   * @param granted The granted files.
   * @param refused Why each other file was not granted.
   * @example
   * ```ts
   * import { IssuedFiles } from "@noldova/desktop.electron";
   *
   * export const issued: IssuedFiles = new IssuedFiles([], ["pipe was not given to the module: it is not a regular file."]);
   * ```
   */
  public constructor(granted: readonly JsonObject[], refused: readonly string[]);

  /**
   * Writes the answer as JSON, `{ granted, refused }`.
   *
   * @returns The answer's JSON form.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { IssuedFiles } from "@noldova/desktop.electron";
   *
   * export const answer: JsonObject = IssuedFiles.none.toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Serves the files runtime parts share with a window on the main process's own scheme, `desktop-file`, each at
 * `desktop-file://<grant>/`. For each request it asks the runtime for the share through `desktop.resolveFileShare`,
 * checks that the share's page is still the one its window shows, opens the file without waiting and, off Windows,
 * without following a link, compares the open file's identity with the share's, and streams the file. A raster image the
 * allow-list names, PNG, JPEG, GIF or WebP, is served with its media type, and any other file as
 * `application/octet-stream`; every answer carries `Access-Control-Allow-Origin: desktop-window://app`,
 * `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` and a sandboxing content security policy. Electron applies
 * no CORS check to a scheme it serves, so the server screens each request before it is sent, in the session's
 * `webRequest`: it cancels one that no frame of the window's page, `desktop-window://app`, sent, before the runtime is
 * asked, and one whose share was granted to another window than the one that sent it. Anything refused is a plain 404, or
 * a cancelled request, with a log line that names the reason, never the path or the grant.
 */
export declare class SharedFileServer {
  /**
   * The scheme with its privileges: standard and secure, with the Fetch API and CORS, so the window's page, of another
   * origin, may fetch it; it never bypasses the page's content security policy.
   */
  public static readonly scheme: CustomScheme;

  /**
   * Creates the server.
   *
   * @param resolveAsync Asks the runtime for a share by its grant.
   * @param isLive Tells whether a window, by its web contents' id, still shows the page of that serial.
   * @param log Writes a refusal's line.
   * @example
   * ```ts
   * import { FileShareResolve, ShellMethods } from "@noldova/desktop.protocol";
   * import { type IRuntimeConnection, SharedFileServer } from "@noldova/desktop.electron";
   *
   * export function createServer(connection: IRuntimeConnection): SharedFileServer {
   *   return new SharedFileServer(t => connection.callAsync(ShellMethods.resolveFileShare, new FileShareResolve(t).toJson()), () => true,
   *     t => process.stderr.write(`${t}\n`));
   * }
   * ```
   */
  public constructor(resolveAsync: (grant: string) => Promise<Response>, isLive: (window: number, page: number) => boolean, log: (line: string) => void);

  /**
   * Serves the scheme on a window's session and screens its requests there, once however many windows share it.
   *
   * @param session The window's session.
   * @example
   * ```ts
   * import type { IMainProcessWindow, SharedFileServer } from "@noldova/desktop.electron";
   *
   * export function serve(server: SharedFileServer, window: IMainProcessWindow): void {
   *   server.serveOn(window.webContents.session);
   * }
   * ```
   */
  public serveOn(session: IWindowSession): void;

  /**
   * Answers one request on the scheme: the file's bytes, or a plain 404 when the request is not a `GET` of a share's
   * exact address, the runtime refuses the grant, the share's page ended, the file can't be opened, or it changed or was
   * replaced since it was shared.
   *
   * @param request The request.
   * @returns The answer.
   * @example
   * ```ts
   * import type { SharedFileServer } from "@noldova/desktop.electron";
   *
   * export function loadAsync(server: SharedFileServer): Promise<globalThis.Response> {
   *   return server.serveAsync(new Request("desktop-file://8c1f0a3e9b2d4c6f8e0a1b3c5d7e9f21/"));
   * }
   * ```
   */
  public serveAsync(request: Request): Promise<globalThis.Response>;
}

/**
 * Serves the window app's built files on the main process's own scheme, `desktop-window`, so every window loads its page
 * from `desktop-window://app/index.html` and the page has a real, secure origin, `desktop-window://app`, rather than the
 * opaque origin of a `file:` page. It answers only a `GET` of a path on the host `app`, with no query, that names a file
 * inside the window app's folder once links are resolved: a `.` or `..` segment, an encoded slash, backslash or NUL, a
 * link that leads out of the folder, a folder or a file that can't be read gets a plain 404 and a log line with the
 * reason, which names the file or the folder only when it is one inside the window app's folder. A file is served with its
 * media type by its extension, `application/octet-stream` for an extension it doesn't know, and with
 * `X-Content-Type-Options: nosniff`; the page's own content security policy stays in its HTML.
 */
export declare class WindowPageServer {
  /**
   * The scheme with its privileges: standard and secure, so its pages have a real, secure origin, with the Fetch API and
   * V8's code cache; never CORS or a bypass of the page's content security policy.
   */
  public static readonly scheme: CustomScheme;

  /**
   * Creates the server.
   *
   * @param folder The folder that holds the window app's built files, such as `MainProcessSettings.windowFolder`.
   * @param log Writes a refusal's line.
   * @example
   * ```ts
   * import { MainProcessSettings, WindowPageServer } from "@noldova/desktop.electron";
   *
   * export function createServer(settings: MainProcessSettings): WindowPageServer {
   *   return new WindowPageServer(settings.windowFolder, t => process.stderr.write(`${t}\n`));
   * }
   * ```
   */
  public constructor(folder: string, log: (line: string) => void);

  /**
   * Serves the scheme on a window's session, once however many windows share it.
   *
   * @param session The window's session.
   * @example
   * ```ts
   * import type { IMainProcessWindow, WindowPageServer } from "@noldova/desktop.electron";
   *
   * export function serve(server: WindowPageServer, window: IMainProcessWindow): void {
   *   server.serveOn(window.webContents.session);
   * }
   * ```
   */
  public serveOn(session: IWindowSession): void;

  /**
   * Answers one request on the scheme: the file's bytes, or a plain 404 when the request is not a `GET` of a path on the
   * host `app` with no query, the path has a `.` or `..` segment or an encoded separator, it names nothing inside the
   * window app's folder once links are resolved, or the file can't be read.
   *
   * @param request The request.
   * @returns The answer.
   * @example
   * ```ts
   * import type { WindowPageServer } from "@noldova/desktop.electron";
   *
   * export function loadAsync(server: WindowPageServer): Promise<globalThis.Response> {
   *   return server.serveAsync(new Request("desktop-window://app/index.html"));
   * }
   * ```
   */
  public serveAsync(request: Request): Promise<globalThis.Response>;
}

/**
 * Issues file grants for the files a window part offers a module, through `desktop.grantFile`. A path is resolved to the
 * real file it names, which must be a regular file, never a folder, a FIFO, a socket or a device, and is granted with its
 * identity; it is never opened here, so nothing can block. On Windows only a path on a drive is granted, never a network or
 * device path: another path is refused before any file system call, a link that leads off the drive before it is followed,
 * and a file whose real path is off the drive, such as one on a mapped network drive, before it is granted. A paste's bytes are staged as a new file named by its grant in
 * the staged folder, at most 64 MiB in one call and 256 MiB in the folder, and the copy is deleted when the runtime refuses
 * it. Calls are issued one at a time, so concurrent calls stay within those limits.
 */
export declare class FileGrantIssuer {
  /**
   * Creates the issuer.
   *
   * @param stagedFolder The data directory's staged folder, which the runtime clears.
   * @param platform The platform whose path rules apply, such as `process.platform`.
   * @param files The file system calls that resolve a path, such as Node.js's `lstat`, `readlink` and `realpath`.
   * @param grantAsync Sends one grant to the runtime.
   * @param drawGrant Draws a new grant; 16 random bytes in hexadecimal by default.
   * @example
   * ```ts
   * import { lstat, readlink, realpath } from "node:fs/promises";
   *
   * import { ShellMethods } from "@noldova/desktop.protocol";
   * import { FileGrantIssuer, type IRuntimeConnection } from "@noldova/desktop.electron";
   * import type { DataDirectory } from "@noldova/desktop.runtime";
   *
   * export function createIssuer(directory: DataDirectory, connection: IRuntimeConnection): FileGrantIssuer {
   *   return new FileGrantIssuer(directory.stagedFolder, process.platform, { lstat, readlink, realpath },
   *     t => connection.callAsync(ShellMethods.grantFile, t.toJson()));
   * }
   * ```
   */
  public constructor(stagedFolder: string, platform: string, files: IShownPathFiles, grantAsync: (grant: FileGrant) => Promise<Response>, drawGrant?: () => string);

  /**
   * Grants each offered file to the module for the window's page, in order.
   *
   * @param files The offered files.
   * @param module The module whose runtime part may redeem the grants.
   * @param window The window, by its web contents' id.
   * @param page The serial of the window's page.
   * @param lifetime How long each grant lives, in milliseconds.
   * @returns The granted files and why each other one was not granted; a file the runtime refuses is refused with its reason.
   * @example
   * ```ts
   * import { type FileGrantIssuer, type IssuedFiles, OfferedFile } from "@noldova/desktop.electron";
   *
   * export function grantAsync(issuer: FileGrantIssuer, window: number, page: number): Promise<IssuedFiles> {
   *   return issuer.issueAsync([OfferedFile.ofPath("/home/ada/report.pdf")], "notes", window, page, 600_000);
   * }
   * ```
   */
  public issueAsync(files: readonly OfferedFile[], module: string, window: number, page: number, lifetime: number): Promise<IssuedFiles>;
}

/**
 * Where the update feed is and which of its files belong to this platform and processor.
 */
export declare class FeedSource {
  /**
   * The feed's URL, ending in `/`.
   */
  public readonly feed: string;
  /**
   * The update information's file, `latest-<platform>-<arch>.yml`.
   */
  public readonly channelFile: string;
  /**
   * The package's name without a version, `<product>-<platform>-<arch>.<ext>` for a source {@link FeedSource.create}
   * makes, which a feed whose files carry no version lists for every version.
   * `<product>` is the product's name with only its letters A to Z, digits, `.`, `_` and `-`, from the first letter or
   * digit on.
   */
  public readonly packageFile: string;
  /**
   * Fetches a URL anonymously, following redirects, until the signal aborts.
   */
  public readonly fetchAsync: (url: string, signal: AbortSignal) => Promise<IFeedResponse>;
  /**
   * Gives the signal that aborts a fetch after the milliseconds it takes, `AbortSignal.timeout` unless the source was
   * given another.
   */
  public readonly timeout: (milliseconds: number) => AbortSignal;
  /**
   * Names the package of a version as the update information lists it and the feed serves it,
   * `<product>-<version>-<platform>-<arch>.<ext>` for a source {@link FeedSource.create} makes, with the product's name
   * as in {@link FeedSource.packageFile}.
   */
  public readonly formatReleasedFile: (version: string) => string;

  /**
   * Creates the source.
   *
   * @param feed The feed's URL, ending in `/`.
   * @param channelFile The update information's file.
   * @param packageFile The package's name without a version.
   * @param fetchAsync Fetches a URL anonymously, following redirects, until the signal aborts; the signal aborts when the
   * feed hasn't answered with the whole information file within 30 seconds.
   * @param timeout Gives the signal that aborts a fetch after the milliseconds it takes; `AbortSignal.timeout` by default.
   * @param formatReleasedFile Names the package of the version the update information names, as it lists it; by default
   * `packageFile` for every version.
   * @example
   * ```ts
   * import { FeedSource } from "@noldova/desktop.electron";
   *
   * export const source: FeedSource = new FeedSource("http://127.0.0.1:8080/", "latest-linux-x64.yml", "NoldovaDesktopSample-linux-x64.AppImage", (url, signal) => fetch(url, { signal }),
   *   undefined, version => `NoldovaDesktopSample-${version}-linux-x64.AppImage`);
   * ```
   */
  public constructor(feed: string, channelFile: string, packageFile: string, fetchAsync: (url: string, signal: AbortSignal) => Promise<IFeedResponse>, timeout?: (milliseconds: number) => AbortSignal,
    formatReleasedFile?: (version: string) => string);

  /**
   * Creates the source of a platform and processor: Windows' installer, macOS's ZIP or Linux's AppImage, or its Debian
   * package for a copy installed from one, on x64 or ARM64; the feed has 30 seconds to answer.
   *
   * @param feed The product's feed, or `null` for a build that never checks.
   * @param productName The product's name, which starts the package's name with only its letters A to Z, digits, `.`,
   * `_` and `-`, from the first letter or digit on: `Noldova Desktop Sample` gives `NoldovaDesktopSample`.
   * @param platform Node's platform, such as `win32`.
   * @param architecture Node's processor, such as `arm64`.
   * @param fetchAsync Fetches a URL anonymously, following redirects, until the signal aborts.
   * @param isDebianPackage Whether this copy was installed from the Debian package, as {@link DebianPackage.isInstalled}
   * tells, so that on Linux the source names the `.deb` rather than the AppImage; `false` by default.
   * @returns The source, or `null` when there is no feed or the target has no packages.
   * @example
   * ```ts
   * import { FeedSource } from "@noldova/desktop.electron";
   *
   * export const source: FeedSource | null = FeedSource.create("http://127.0.0.1:8080/", "Noldova Desktop Sample", process.platform, process.arch, (url, signal) => fetch(url, { signal }));
   * ```
   */
  public static create(feed: string | null, productName: string, platform: string, architecture: string, fetchAsync: (url: string, signal: AbortSignal) => Promise<IFeedResponse>,
    isDebianPackage?: boolean): FeedSource | null;
}

/**
 * The part of an Electron session's `webRequest` that {@link FeedRequestGuard} uses.
 */
export interface IFeedWebRequest {
  /**
   * Decides, before it is sent, whether a request of the session goes ahead, a redirect's next request too.
   *
   * @param listener Gets the request's URL and answers whether to cancel it.
   * @example
   * ```ts
   * import type { IFeedWebRequest } from "@noldova/desktop.electron";
   *
   * export function allowHttps(webRequest: IFeedWebRequest): void {
   *   webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith("https:") }));
   * }
   * ```
   */
  onBeforeRequest(listener: (details: { readonly url: string }, callback: (response: { readonly cancel: boolean }) => void) => void): void;

  /**
   * Gives the headers a request of the session sends.
   *
   * @param listener Gets the request's headers and answers with those it sends.
   * @example
   * ```ts
   * import type { IFeedWebRequest } from "@noldova/desktop.electron";
   *
   * export function sendAsIs(webRequest: IFeedWebRequest): void {
   *   webRequest.onBeforeSendHeaders((details, callback) => callback({ requestHeaders: { ...details.requestHeaders } }));
   * }
   * ```
   */
  onBeforeSendHeaders(listener: (details: { readonly id: number; readonly requestHeaders: Readonly<Record<string, string>> },
    callback: (response: { readonly requestHeaders: Record<string, string> }) => void) => void): void;

  /**
   * Tells when the first byte of a request's response arrives.
   *
   * @param listener Gets the request's identifier, its response's HTTP status and its URL, a redirect's target for a redirected request.
   * @example
   * ```ts
   * import type { IFeedWebRequest } from "@noldova/desktop.electron";
   *
   * export function logAnswers(webRequest: IFeedWebRequest): void {
   *   webRequest.onResponseStarted(details => console.log(`Request ${details.id} was answered.`));
   * }
   * ```
   */
  onResponseStarted(listener: (details: { readonly id: number; readonly statusCode: number; readonly url: string }) => void): void;

  /**
   * Tells when a request fails before or while its response arrives.
   *
   * @param listener Gets the request's identifier.
   * @example
   * ```ts
   * import type { IFeedWebRequest } from "@noldova/desktop.electron";
   *
   * export function logFailures(webRequest: IFeedWebRequest): void {
   *   webRequest.onErrorOccurred(details => console.log(`Request ${details.id} failed.`));
   * }
   * ```
   */
  onErrorOccurred(listener: (details: { readonly id: number }) => void): void;
}

/**
 * The part of an Electron session that {@link FeedSession} uses: its `webRequest` and `fetch`.
 */
export interface IFeedNetSession {
  /**
   * The session's request events.
   */
  readonly webRequest: IFeedWebRequest;

  /**
   * Fetches a URL through the session.
   *
   * @param url The URL.
   * @param init The signal that aborts the request.
   * @returns A promise of the response.
   * @example
   * ```ts
   * import type { IFeedNetSession, IFeedResponse } from "@noldova/desktop.electron";
   *
   * export function fetchAsync(session: IFeedNetSession, url: string): Promise<IFeedResponse> {
   *   return session.fetch(url, { signal: AbortSignal.timeout(30000) });
   * }
   * ```
   */
  fetch(url: string, init: { readonly signal: AbortSignal }): Promise<IFeedResponse>;
}

/**
 * Keeps the date of an app's last update check marked as the day's first, by the app's local date, and nothing else.
 */
export declare class DailyCheckMark {
  /**
   * Creates the mark kept in a file.
   *
   * @param file The file that holds the date of the last marked check.
   * @param now Gives the current time.
   * @param log Writes a line to the main process's log, when the date could not be recorded.
   * @example
   * ```ts
   * import { DailyCheckMark } from "@noldova/desktop.electron";
   *
   * const mark = new DailyCheckMark("/tmp/last-daily-update-check", () => new Date(), console.log);
   * ```
   */
  public constructor(file: string, now: () => Date, log: (text: string) => void);

  /**
   * Formats a local date as the mark's file holds it.
   *
   * @param date The date.
   * @returns The local date, such as `2026-11-08`.
   * @example
   * ```ts
   * import { DailyCheckMark } from "@noldova/desktop.electron";
   *
   * const today = DailyCheckMark.formatDate(new Date());
   * ```
   */
  public static formatDate(date: Date): string;

  /**
   * Takes the day's mark: a call gets it unless the file, read on every call, or this mark already holds today's local date,
   * and then the mark holds the date until it is recorded or released.
   * Calls take their turn one after another, so two requests at once never both get it.
   *
   * @returns A promise of whether this request carries the day's mark.
   * @example
   * ```ts
   * import type { DailyCheckMark } from "@noldova/desktop.electron";
   *
   * export function isFirstTodayAsync(mark: DailyCheckMark): Promise<boolean> {
   *   return mark.takeAsync();
   * }
   * ```
   */
  public takeAsync(): Promise<boolean>;

  /**
   * Records the date the mark holds in its file, once the marked request was answered; it does nothing when the mark holds no date.
   * When the date can't be written, the mark still holds for this main process, and the failure is logged.
   *
   * @returns A promise that settles once the date is written or the failure logged.
   * @example
   * ```ts
   * import type { DailyCheckMark } from "@noldova/desktop.electron";
   *
   * export function answeredAsync(mark: DailyCheckMark): Promise<void> {
   *   return mark.recordAsync();
   * }
   * ```
   */
  public recordAsync(): Promise<void>;

  /**
   * Releases the date the mark holds, when the marked request failed, so the day's next request takes the mark.
   *
   * @example
   * ```ts
   * import type { DailyCheckMark } from "@noldova/desktop.electron";
   *
   * export function failed(mark: DailyCheckMark): void {
   *   mark.release();
   * }
   * ```
   */
  public release(): void;
}

/**
 * Keeps the updater's requests to the feed: each request, a redirect's too, goes only to the feed's origin or GitHub's release asset
 * host, and anything else is cancelled and logged with its host alone. A request sends the User-Agent that names the app, its
 * version, platform and architecture, and `daily` on the day's first request, and of its own headers only `Accept`, `Range` and
 * `Cache-Control`. The day's mark is recorded once the marked request's response starts, and released when it fails.
 */
export declare class FeedRequestGuard {
  /**
   * Creates the guard of a feed.
   *
   * @param feed The feed's folder URL.
   * @param product The app's slug, version, platform and architecture.
   * @param mark The day's first-check mark.
   * @param log Writes a line to the main process's log.
   * @example
   * ```ts
   * import { DailyCheckMark, FeedRequestGuard } from "@noldova/desktop.electron";
   *
   * const mark = new DailyCheckMark("/tmp/last-daily-update-check", () => new Date(), console.log);
   * const guard = new FeedRequestGuard("https://updates.example.test/", ["sample-app", "1.2.3", "linux", "x64"], mark, console.log);
   * ```
   */
  public constructor(feed: string, product: readonly [slug: string, version: string, platform: string, architecture: string], mark: DailyCheckMark,
    log: (text: string) => void);

  /**
   * Formats the User-Agent of an app's update requests.
   *
   * @param product The app's slug, version, platform and architecture.
   * @param isDaily Whether the request is the day's first.
   * @returns The User-Agent, such as `sample-app/1.2.3 (linux; x64)`, or `sample-app/1.2.3 (linux; x64; daily)` for the day's first.
   * @example
   * ```ts
   * import { FeedRequestGuard } from "@noldova/desktop.electron";
   *
   * const userAgent = FeedRequestGuard.formatUserAgent(["sample-app", "1.2.3", process.platform, process.arch], false);
   * ```
   */
  public static formatUserAgent(product: readonly [slug: string, version: string, platform: string, architecture: string], isDaily: boolean): string;

  /**
   * Says whether a request may go to a URL: one on the feed's origin or GitHub's release asset host.
   *
   * @param url The request's URL.
   * @returns Whether the request may go ahead.
   * @example
   * ```ts
   * import type { FeedRequestGuard } from "@noldova/desktop.electron";
   *
   * export function isAllowed(guard: FeedRequestGuard, url: string): boolean {
   *   return guard.allows(url);
   * }
   * ```
   */
  public allows(url: string): boolean;

  /**
   * Gives the headers a request sends: of its own only `Accept`, `Range` and `Cache-Control`, and the guard's User-Agent.
   *
   * @param headers The request's headers.
   * @param isDaily Whether the request is the day's first.
   * @returns The headers to send.
   * @example
   * ```ts
   * import type { FeedRequestGuard } from "@noldova/desktop.electron";
   *
   * export function headersOf(guard: FeedRequestGuard): Record<string, string> {
   *   return guard.headersOf({ Accept: "*\/*" }, false);
   * }
   * ```
   */
  public headersOf(headers: Readonly<Record<string, string>>, isDaily: boolean): Record<string, string>;

  /**
   * Keeps a session's requests by the guard's rules.
   *
   * @param webRequest The session's `webRequest`.
   * @example
   * ```ts
   * import type { FeedRequestGuard, IFeedWebRequest } from "@noldova/desktop.electron";
   *
   * export function guard(feed: FeedRequestGuard, webRequest: IFeedWebRequest): void {
   *   feed.install(webRequest);
   * }
   * ```
   */
  public install(webRequest: IFeedWebRequest): void;

  /**
   * Gives, once, a refused response for the last response the guard saw with an HTTP status outside 200 to 599, which Electron's
   * fetch rejects without its status; the guard logs that status and the response's host when it sees it.
   *
   * @returns The refused response, with that status and the response's URL, or `undefined` when there was none since the last call.
   * @example
   * ```ts
   * import type { FeedRequestGuard, IFeedResponse } from "@noldova/desktop.electron";
   *
   * export function refusedOf(guard: FeedRequestGuard): IFeedResponse | undefined {
   *   return guard.takeRefused();
   * }
   * ```
   */
  public takeRefused(): IFeedResponse | undefined;
}

/**
 * The session the updater fetches its feed through: it creates the session on the first fetch, installs a guard on it before
 * that fetch goes out, and reuses the session afterwards.
 */
export declare class FeedSession {
  /**
   * Creates the feed's session.
   *
   * @param create Creates the session, on the first fetch.
   * @param guard The guard installed on the session.
   * @example
   * ```ts
   * import { FeedSession, type FeedRequestGuard, type IFeedNetSession } from "@noldova/desktop.electron";
   *
   * export function sessionOf(create: () => IFeedNetSession, guard: FeedRequestGuard): FeedSession {
   *   return new FeedSession(create, guard);
   * }
   * ```
   */
  public constructor(create: () => IFeedNetSession, guard: FeedRequestGuard);

  /**
   * Fetches a URL through the guarded session. A fetch that ends with `net::ERR_NO_BUFFER_SPACE` is made again, three times in all:
   * on Windows 11, Chromium gives each new connection a random local port, and Windows at times refuses such a connection with that
   * error though the next one succeeds.
   *
   * @param url The URL.
   * @param signal Aborts the request.
   * @returns A promise of the response; when a response starts with an HTTP status outside 200 to 599, at once a response that
   * is not ok, with that status, and the request is aborted.
   * @example
   * ```ts
   * import type { FeedSession, IFeedResponse } from "@noldova/desktop.electron";
   *
   * export function fetchLatestAsync(session: FeedSession): Promise<IFeedResponse> {
   *   return session.fetchAsync("https://updates.example.test/latest.yml", AbortSignal.timeout(30000));
   * }
   * ```
   */
  public fetchAsync(url: string, signal: AbortSignal): Promise<IFeedResponse>;
}

/**
 * electron-updater's provider for Noldova Desktop Sample's feed: it reads the update information of the source's target and gives
 * the package it names, resolved against the URL that answered, so the package comes from the same release.
 */
export declare class FeedProvider extends Provider<UpdateInfo> {
  /**
   * Creates the provider, as electron-updater does for a custom provider.
   *
   * @param options The feed's options, whose `source` is a {@link FeedSource}.
   * @param _updater The updater, which the provider does not use.
   * @param runtimeOptions electron-updater's runtime options, as it passes them to a custom provider.
   * @throws {ArgumentException} When the options hold no source, or the runtime options no electron-updater HTTP executor.
   * @example
   * ```ts
   * import { FeedProvider, type FeedSource, type IFeedRuntimeOptions } from "@noldova/desktop.electron";
   *
   * export function create(source: FeedSource, runtimeOptions: IFeedRuntimeOptions): FeedProvider {
   *   return new FeedProvider({ source }, null, runtimeOptions);
   * }
   * ```
   */
  public constructor(options: Readonly<Record<string, unknown>>, _updater: unknown, runtimeOptions: IFeedRuntimeOptions);

  /**
   * Reads the update information: its version and a package named as the source's, with a SHA-512 and a size.
   *
   * @returns A promise of the information; it rejects with an {@link UpdateException} when the feed cannot be
   * reached or refuses, or the information is invalid.
   * @example
   * ```ts
   * import type { FeedProvider } from "@noldova/desktop.electron";
   *
   * export async function latestAsync(provider: FeedProvider): Promise<string> {
   *   return (await provider.getLatestVersion()).version;
   * }
   * ```
   */
  public getLatestVersion(): Promise<UpdateInfo>;

  /**
   * Gives the package to download, beside the update information that was read.
   *
   * @param updateInfo The update information {@link FeedProvider.getLatestVersion} gave.
   * @returns The package.
   * @throws {UpdateException} When no information was read or it names no such package.
   * @example
   * ```ts
   * import type { UpdateInfo } from "electron-updater";
   * import type { FeedProvider } from "@noldova/desktop.electron";
   *
   * export function packageUrl(provider: FeedProvider, info: UpdateInfo): string | undefined {
   *   return provider.resolveFiles(info)[0]?.url.href;
   * }
   * ```
   */
  public resolveFiles(updateInfo: UpdateInfo): ResolvedUpdateFileInfo[];
}

/**
 * Drives electron-updater against Noldova Desktop Sample's feed: it checks without downloading, offers only a higher version without
 * a prerelease suffix, installs nothing by itself and gives each failure its reason.
 */
export declare class FeedUpdater implements IUpdater {
  /**
   * The file the last download in this process gave, where {@link FeedUpdater.holdAsync} moved it if it did, or `null` before one
   * has and while a download runs that no held package waits beside.
   */
  public get downloadedFile(): string | null;

  /**
   * Creates the updater and sets electron-updater up.
   *
   * @param updater electron-updater's updater for the platform.
   * @param source The feed.
   * @param installationFolder The installation's folder, which holds electron-updater's settings file
   * `update-config.json` and whose name, the installation's id, names its cache folder.
   * @param cacheRoot The user's cache folder, where electron-updater keeps `<slug>-updater-<installation id>`.
   * @param productSlug The product's slug.
   * @param verifyAsync Checks a downloaded file, given the update information of the last check, resolving to `null`
   * when it is the product's publisher's on Windows, or signed by a key the product ships on Linux, and otherwise to
   * why not; or `null` on macOS, whose updates Squirrel.Mac checks.
   * @param log Records the updater's warnings and errors, why a download failed its check, before the download is
   * deleted, and a download that failed its check but could not be deleted.
   * @example
   * ```ts
   * import { AppImageUpdater } from "electron-updater";
   * import { FeedSource, FeedUpdater } from "@noldova/desktop.electron";
   *
   * export const updater: FeedUpdater = new FeedUpdater(new AppImageUpdater(),
   *   new FeedSource("http://127.0.0.1:8080/", "latest-linux-x64.yml", "NoldovaDesktopSample-linux-x64.AppImage", (url, signal) => fetch(url, { signal })),
   *   "/home/person/.local/state/noldova/desktop/installations/0123456789abcdef", "/home/person/.cache", "noldova-desktop", null, console.error);
   * ```
   */
  public constructor(
    updater: IAppUpdater,
    source: FeedSource,
    installationFolder: string,
    cacheRoot: string,
    productSlug: string,
    verifyAsync: ((file: string, info: UpdateInfo | null) => Promise<string | null>) | null,
    log: (text: string) => void);

  /**
   * Checks the feed; before the first check it writes electron-updater's settings and then points it at the feed, since
   * naming the settings file drops the feed set before.
   *
   * @returns A promise of the newer version, or `null` when this one is up to date; it rejects with an
   * {@link UpdateException} that gives the reason, by default that the update stopped on an unexpected error.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function checkAsync(updater: FeedUpdater): Promise<string | null> {
   *   return updater.checkAsync();
   * }
   * ```
   */
  public checkAsync(): Promise<string | null>;

  /**
   * Downloads the version the last check found; electron-updater checks its SHA-512, and then the updater checks its
   * publisher, deleting a file that fails.
   *
   * @param version The version the last check found.
   * @param onProgress Receives the progress as a whole percentage.
   * @returns A promise of the downloaded file; it rejects with an {@link UpdateException} that gives the reason, by
   * default that the download was interrupted, and with an unexpected error when the file is not
   * {@link FeedUpdater.formatPackagePath} for the version.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function downloadAsync(updater: FeedUpdater): Promise<string> {
   *   return updater.downloadAsync("1.3.0", t => console.log(`${t}%`));
   * }
   * ```
   */
  public downloadAsync(version: string, onProgress: (percent: number) => void): Promise<string>;

  /**
   * Gives the only file a download of a version may give: the name electron-updater keeps it under, the last part of
   * the address {@link FeedProvider} gives, the source's {@link FeedSource.formatReleasedFile} for the version, in the
   * `pending` folder of its cache folder for the installation.
   *
   * @param version The version.
   * @returns The package's path.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function isPackage(updater: FeedUpdater, file: string): boolean {
   *   return file === updater.formatPackagePath("1.3.0");
   * }
   * ```
   */
  public formatPackagePath(version: string): string;

  /**
   * Gives where a ready version's package is kept while a newer one downloads: the version's released package in a
   * folder of its own beside the downloads.
   *
   * @param version The version.
   * @returns The package's path.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function isHeld(updater: FeedUpdater, file: string): boolean {
   *   return file === updater.formatHeldPath("1.3.0");
   * }
   * ```
   */
  public formatHeldPath(version: string): string;

  /**
   * Gives the signature the update information of the last check carries for a file, as
   * {@link UpdateSignatureCheck.readSignature} reads it.
   *
   * @param file The downloaded package.
   * @returns The signature, in base64, or `null` before a check or when the information carries none for the file.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function readSignature(updater: FeedUpdater): string | null {
   *   return updater.readSignature(updater.formatPackagePath("1.3.0"));
   * }
   * ```
   */
  public readSignature(file: string): string | null;

  /**
   * Moves a ready version's package to {@link FeedUpdater.formatHeldPath}, unless it is there, and then empties the downloads,
   * since a download of another version empties them too. The next download then needs room for itself and once more
   * for the held package, so that it can still be installed.
   *
   * @param version The ready version.
   * @param file Its package.
   * @returns A promise of the package's path; it rejects with an {@link UpdateException} when it can't be moved, which
   * leaves it where it is.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function holdAsync(updater: FeedUpdater): Promise<string> {
   *   return updater.holdAsync("1.3.0", updater.formatPackagePath("1.3.0"));
   * }
   * ```
   */
  public holdAsync(version: string, file: string): Promise<string>;

  /**
   * Removes the held package, if any.
   *
   * @returns A promise that settles once it is removed or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function dropAsync(updater: FeedUpdater): Promise<void> {
   *   return updater.dropHeldAsync();
   * }
   * ```
   */
  public dropHeldAsync(): Promise<void>;

  /**
   * Removes the package of one version, downloaded or held, such as one that is no newer than the running app.
   *
   * @param version The version whose package is removed.
   * @returns A promise that settles once it is removed or the failure is logged; it never rejects.
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function dropAsync(updater: FeedUpdater): Promise<void> {
   *   return updater.dropPackageAsync("1.4.0");
   * }
   * ```
   */
  public dropPackageAsync(version: string): Promise<void>;

  /**
   * Cancels the download in progress, if any.
   *
   * @example
   * ```ts
   * import type { FeedUpdater } from "@noldova/desktop.electron";
   *
   * export function quit(updater: FeedUpdater): void {
   *   updater.cancel();
   * }
   * ```
   */
  public cancel(): void;
}

/**
 * Lets one main process of an installation check for updates at a time with `update-check.lock` in the installation's
 * folder, which names the holder's process. It is created whole through a temporary file and a link, and a lock whose
 * process is gone, or that cannot be read as a process, is taken over; a lock that cannot be read at all counts as
 * held.
 */
export declare class UpdateCheckLock implements IUpdateCheckLock {
  /**
   * Creates the lock.
   *
   * @param folder The installation's folder.
   * @param stampAsync Gives this main process's process, or `null` when it cannot be found.
   * @param isRunningAsync Whether a holder's process still runs.
   * @param log Records a lock that could not be removed.
   * @example
   * ```ts
   * import type { Installation, ProcessPresence } from "@noldova/desktop.runtime";
   * import { UpdateCheckLock } from "@noldova/desktop.electron";
   *
   * export function create(installation: Installation, presence: ProcessPresence): UpdateCheckLock {
   *   return new UpdateCheckLock(installation.folder, async () => (await presence.stampAsync([[process.pid, "mainProcess"]]))[0] ?? null, t => presence.isRunningAsync(t), console.error);
   * }
   * ```
   */
  public constructor(folder: string, stampAsync: () => Promise<UpdateProcess | null>, isRunningAsync: (holder: UpdateProcess) => Promise<boolean>, log: (text: string) => void);

  /**
   * Takes the lock unless another running main process holds it; a lock that still names this main process's process, left
   * behind by a release that failed, is taken back.
   *
   * @returns A promise of whether this main process now holds the lock.
   * @throws {UpdateException} Rejected when this main process's process cannot be found.
   * @throws {Error} Rejected when the lock can neither be created nor found, or a stale one cannot be removed. A stale lock is removed
   * through the runtime's `StaleFileRemoval`, only while it still holds the text judged stale, so main processes racing to
   * take it over end with one holder.
   * @example
   * ```ts
   * import type { UpdateCheckLock } from "@noldova/desktop.electron";
   *
   * export function tryAsync(lock: UpdateCheckLock): Promise<boolean> {
   *   return lock.tryAcquireAsync();
   * }
   * ```
   */
  public tryAcquireAsync(): Promise<boolean>;

  /**
   * Lets go of the lock this main process holds; a lock another main process has taken over since is left in place, and a lock
   * that cannot be removed is logged and left behind.
   *
   * @returns A promise that settles once the lock is let go; it never rejects.
   * @example
   * ```ts
   * import type { UpdateCheckLock } from "@noldova/desktop.electron";
   *
   * export function releaseAsync(lock: UpdateCheckLock): Promise<void> {
   *   return lock.releaseAsync();
   * }
   * ```
   */
  public releaseAsync(): Promise<void>;
}

/**
 * Checks that a Windows update carries a valid signature by the publisher. It reads the signature through the
 * runtime's Windows addon, off the main thread, and passes it only when Windows verifies it and its signer's
 * distinguished name holds every field of the publisher's; any other signature, one without a readable signer or a
 * failed read counts as failed, with one line saying why.
 */
export declare class PublisherCheck {
  /**
   * Creates the check.
   *
   * @param publisher The publisher's distinguished name, or null for an unsigned build, which fails every check.
   * @param signatures Reads a file's signature, as {@link IWindowsProcessApi.verifySignatureAsync} does.
   * @param log Records each check, its duration and whether it passed, in one line; the reason of a failure is left to
   * the caller, so it is logged once: {@link FeedUpdater} logs it before it deletes the download, and a handoff names
   * it in the exception it rejects with.
   * @param now Gives the time in milliseconds.
   * @example
   * ```ts
   * import { WindowsProcessApi } from "@noldova/desktop.runtime";
   * import { PublisherCheck } from "@noldova/desktop.electron";
   *
   * export const check: PublisherCheck = new PublisherCheck("CN=Fixture Works, O=Fixture Works, C=US", WindowsProcessApi.create(), console.log, Date.now);
   * ```
   */
  public constructor(publisher: string | null, signatures: Pick<IWindowsProcessApi, "verifySignatureAsync">, log: (text: string) => void, now: () => number);

  /**
   * Checks a file.
   *
   * @param file The downloaded installer.
   * @returns A promise of `null` when the signature is the publisher's, otherwise of why it is not.
   * @example
   * ```ts
   * import type { PublisherCheck } from "@noldova/desktop.electron";
   *
   * export async function isSignedAsync(check: PublisherCheck, file: string): Promise<boolean> {
   *   return await check.checkAsync(file) === null;
   * }
   * ```
   */
  public checkAsync(file: string): Promise<string | null>;
}

/**
 * Checks that a Linux update carries a valid Ed25519 signature by one of the keys the product ships. The signature is
 * the file's entry's `signature` in the update information, over the text `noldova-desktop-update/1`, the version, the
 * target such as `linux-x64`, the file's name and its SHA-512 in base64, each followed by a line feed; the check hashes
 * the downloaded file again. A build that ships no key, a file the information doesn't list, a missing or invalid
 * signature, a hash that differs or a failed check counts as failed, with one line saying why.
 */
export declare class UpdateSignatureCheck {
  /**
   * Creates the check.
   *
   * @param keys The product's `linuxUpdateKeys`; none fails every check.
   * @param platform The platform, `process.platform`.
   * @param architecture The processor, `process.arch`.
   * @param log Records each check, its duration and whether it passed, in one line; the reason of a failure is left to
   * the caller, so it is logged once: {@link FeedUpdater} logs it before it deletes the download, and a handoff names
   * it in the exception it rejects with.
   * @param now Gives the time in milliseconds.
   * @example
   * ```ts
   * import { ProductInfo } from "@noldova/desktop.runtime";
   * import { UpdateSignatureCheck } from "@noldova/desktop.electron";
   *
   * export const check: UpdateSignatureCheck = new UpdateSignatureCheck(ProductInfo.current.linuxUpdateKeys, process.platform, process.arch, console.log, Date.now);
   * ```
   */
  public constructor(keys: readonly string[], platform: string, architecture: string, log: (text: string) => void, now: () => number);

  /**
   * Checks a file.
   *
   * @param file The downloaded package.
   * @param info The update information that offered it, or `null` when none was read.
   * @returns A promise of `null` when a key the product ships signed it, otherwise of why not.
   * @example
   * ```ts
   * import type { UpdateInfo } from "electron-updater";
   * import type { UpdateSignatureCheck } from "@noldova/desktop.electron";
   *
   * export async function isSignedAsync(check: UpdateSignatureCheck, file: string, info: UpdateInfo): Promise<boolean> {
   *   return await check.checkAsync(file, info) === null;
   * }
   * ```
   */
  public checkAsync(file: string, info: UpdateInfo | null): Promise<string | null>;

  /**
   * Checks a ready update again before its handoff, as after a restart: its file's SHA-512 now, its name, its version
   * and the build's target, against the signature its record keeps. A record without a signature, or a signature that
   * no key the product ships made over that file, counts as failed.
   *
   * @param record The ready update's record.
   * @returns A promise of `null` when a key the product ships signed the file, otherwise of why not.
   * @example
   * ```ts
   * import type { UpdateReadyRecord, UpdateSignatureCheck } from "@noldova/desktop.electron";
   *
   * export async function isStillSignedAsync(check: UpdateSignatureCheck, record: UpdateReadyRecord): Promise<boolean> {
   *   return await check.checkReadyAsync(record) === null;
   * }
   * ```
   */
  public checkReadyAsync(record: UpdateReadyRecord): Promise<string | null>;

  /**
   * Reads the signature the update information carries for a file, the `signature` field of its entry in `files`,
   * which electron-updater keeps as the feed's YAML gives it.
   *
   * @param info The update information, or `null` when none was read.
   * @param file The package, whose name is its entry's `url`.
   * @returns The signature, in base64, or `null` when the information lists no such file or carries no signature for it.
   * @example
   * ```ts
   * import type { UpdateInfo } from "electron-updater";
   * import { UpdateSignatureCheck } from "@noldova/desktop.electron";
   *
   * export function hasSignature(info: UpdateInfo): boolean {
   *   return UpdateSignatureCheck.readSignature(info, "/tmp/NoldovaDesktopSample-1.3.0-linux-x64.AppImage") !== null;
   * }
   * ```
   */
  public static readSignature(info: UpdateInfo | null, file: string): string | null;
}

/**
 * The update's state as the window reads it.
 */
export declare class UpdateStatus {
  /**
   * The state of a build that names no feed.
   */
  public static readonly off: UpdateStatus;

  /**
   * The state's kind.
   */
  public readonly kind: UpdateStateKind;
  /**
   * The version found, downloading or ready, otherwise `null`.
   */
  public readonly version: string | null;
  /**
   * The download's whole percentage, or `null`.
   */
  public readonly progress: number | null;
  /**
   * When the last check succeeded, in milliseconds since the epoch, or `null`.
   */
  public readonly checkedAt: number | null;
  /**
   * Why the last check or download failed, or `null`.
   */
  public readonly reason: string | null;
  /**
   * Whether Noldova Desktop Sample must move to Applications to update.
   */
  public readonly mustMove: boolean;
  /**
   * While an update is ready, the check or download of a newer version, `Checking` or `Downloading`; otherwise `null`.
   */
  public readonly next: UpdateStatus | null;

  /**
   * Creates the state.
   *
   * @param kind The state's kind.
   * @param version The version, or `null`.
   * @param progress The download's percentage, or `null`.
   * @param checkedAt When the last check succeeded, or `null`.
   * @param reason Why the last check or download failed, or `null`.
   * @param mustMove Whether Noldova Desktop Sample must move to Applications.
   * @param next The check or download of a newer version while an update is ready, or `null` by default.
   * @example
   * ```ts
   * import { UpdateStateKind, UpdateStatus } from "@noldova/desktop.electron";
   *
   * export const ready: UpdateStatus = new UpdateStatus(UpdateStateKind.Ready, "1.3.0", null, null, null, false);
   * ```
   */
  public constructor(kind: UpdateStateKind, version: string | null, progress: number | null, checkedAt: number | null, reason: string | null, mustMove: boolean,
    next?: UpdateStatus | null);

  /**
   * Whether a running check or download rules out a new check.
   */
  public get isBusy(): boolean;

  /**
   * Gives the state as the window reads it.
   *
   * @returns The state's fields, and `next` when it is set.
   * @example
   * ```ts
   * import { UpdateStatus } from "@noldova/desktop.electron";
   *
   * export const off: unknown = UpdateStatus.off.toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * The record of a ready update in its installation's folder, `update-ready.json`.
 */
export declare class UpdateReadyRecord {
  /**
   * The ready version.
   */
  public readonly version: string;
  /**
   * The downloaded file.
   */
  public readonly file: string;
  /**
   * The file's SHA-512 in base64.
   */
  public readonly sha512: string;
  /**
   * Whether the main process has posted `desktop.updateReady` for it.
   */
  public readonly isNotified: boolean;
  /**
   * The signature the update information carried for the file, in base64, which a Linux handoff checks again; `null`
   * when it carried none, as on Windows and macOS, or for a record written before the field.
   */
  public readonly signature: string | null;

  /**
   * Creates the record.
   *
   * @param version The ready version.
   * @param file The downloaded file.
   * @param sha512 The file's SHA-512 in base64.
   * @param isNotified Whether `desktop.updateReady` was posted.
   * @param signature The file's signature from the update information, or `null` when it carried none.
   * @example
   * ```ts
   * import { UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export const record: UpdateReadyRecord = new UpdateReadyRecord("1.3.0", "/tmp/NoldovaDesktopSample-linux-x64.AppImage", "c2hh", false, null);
   * ```
   */
  public constructor(version: string, file: string, sha512: string, isNotified: boolean, signature: string | null);

  /**
   * Reads a record; one without `signature` reads as having none.
   *
   * @param value The record's JSON.
   * @returns The record.
   * @throws {JsonException} When a field is missing or of the wrong type.
   * @example
   * ```ts
   * import { UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export const record: UpdateReadyRecord = UpdateReadyRecord.fromJson({ version: "1.3.0", file: "/tmp/a", sha512: "c2hh", notified: true });
   * ```
   */
  public static fromJson(value: unknown): UpdateReadyRecord;

  /**
   * Gives the same record, marked as posted.
   *
   * @returns The record.
   * @example
   * ```ts
   * import type { UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export function post(record: UpdateReadyRecord): UpdateReadyRecord {
   *   return record.notified();
   * }
   * ```
   */
  public notified(): UpdateReadyRecord;

  /**
   * Gives the same record for its package in another place.
   *
   * @param file The package's path.
   * @returns The record.
   * @example
   * ```ts
   * import type { UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export function move(record: UpdateReadyRecord): UpdateReadyRecord {
   *   return record.at("/tmp/ready/NoldovaDesktopSample-linux-x64.AppImage");
   * }
   * ```
   */
  public at(file: string): UpdateReadyRecord;

  /**
   * Gives the record's JSON.
   *
   * @returns The record's fields.
   * @example
   * ```ts
   * import type { UpdateReadyRecord } from "@noldova/desktop.electron";
   *
   * export function write(record: UpdateReadyRecord): unknown {
   *   return record.toJson();
   * }
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Runs the update up to Ready: the checks `desktop.updateChecks` asks for, the download, the ready record, which a
 * restart checks again, and the one `desktop.updateReady` notification of each ready version.
 */
export declare class UpdateController {
  /**
   * Creates the controller.
   *
   * @param updater Checks and downloads.
   * @param record The ready record's file.
   * @param lock Lets one main process of the installation check and download at a time.
   * @param currentVersion The installed version.
   * @param mustMove Whether Noldova Desktop Sample runs on macOS outside an Applications folder, where a newer version only shows
   * as available.
   * @param readRefusal Gives why this copy can't install an update, such as {@link IUpdateHandoff.refusal}, or `null`;
   * asked at each check, so a reason that is gone no longer counts. While there is one, a newer version, and a ready update from its record, show as failed with it, so nothing is downloaded,
   * posted or restarted.
   * @param publish Receives each state.
   * @param postReadyAsync Posts `desktop.updateReady` for a version, resolving to whether the runtime took it.
   * @param log Records each failure in one line with its reason, without the exception's name, and the message of its
   * cause when the reason doesn't already hold it.
   * @param now Gives the time in milliseconds.
   * @param schedule Runs a callback after a delay and gives what cancels it.
   * @param restartAsync Restarts to install a ready update: asks about work in progress, stops the installation and
   * hands the update over, resolving when the person cancels; or `null` while Restart to update is refused.
   * @param tellFailure Receives the reason of each restart that failed, once its state is published and another restart
   * can begin.
   * @example
   * ```ts
   * import { DeviceFileStore, type IUpdateCheckLock, type IUpdater, UpdateController } from "@noldova/desktop.electron";
   *
   * export function create(updater: IUpdater, lock: IUpdateCheckLock): UpdateController {
   *   return new UpdateController(updater, new DeviceFileStore("/tmp/installation", "update-ready.json"), lock, "1.2.0", false, () => null, console.log,
   *     () => Promise.resolve(true), console.error, Date.now, (wait, run) => {
   *       const timer = setTimeout(run, wait);
   *       return () => clearTimeout(timer);
   *     }, null, console.error);
   * }
   * ```
   */
  public constructor(
    updater: IUpdater,
    record: IDeviceFileStore,
    lock: IUpdateCheckLock,
    currentVersion: string,
    mustMove: boolean,
    readRefusal: () => string | null,
    publish: (status: UpdateStatus) => void,
    postReadyAsync: (version: string) => Promise<boolean>,
    log: (text: string) => void,
    now: () => number,
    schedule: (delay: number, run: () => void) => () => void,
    restartAsync: ((record: UpdateReadyRecord) => Promise<void>) | null,
    tellFailure: (reason: string) => void);

  /**
   * Gives a file's SHA-512.
   *
   * @param file The file.
   * @returns A promise of the SHA-512 in base64; it rejects when the file cannot be read.
   * @example
   * ```ts
   * import { UpdateController } from "@noldova/desktop.electron";
   *
   * export const hash: Promise<string> = UpdateController.hashFileAsync("/tmp/NoldovaDesktopSample-linux-x64.AppImage");
   * ```
   */
  public static hashFileAsync(file: string): Promise<string>;

  /**
   * The current state.
   */
  public get status(): UpdateStatus;

  /**
   * Starts: a ready record whose version is newer than the installed one and whose file is the updater's package,
   * downloaded or held, and still has its SHA-512 shows as Ready, without the network, or as Available when the application must first move
   * to an Applications folder; any other record is removed. Then the automatic checks begin: 30 seconds after the
   * start and then every 10 minutes, once, or never, as the followed choice says; while they are automatic, a requested
   * check moves the next one 10 minutes on.
   *
   * @returns A promise that settles once the record is read.
   * @example
   * ```ts
   * import type { UpdateController } from "@noldova/desktop.electron";
   *
   * export function startAsync(controller: UpdateController): Promise<void> {
   *   return controller.startAsync();
   * }
   * ```
   */
  public startAsync(): Promise<void>;

  /**
   * Follows the value of `desktop.updateChecks`: `Automatic`, `AtStart` or `OnRequest`; any other value counts as
   * `Automatic`.
   *
   * @param choice The setting's value.
   * @example
   * ```ts
   * import type { UpdateController } from "@noldova/desktop.electron";
   *
   * export function onlyWhenAsked(controller: UpdateController): void {
   *   controller.follow("OnRequest");
   * }
   * ```
   */
  public follow(choice: JsonValue): void;

  /**
   * Runs the window's action: `Check` starts a check unless one, a download or a restart runs, and `Restart` starts
   * the restart that installs the ready update unless one runs or the controller has none, which it never has while the
   * application must first move to an Applications folder. A restart ends the download of a newer version, takes the
   * lock when it is free and clears the reason an earlier one left. A restart that fails leaves the update ready, with its reason, except on a {@link StaleUpdateException}: then the
   * controller removes the ready record and shows the update as failed, so checks run again. Once it holds the lock,
   * a check takes over a usable ready update another main process of the installation recorded, and asks the feed too.
   * While an update is ready, it stays ready and installable: a newer version downloads beside it, shown as the state's
   * {@link UpdateStatus.next}, and takes its place once it has passed every check. When it can't be downloaded or fails
   * a check, the ready one stays, and only a check the person asked for shows the reason.
   *
   * @param action The action.
   * @returns Whether the action started.
   * @example
   * ```ts
   * import type { UpdateController } from "@noldova/desktop.electron";
   *
   * export function check(controller: UpdateController): boolean {
   *   return controller.act("Check");
   * }
   * ```
   */
  public act(action: unknown): boolean;

  /**
   * Posts `desktop.updateReady` for the ready version unless this or another main process posted it before, and records that
   * it was; a call during a post runs it again once the post ends.
   *
   * @returns A promise that settles once it is posted or left for the next connection.
   * @example
   * ```ts
   * import type { UpdateController } from "@noldova/desktop.electron";
   *
   * export function notifyAsync(controller: UpdateController): Promise<void> {
   *   return controller.notifyAsync();
   * }
   * ```
   */
  public notifyAsync(): Promise<void>;

  /**
   * Stops the automatic checks, refuses new ones and cancels the download in progress; nothing is published afterwards,
   * a check that was taking the lock reaches no feed, and what a running check or download gives is dropped.
   *
   * @example
   * ```ts
   * import type { UpdateController } from "@noldova/desktop.electron";
   *
   * export function stop(controller: UpdateController): void {
   *   controller.stop();
   * }
   * ```
   */
  public stop(): void;
}

/**
 * The category of the exceptions thrown when an update's handoff cannot install it; the message is the reason the updater shows.
 * Its subclasses name each condition: {@link NotAnAppImageException}, {@link AppImageUnreadableException}, {@link AppImageFolderUnwritableException}, {@link AppImageLeftoverNotRemovedException}, {@link AppImageNotReplacedException}, {@link InstallerNotHeldException}, {@link InstallerNotCopiedException}, {@link InstallerUnsignedException}, {@link InstallerNotStartedException}, {@link RestartArgumentsNotWrittenException}, {@link ShipItNotFoundException}, {@link ShipItNotRemovedException}, {@link ShipItUnreadableException}, {@link UpdateNotStagedException}, {@link UpdateNotStagedInTimeException}, {@link StaleUpdateException}.
 */
export declare abstract class UpdateHandoffException extends ElectronException {
  /**
   * Initializes the message and the cause for a subclass.
   *
   * @param message The complete explanation, from the package's own text.
   * @param options The failure that caused this one, if any.
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when this copy doesn't run from an AppImage, so its handoff can't install the update.
 */
export declare class NotAnAppImageException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { NotAnAppImageException } from "@noldova/desktop.electron";
   *
   * export const failure: NotAnAppImageException = new NotAnAppImageException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when this copy is a Debian package's install but the system has no pkexec, so its handoff can't install the update.
 */
export declare class DebianInstallerMissingException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { DebianInstallerMissingException } from "@noldova/desktop.electron";
   *
   * export const failure: DebianInstallerMissingException = new DebianInstallerMissingException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when the Debian package's update installer refuses the arguments it was given for the
 * downloaded file, so the installed version is left as it was.
 */
export declare class DebianUpdateArgumentsRefusedException extends UpdateHandoffException {
  /**
   * The downloaded package the update installer refused.
   */
  public readonly file: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param file The downloaded package the update installer refused.
   * @example
   * ```ts
   * import { DebianUpdateArgumentsRefusedException } from "@noldova/desktop.electron";
   *
   * export const failure: DebianUpdateArgumentsRefusedException = new DebianUpdateArgumentsRefusedException("/tmp/Sample-linux-x64.deb");
   * ```
   */
  public constructor(file: string);
}

/**
 * The exception thrown when this copy is a Debian package's install but its update installer is missing or someone
 * other than root can change it, so its handoff can't install the update.
 */
export declare class DebianUpdateInstallerMissingException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { DebianUpdateInstallerMissingException } from "@noldova/desktop.electron";
   *
   * export const failure: DebianUpdateInstallerMissingException = new DebianUpdateInstallerMissingException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when the downloaded Debian package cannot be installed, so the installed version is left as it was; its message ends with the cause.
 */
export declare class DebianPackageNotInstalledException extends UpdateHandoffException {
  /**
   * The downloaded package that was not installed.
   */
  public readonly file: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param file The downloaded package that was not installed.
   * @param cause The error installing it gave.
   * @example
   * ```ts
   * import { DebianPackageNotInstalledException } from "@noldova/desktop.electron";
   *
   * export const failure: DebianPackageNotInstalledException = new DebianPackageNotInstalledException("/tmp/Sample-linux-x64.deb", new Error("Command failed: pkexec"));
   * ```
   */
  public constructor(file: string, cause: unknown);
}

/**
 * The exception thrown when the AppImage cannot be read, so the update is not installed; its message ends with the cause.
 */
export declare class AppImageUnreadableException extends UpdateHandoffException {
  /**
   * The AppImage that could not be read.
   */
  public readonly image: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param image The AppImage that could not be read.
   * @param cause The error reading the AppImage gave.
   * @example
   * ```ts
   * import { AppImageUnreadableException } from "@noldova/desktop.electron";
   *
   * export const failure: AppImageUnreadableException = new AppImageUnreadableException("/opt/Sample.AppImage", new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(image: string, cause: unknown);
}

/**
 * The exception thrown when the AppImage's folder cannot be written, so the AppImage in it cannot be replaced; its message ends with the cause.
 */
export declare class AppImageFolderUnwritableException extends UpdateHandoffException {
  /**
   * The AppImage's folder.
   */
  public readonly folder: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param folder The AppImage's folder.
   * @param cause The error writing the folder gave.
   * @example
   * ```ts
   * import { AppImageFolderUnwritableException } from "@noldova/desktop.electron";
   *
   * export const failure: AppImageFolderUnwritableException = new AppImageFolderUnwritableException("/opt", new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(folder: string, cause: unknown);
}

/**
 * The exception thrown when an unfinished copy of an earlier update cannot be removed, so the AppImage is not replaced.
 */
export declare class AppImageLeftoverNotRemovedException extends UpdateHandoffException {
  /**
   * The AppImage's folder.
   */
  public readonly folder: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param folder The AppImage's folder.
   * @param options The error removing the copy gave, if any.
   * @example
   * ```ts
   * import { AppImageLeftoverNotRemovedException } from "@noldova/desktop.electron";
   *
   * export const failure: AppImageLeftoverNotRemovedException = new AppImageLeftoverNotRemovedException("/opt");
   * ```
   */
  public constructor(folder: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when the AppImage cannot be replaced with the update and is left as it was; its message ends with the cause.
 */
export declare class AppImageNotReplacedException extends UpdateHandoffException {
  /**
   * The AppImage that was not replaced.
   */
  public readonly image: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param image The AppImage that was not replaced.
   * @param cause The error replacing the AppImage gave.
   * @example
   * ```ts
   * import { AppImageNotReplacedException } from "@noldova/desktop.electron";
   *
   * export const failure: AppImageNotReplacedException = new AppImageNotReplacedException("/opt/Sample.AppImage", new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(image: string, cause: unknown);
}

/**
 * The exception thrown when the update's installer cannot be held unchanged for its start.
 */
export declare class InstallerNotHeldException extends UpdateHandoffException {
  /**
   * The Windows error code opening the installer gave.
   */
  public readonly errorCode: number;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param errorCode The Windows error code opening the installer gave.
   * @example
   * ```ts
   * import { InstallerNotHeldException } from "@noldova/desktop.electron";
   *
   * export const failure: InstallerNotHeldException = new InstallerNotHeldException(32);
   * ```
   */
  public constructor(errorCode: number);
}

/**
 * The exception thrown when a protected copy of the update's installer cannot be made.
 */
export declare class InstallerNotCopiedException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The error copying or hashing the installer gave, if any.
   * @example
   * ```ts
   * import { InstallerNotCopiedException } from "@noldova/desktop.electron";
   *
   * export const failure: InstallerNotCopiedException = new InstallerNotCopiedException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The exception thrown when the update's installer is not signed by the publisher, so it is not started.
 */
export declare class InstallerUnsignedException extends UpdateHandoffException {
  /**
   * The installer that was not started.
   */
  public readonly installer: string;

  /**
   * Why the installer's signature was refused.
   */
  public readonly problem: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param installer The installer that was not started.
   * @param problem Why the installer's signature was refused.
   * @example
   * ```ts
   * import { InstallerUnsignedException } from "@noldova/desktop.electron";
   *
   * export const failure: InstallerUnsignedException = new InstallerUnsignedException("/tmp/setup.exe", "the signature is not trusted");
   * ```
   */
  public constructor(installer: string, problem: string);
}

/**
 * The exception thrown when the update's installer cannot be started; its message ends with the cause.
 */
export declare class InstallerNotStartedException extends UpdateHandoffException {
  /**
   * The installer that could not be started.
   */
  public readonly installer: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param installer The installer that could not be started.
   * @param cause The error starting the installer gave.
   * @example
   * ```ts
   * import { InstallerNotStartedException } from "@noldova/desktop.electron";
   *
   * export const failure: InstallerNotStartedException = new InstallerNotStartedException("/tmp/setup.exe", new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(installer: string, cause: unknown);
}

/**
 * The exception thrown when the data and device folders cannot be kept for the new version, so the update is not installed.
 */
export declare class RestartArgumentsNotWrittenException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The error writing the folders gave, if any.
   * @example
   * ```ts
   * import { RestartArgumentsNotWrittenException } from "@noldova/desktop.electron";
   *
   * export const failure: RestartArgumentsNotWrittenException = new RestartArgumentsNotWrittenException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The exception thrown when macOS prepared the update but nothing is waiting to install it.
 */
export declare class ShipItNotFoundException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { ShipItNotFoundException } from "@noldova/desktop.electron";
   *
   * export const failure: ShipItNotFoundException = new ShipItNotFoundException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when the staged update cannot be withdrawn; its message ends with the cause.
 */
export declare class ShipItNotRemovedException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param cause The error withdrawing the staged update gave.
   * @example
   * ```ts
   * import { ShipItNotRemovedException } from "@noldova/desktop.electron";
   *
   * export const failure: ShipItNotRemovedException = new ShipItNotRemovedException(new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(cause: unknown);
}

/**
 * The exception thrown when the installer process of the staged update cannot be looked up; its message ends with the cause.
 */
export declare class ShipItUnreadableException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param cause The error looking up the process gave.
   * @example
   * ```ts
   * import { ShipItUnreadableException } from "@noldova/desktop.electron";
   *
   * export const failure: ShipItUnreadableException = new ShipItUnreadableException(new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(cause: unknown);
}

/**
 * The exception thrown when macOS's prompt for an administrator's password to install the update is cancelled or
 * denied.
 */
export declare class UpdateNotAuthorizedException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param website The app's website, which the message names as where to get the newest `.pkg`, or `null` by default,
   * when the message doesn't say where.
   * @param options The error macOS reported, if any.
   * @example
   * ```ts
   * import { UpdateNotAuthorizedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateNotAuthorizedException = new UpdateNotAuthorizedException("https://commitline.noldova.com");
   * ```
   */
  public constructor(website?: string | null, options?: ExceptionOptions);
}

/**
 * The exception thrown when macOS cannot prepare the update for installing.
 */
export declare class UpdateNotStagedException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The error macOS reported, if any.
   * @example
   * ```ts
   * import { UpdateNotStagedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateNotStagedException = new UpdateNotStagedException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The exception thrown when macOS doesn't prepare the update for installing in time.
 */
export declare class UpdateNotStagedInTimeException extends UpdateHandoffException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { UpdateNotStagedInTimeException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateNotStagedInTimeException = new UpdateNotStagedInTimeException();
   * ```
   */
  public constructor();
}

/**
 * The category of the exceptions thrown when a ready update is no longer the one to install; the message is the reason the updater shows.
 * Its subclasses name each condition: {@link UpdateChangedBeforeHandoffException}, {@link UpdateNoLongerOfferedException}.
 */
export declare abstract class StaleUpdateException extends UpdateHandoffException {
  /**
   * Initializes the message and the cause for a subclass.
   *
   * @param message The complete explanation, from the package's own text.
   * @param options The failure that caused this one, if any.
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when the downloaded update has changed since it was checked, so it is not installed.
 */
export declare class UpdateChangedBeforeHandoffException extends StaleUpdateException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { UpdateChangedBeforeHandoffException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateChangedBeforeHandoffException = new UpdateChangedBeforeHandoffException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when the update feed no longer offers the ready update's version.
 */
export declare class UpdateNoLongerOfferedException extends StaleUpdateException {
  /**
   * The version the update feed no longer offers.
   */
  public readonly version: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param version The version the update feed no longer offers.
   * @example
   * ```ts
   * import { UpdateNoLongerOfferedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateNoLongerOfferedException = new UpdateNoLongerOfferedException("1.3.0");
   * ```
   */
  public constructor(version: string);
}

/**
 * The category of the exceptions thrown when an update cannot stop the installation; the message is the reason the updater shows.
 * Its subclasses name each condition: {@link UpdateUnderWayException}, {@link UpdateHolderNotFoundException}, {@link UpdateRuntimeNotFoundException}, {@link UpdateRuntimeNotReachedException}, {@link UpdateRuntimeStillStartingException}, {@link UpdateRefusedException}, {@link UpdateUnsavedException}, {@link DatabasesNotBackedUpException}, {@link UpdateSpaceException}, {@link ProcessesNotExitedException}, {@link UpdateStopFailedUnexpectedlyException}.
 */
export declare abstract class UpdateStopException extends ElectronException {
  /**
   * Initializes the message and the cause for a subclass.
   *
   * @param message The complete explanation, from the package's own text.
   * @param options The failure that caused this one, if any.
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when another update is under way.
 */
export declare class UpdateUnderWayException extends UpdateStopException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { UpdateUnderWayException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateUnderWayException = new UpdateUnderWayException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when the main process cannot find its own process in the process table.
 */
export declare class UpdateHolderNotFoundException extends UpdateStopException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { UpdateHolderNotFoundException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateHolderNotFoundException = new UpdateHolderNotFoundException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when the runtime of a data folder cannot be identified, so it can't be verified to stop for the update.
 */
export declare class UpdateRuntimeNotFoundException extends UpdateStopException {
  /**
   * The data folder.
   */
  public readonly dataDirectory: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param dataDirectory The data folder.
   * @example
   * ```ts
   * import { UpdateRuntimeNotFoundException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateRuntimeNotFoundException = new UpdateRuntimeNotFoundException("/home/person/data");
   * ```
   */
  public constructor(dataDirectory: string);
}

/**
 * The exception thrown when the runtime of a data folder cannot be reached to stop it for the update.
 */
export declare class UpdateRuntimeNotReachedException extends UpdateStopException {
  /**
   * The data folder.
   */
  public readonly dataDirectory: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param dataDirectory The data folder.
   * @param options The failure reaching the runtime, if any.
   * @example
   * ```ts
   * import { UpdateRuntimeNotReachedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateRuntimeNotReachedException = new UpdateRuntimeNotReachedException("/home/person/data");
   * ```
   */
  public constructor(dataDirectory: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when the runtime of a data folder is still starting, so it can't be stopped for the update.
 */
export declare class UpdateRuntimeStillStartingException extends UpdateStopException {
  /**
   * The data folder.
   */
  public readonly dataDirectory: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param dataDirectory The data folder.
   * @example
   * ```ts
   * import { UpdateRuntimeStillStartingException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateRuntimeStillStartingException = new UpdateRuntimeStillStartingException("/home/person/data");
   * ```
   */
  public constructor(dataDirectory: string);
}

/**
 * The exception thrown when the runtime of a data folder refuses to prepare for the update; its message ends with the runtime's answer.
 */
export declare class UpdateRefusedException extends UpdateStopException {
  /**
   * The data folder.
   */
  public readonly dataDirectory: string;

  /**
   * The runtime's answer.
   */
  public readonly failure: Failure;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param dataDirectory The data folder.
   * @param failure The runtime's answer.
   * @param options What led to it, as the cause, if anything.
   * @example
   * ```ts
   * import { Failure, FailureCode } from "@noldova/desktop.protocol";
   * import { UpdateRefusedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateRefusedException = new UpdateRefusedException("/home/person/data", new Failure(FailureCode.Conflict, "Work is running."));
   * ```
   */
  public constructor(dataDirectory: string, failure: Failure, options?: ExceptionOptions);
}

/**
 * The exception thrown when not everything of a data folder was saved; its message lists what wasn't.
 */
export declare class UpdateUnsavedException extends UpdateStopException {
  /**
   * The data folder.
   */
  public readonly dataDirectory: string;

  /**
   * What was not saved.
   */
  public readonly problems: readonly string[];

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param dataDirectory The data folder.
   * @param problems What was not saved.
   * @example
   * ```ts
   * import { UpdateUnsavedException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateUnsavedException = new UpdateUnsavedException("/home/person/data", ["notes.md"]);
   * ```
   */
  public constructor(dataDirectory: string, problems: readonly string[]);
}

/**
 * The exception thrown when a ready Linux update, at its handoff after the download or a restart, carries no valid
 * signature by a key the build ships, so it is not installed.
 */
export declare class UpdateUnsignedAtHandoffException extends UpdateHandoffException {
  /**
   * The update that was not installed.
   */
  public readonly file: string;

  /**
   * Why the update's signature was refused.
   */
  public readonly problem: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param file The update that was not installed.
   * @param problem Why the update's signature was refused.
   * @example
   * ```ts
   * import { UpdateUnsignedAtHandoffException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateUnsignedAtHandoffException = new UpdateUnsignedAtHandoffException("/tmp/app.deb", "its signature is not by a key this build ships");
   * ```
   */
  public constructor(file: string, problem: string);
}

/**
 * The exception thrown when the databases of a data folder cannot be backed up, so the update doesn't start; its message ends with the cause's message.
 */
export declare class DatabasesNotBackedUpException extends UpdateStopException {
  /**
   * The data folder.
   */
  public readonly dataDirectory: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param dataDirectory The data folder.
   * @param cause The error the backup gave.
   * @example
   * ```ts
   * import { DatabasesNotBackedUpException } from "@noldova/desktop.electron";
   *
   * export const failure: DatabasesNotBackedUpException = new DatabasesNotBackedUpException("/home/person/data", new Error("EACCES: permission denied"));
   * ```
   */
  public constructor(dataDirectory: string, cause: unknown);
}

/**
 * The exception thrown when a drive lacks the space for the copies an update makes first, so the update doesn't start;
 * its message says how much space the drive needs and has.
 */
export declare class UpdateSpaceException extends UpdateStopException {
  /**
   * The backups folder on the drive that is too full.
   */
  public readonly folder: string;

  /**
   * How many bytes the copies need.
   */
  public readonly neededBytes: number;

  /**
   * How many bytes the drive had free.
   */
  public readonly freeBytes: number;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param cause The error that says which drive is too full.
   * @example
   * ```ts
   * import { UpdateSpaceException } from "@noldova/desktop.electron";
   * import { BackupSpaceException } from "@noldova/desktop.runtime";
   *
   * export const failure: UpdateSpaceException = new UpdateSpaceException(new BackupSpaceException("/data/desktop.sqlite", "/data/backups", 2_480_000_000, 1_900_000_000));
   * ```
   */
  public constructor(cause: BackupSpaceException);
}

/**
 * The exception thrown when processes do not exit in time; its message lists them by name, or by role and process id when
 * the name isn't known.
 */
export declare class ProcessesNotExitedException extends UpdateStopException {
  /**
   * The processes still running.
   */
  public readonly processes: readonly UpdateProcess[];

  /**
   * How long the processes were given to exit, in milliseconds.
   */
  public readonly milliseconds: number;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param processes The processes still running.
   * @param milliseconds How long the processes were given to exit, in milliseconds.
   * @example
   * ```ts
   * import { UpdateProcess } from "@noldova/desktop.protocol";
   * import { ProcessesNotExitedException } from "@noldova/desktop.electron";
   *
   * export const failure: ProcessesNotExitedException = new ProcessesNotExitedException([new UpdateProcess(4120, 1500, 1501, "runtime")], 15_000);
   * ```
   */
  public constructor(processes: readonly UpdateProcess[], milliseconds: number);
}

/**
 * The exception thrown when stopping the installation for an update fails on an unexpected error.
 */
export declare class UpdateStopFailedUnexpectedlyException extends UpdateStopException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param options The unexpected error, if any.
   * @example
   * ```ts
   * import { UpdateStopFailedUnexpectedlyException } from "@noldova/desktop.electron";
   *
   * export const failure: UpdateStopFailedUnexpectedlyException = new UpdateStopFailedUnexpectedlyException();
   * ```
   */
  public constructor(options?: ExceptionOptions);
}

/**
 * The category of the exceptions thrown when a window's state cannot be read or kept through the runtime.
 * Its subclasses name each condition: {@link WindowStateRefusedException}, {@link WindowStateUnavailableException}.
 */
export declare abstract class WindowStateException extends ElectronException {
  /**
   * Initializes the message and the cause for a subclass.
   *
   * @param message The complete explanation, from the package's own text.
   * @param options The failure that caused this one, if any.
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when the runtime refuses to read or keep a window's state; its message names the method and ends with the runtime's answer.
 */
export declare class WindowStateRefusedException extends WindowStateException {
  /**
   * The method the runtime refused.
   */
  public readonly method: QualifiedName;

  /**
   * The runtime's answer.
   */
  public readonly failure: Failure;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param method The method the runtime refused.
   * @param failure The runtime's answer.
   * @example
   * ```ts
   * import { Failure, FailureCode, QualifiedName } from "@noldova/desktop.protocol";
   * import { WindowStateRefusedException } from "@noldova/desktop.electron";
   *
   * export const failure: WindowStateRefusedException = new WindowStateRefusedException(new QualifiedName("desktop", "writeWindowBounds"), new Failure(FailureCode.Internal, "The database is busy."));
   * ```
   */
  public constructor(method: QualifiedName, failure: Failure);
}

/**
 * The category of the exceptions thrown when a window's state cannot be read or kept because the runtime cannot be reached. A refusal from the runtime is a {@link WindowStateRefusedException} instead.
 * Its subclasses name each condition: {@link WindowStateNotConnectedException}, {@link WindowStateRuntimeUnreachableException}.
 */
export declare abstract class WindowStateUnavailableException extends WindowStateException {
  /**
   * Initializes the message and the cause for a subclass.
   *
   * @param message The complete explanation, from the package's own text.
   * @param options The failure that caused this one, if any.
   */
  protected constructor(message: string, options?: ExceptionOptions);
}

/**
 * The exception thrown when a window's state cannot be read or kept because the main process has no connection to the runtime.
 */
export declare class WindowStateNotConnectedException extends WindowStateUnavailableException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { WindowStateNotConnectedException } from "@noldova/desktop.electron";
   *
   * export const failure: WindowStateNotConnectedException = new WindowStateNotConnectedException();
   * ```
   */
  public constructor();
}

/**
 * The exception thrown when a window's state cannot be read or kept because the connection to the runtime failed; its message is the connection's.
 */
export declare class WindowStateRuntimeUnreachableException extends WindowStateUnavailableException {
  /**
   * Creates the exception, with the message of the connection's failure.
   *
   * @param cause The connection's failure, kept as the cause.
   * @example
   * ```ts
   * import type { ConnectionException } from "@noldova/desktop.runtime";
   * import { WindowStateRuntimeUnreachableException } from "@noldova/desktop.electron";
   *
   * export function unreachable(cause: ConnectionException): WindowStateRuntimeUnreachableException {
   *   return new WindowStateRuntimeUnreachableException(cause);
   * }
   * ```
   */
  public constructor(cause: ConnectionException);
}

/**
 * The exception thrown when the runtime starter reports that it could not start the runtime; its message ends with the starter's reason.
 */
export declare class RuntimeStarterFailedException extends LaunchException {
  /**
   * Why the runtime starter could not start the runtime.
   */
  public readonly failure: string;

  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @param failure Why the runtime starter could not start the runtime.
   * @example
   * ```ts
   * import { RuntimeStarterFailedException } from "@noldova/desktop.electron";
   *
   * export const failure: RuntimeStarterFailedException = new RuntimeStarterFailedException("the runtime file is missing");
   * ```
   */
  public constructor(failure: string);
}

/**
 * The exception thrown when the runtime starter ends before it starts the runtime.
 */
export declare class RuntimeStarterEndedException extends LaunchException {
  /**
   * Creates the exception, with its message from the package's own text.
   *
   * @example
   * ```ts
   * import { RuntimeStarterEndedException } from "@noldova/desktop.electron";
   *
   * export const failure: RuntimeStarterEndedException = new RuntimeStarterEndedException();
   * ```
   */
  public constructor();
}

/**
 * Keeps one window's state, its bounds or its layout, in the shell's database through the runtime.
 */
export declare class RuntimeWindowStateStore implements IWindowStateStore {
  /**
   * Creates the store.
   *
   * @param connection Returns the current connection to the runtime, or `null` while there is none.
   * @param key The device and window the state belongs to.
   * @param readMethod The method that reads the state, such as `ShellMethods.readWindowBounds`.
   * @param writeMethod The method that keeps the state, such as `ShellMethods.writeWindowBounds`.
   * @example
   * ```ts
   * import { ShellMethods, WindowStateKey } from "@noldova/desktop.protocol";
   * import { type RuntimeStartup, RuntimeWindowStateStore } from "@noldova/desktop.electron";
   *
   * export function boundsOf(startup: RuntimeStartup, device: string): RuntimeWindowStateStore {
   *   return new RuntimeWindowStateStore(() => startup.connection, new WindowStateKey(device, "main"), ShellMethods.readWindowBounds, ShellMethods.writeWindowBounds);
   * }
   * ```
   */
  public constructor(connection: () => IRuntimeConnection | null, key: WindowStateKey, readMethod: QualifiedName, writeMethod: QualifiedName);

  /**
   * Reads the kept state.
   *
   * @returns A promise of the state, or `null` when none is kept.
   * @throws WindowStateUnavailableException as a rejection when the runtime cannot be reached.
   * @throws WindowStateException as a rejection when the runtime refuses.
   * @throws JsonException as a rejection when the runtime's answer is not a window state.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import type { RuntimeWindowStateStore } from "@noldova/desktop.electron";
   *
   * export function readAsync(store: RuntimeWindowStateStore): Promise<JsonObject | null> {
   *   return store.readAsync();
   * }
   * ```
   */
  public readAsync(): Promise<JsonObject | null>;

  /**
   * Keeps a new state.
   *
   * @param value The state.
   * @returns A promise that settles once the runtime kept it.
   * @throws WindowStateUnavailableException as a rejection when the runtime cannot be reached.
   * @throws WindowStateException as a rejection when the runtime refuses.
   * @example
   * ```ts
   * import type { RuntimeWindowStateStore } from "@noldova/desktop.electron";
   *
   * export function keepAsync(store: RuntimeWindowStateStore): Promise<void> {
   *   return store.writeAsync({ x: 100, y: 80, width: 1280, height: 800, maximized: false });
   * }
   * ```
   */
  public writeAsync(value: JsonObject): Promise<void>;
}

/**
 * The main process's log, `logs/main.log` in the data directory, mirrored to standard error. One main process runs per data
 * directory, so the main process alone owns the file. It stays within its size limit by becoming `logs/main.previous.log`
 * when it fills.
 */
export declare class MainProcessLog implements IMainProcessLog {
  /**
   * Creates the log; nothing is written to the file until it opens.
   *
   * @param directory The data directory whose `logs/main.log` the main process owns.
   * @param error Standard error, which receives every line, also before the file opens and when it cannot be written.
   * @param redactor Removes what a diagnostic must not show from every line.
   * @param now The clock that stamps each line; the current time by default.
   * @example
   * ```ts
   * import { homedir } from "node:os";
   *
   * import { MainProcessLog } from "@noldova/desktop.electron";
   * import { DiagnosticRedactor, type DataDirectory } from "@noldova/desktop.runtime";
   *
   * export function createLog(directory: DataDirectory): MainProcessLog {
   *   return new MainProcessLog(directory, process.stderr, new DiagnosticRedactor(homedir()));
   * }
   * ```
   */
  public constructor(directory: DataDirectory, error: Writable, redactor: DiagnosticRedactor, now?: () => Date);

  /**
   * Starts the file once the data directory is usable: keeps the previous start's log as `logs/main.previous.log`
   * and starts `logs/main.log`, without blocking the main process. Only the first call does anything. Lines written
   * while the file starts go into it once it has started, after the kept ones. When the file cannot be started, the log
   * records why and goes on writing to standard error only.
   *
   * @returns Settles once the file has started or could not be started; it never rejects.
   * @example
   * ```ts
   * import type { MainProcessLog } from "@noldova/desktop.electron";
   *
   * export function startAsync(log: MainProcessLog): Promise<void> {
   *   return log.openAsync();
   * }
   * ```
   */
  public openAsync(): Promise<void>;

  /**
   * Records a line, stamped with the time and redacted, on standard error at once and, once open, in the file without
   * waiting for the disk. When the file cannot take a line, later lines go to standard error only, and the log records why there.
   *
   * @param text What happened.
   * @example
   * ```ts
   * import type { MainProcessLog } from "@noldova/desktop.electron";
   *
   * export function record(log: MainProcessLog): void {
   *   log.write("The window was shown before it was painted.");
   * }
   * ```
   */
  public write(text: string): void;

  /**
   * Records a line as {@link MainProcessLog.write} does, and when the file hasn't started yet, keeps it for the file, which
   * then takes it first, such as the folders a restarted version took before its data directory was known. A file
   * that never starts never takes it.
   *
   * @param text What happened.
   * @example
   * ```ts
   * import type { MainProcessLog } from "@noldova/desktop.electron";
   *
   * export function record(log: MainProcessLog): void {
   *   log.writeKept("The mainProcess runs on the folders of the version it updated: --data-dir=/data");
   * }
   * ```
   */
  public writeKept(text: string): void;

  /**
   * Records a line on standard error and at the end of `logs/main.log` without starting the file, for a main process
   * that quits because another one owns the data directory, so the file of the main process that owns it keeps the
   * line. When the file cannot take it, standard error also records why.
   *
   * @param text What happened.
   * @example
   * ```ts
   * import type { MainProcessLog } from "@noldova/desktop.electron";
   *
   * export function record(log: MainProcessLog): void {
   *   log.writeShared("Another main process owns this data directory, so this one quits.");
   * }
   * ```
   */
  public writeShared(text: string): void;

  /**
   * Writes the lines still waiting for the file at once, in order, as when the main process is about to quit or exit.
   *
   * @example
   * ```ts
   * import type { MainProcessLog } from "@noldova/desktop.electron";
   *
   * export function finish(log: MainProcessLog): void {
   *   log.flush();
   * }
   * ```
   */
  public flush(): void;

  /**
   * Closes the file once the lines still waiting are written and no write still holds it open, as when the main process
   * exits. A line written afterwards still reaches standard error but no longer the file.
   *
   * @returns A promise that resolves once the file is closed; it never rejects.
   * @example
   * ```ts
   * import type { MainProcessLog } from "@noldova/desktop.electron";
   *
   * export async function finishAsync(log: MainProcessLog): Promise<void> {
   *   await log.closeAsync();
   * }
   * ```
   */
  public closeAsync(): Promise<void>;
}

/**
 * Limits the errors one window's page reports within a fixed period. The period starts with the first error after
 * the previous one has passed; reloading the page does not start a new one.
 */
export declare class WindowErrorLimit {
  /**
   * Creates the limit, with no period started.
   *
   * @param burst The most errors written in one period.
   * @param period The period's length, in milliseconds.
   * @param now Returns the current time in milliseconds; `Date.now` by default.
   * @example
   * ```ts
   * import { WindowErrorLimit } from "@noldova/desktop.electron";
   *
   * export const limit: WindowErrorLimit = new WindowErrorLimit(10, 60000);
   * ```
   */
  public constructor(burst: number, period: number, now?: () => number);

  /**
   * Counts one more error and says what becomes of it.
   *
   * @returns The admission: {@link WindowErrorAdmission.Write} for the period's first `burst` errors, {@link WindowErrorAdmission.Notice} for the
   * next one, and {@link WindowErrorAdmission.Drop} for the rest of the period.
   * @example
   * ```ts
   * import { WindowErrorAdmission, type WindowErrorLimit } from "@noldova/desktop.electron";
   *
   * export function isWritten(limit: WindowErrorLimit): boolean {
   *   return limit.admit() === WindowErrorAdmission.Write;
   * }
   * ```
   */
  public admit(): WindowErrorAdmission;
}

/**
 * Restores a window's saved bounds onto the displays that show it, then keeps them after each pause in moving,
 * resizing and maximizing, and on request before the window closes.
 */
export declare class WindowBoundsKeeper {
  /**
   * Creates the keeper and listens for the window's changes, which it saves once it has a store. A move or resize the
   * person makes before then is held where the window reports only the person's own as "will-move" and "will-resize", which
   * is Windows; on macOS the system's own moves report as "will-move" too, and Linux reports neither, so nothing is held there.
   * After a read of the saved bounds fails, the same holds on Windows, and elsewhere a change is held once the window's normal
   * bounds differ from those it had when {@link WindowBoundsKeeper.show} showed it, so the system's placement before then and a
   * maximize are not.
   *
   * @param window The window.
   * @param displays The displays, for placing restored bounds.
   * @param saveDelay How long a pause in changes lasts before the bounds are saved, in milliseconds.
   * @param log Records a save that failed.
   * @param holdsPersonsMoves Whether the window's "will-move" and "will-resize" come only from the person.
   * @param keepsStoredPosition Whether saves keep the position the store held when {@link WindowBoundsKeeper.restoreAsync}
   * read it, or none when it held no bounds, rather than the window's: under Wayland the compositor places each window it
   * shows, so the window's position is the compositor's, not the person's. The size and maximized state are saved either
   * way, but such a keeper saves nothing until the store has been read, so a failed read never replaces the stored position.
   * False when left out.
   * @example
   * ```ts
   * import { type IMainProcessLog, type IMainProcessWindow, type IDisplayHost, WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function keep(window: IMainProcessWindow, displays: IDisplayHost, log: IMainProcessLog): WindowBoundsKeeper {
   *   return new WindowBoundsKeeper(window, displays, 500, log, true);
   * }
   * ```
   */
  public constructor(window: IMainProcessWindow, displays: IDisplayHost, saveDelay: number, log: IMainProcessLog, holdsPersonsMoves: boolean, keepsStoredPosition?: boolean);

  /**
   * Places the window at bounds already read, such as the copy saved on this device, while it is still hidden, and keeps
   * the bounds in the store from now on. A window saved maximized is maximized as {@link WindowBoundsKeeper.show} shows it.
   *
   * @param store Where the bounds are kept.
   * @param state The bounds to place the window at.
   * @example
   * ```ts
   * import type { IWindowStateStore, WindowBoundsKeeper, WindowState } from "@noldova/desktop.electron";
   *
   * export function begin(keeper: WindowBoundsKeeper, store: IWindowStateStore, state: WindowState): void {
   *   keeper.begin(store, state);
   * }
   * ```
   */
  public begin(store: IWindowStateStore, state: WindowState): void;

  /**
   * Keeps the bounds in a new store from now on, ending a hold, and saves the window's current bounds there without
   * moving the window.
   *
   * @param store Where the bounds are kept.
   * @returns A promise that settles once the bounds are saved.
   * @throws The store's failure as a rejection when it could not keep the bounds.
   * @example
   * ```ts
   * import type { IWindowStateStore, WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function followAsync(keeper: WindowBoundsKeeper, store: IWindowStateStore): Promise<void> {
   *   return keeper.followAsync(store);
   * }
   * ```
   */
  public followAsync(store: IWindowStateStore): Promise<void>;

  /**
   * Keeps the bounds in the store from now on, ending a hold, and applies the store's bounds: the saved position when a display
   * shows it, otherwise the saved size centered, then maximized when it was. A window not shown yet is maximized
   * only as {@link WindowBoundsKeeper.show} shows it, since maximizing shows a hidden window without focusing it,
   * and saves count it as maximized meanwhile. When the person already moved or resized the window, before any store or
   * after a read that failed, those bounds stay and are saved instead of the saved ones being applied.
   *
   * @param store Where the bounds are kept.
   * @returns A promise that settles once the saved bounds are applied, or at once when none are saved.
   * @throws JsonException as a rejection when the saved bounds are not a window state; the window keeps its bounds.
   * @throws The store's failure as a rejection when it could not keep the bounds the person set; they stay unsaved.
   * @example
   * ```ts
   * import type { IWindowStateStore, WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function restoreAsync(keeper: WindowBoundsKeeper, store: IWindowStateStore): Promise<void> {
   *   return keeper.restoreAsync(store);
   * }
   * ```
   */
  public restoreAsync(store: IWindowStateStore): Promise<void>;

  /**
   * Shows the window, maximizing it first when its restored bounds were maximized while it was hidden, so it opens
   * maximized and focused.
   *
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function reveal(keeper: WindowBoundsKeeper): void {
   *   keeper.show();
   * }
   * ```
   */
  public show(): void;

  /**
   * Keeps the window's current size, place and maximized state for every save until {@link WindowBoundsKeeper.release},
   * so a window that fills the display for a page reopens as it was before.
   *
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function beforeFilling(keeper: WindowBoundsKeeper): void {
   *   keeper.keep();
   * }
   * ```
   */
  public keep(): void;

  /**
   * Moves the window back to the size and place {@link WindowBoundsKeeper.keep} kept, since macOS puts a window that leaves
   * full screen where it was created, or wholly onto the display. Does nothing when the window is there already, was
   * maximized, is gone or wasn't kept, when its place isn't known, as under Wayland, or when no display shows that place
   * any more. A place whose title row is out of reach, such as after a display was disconnected, is moved into the display
   * that shows most of it, as {@link WindowState.placeOn} does.
   *
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function leftFullScreen(keeper: WindowBoundsKeeper): void {
   *   keeper.putBack();
   *   keeper.release();
   * }
   * ```
   */
  public putBack(): void;

  /**
   * Saves the window's own size, place and maximized state again after {@link WindowBoundsKeeper.keep}. It also saves them
   * after the usual pause, since a change may have come meanwhile.
   *
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function afterFilling(keeper: WindowBoundsKeeper): void {
   *   keeper.release();
   * }
   * ```
   */
  public release(): void;

  /**
   * Saves the window's current bounds at once, cancelling a pending save; does nothing after the window is gone, or
   * before a store is set unless the person moved or resized the window. While held, it only marks the bounds unsaved.
   * A keeper that keeps the stored position saves that position with the window's current size and maximized state, and
   * does nothing before {@link WindowBoundsKeeper.restoreAsync} has read the store.
   * Bounds that could not be kept stay unsaved for {@link WindowBoundsKeeper.saveUnsavedAsync}.
   * A save after a move or resize that finds the runtime unreachable keeps the bounds unsaved without reporting it.
   *
   * @returns A promise that settles once the bounds are kept.
   * @throws The store's failure as a rejection.
   * @throws {WindowStateUnavailableException} Asynchronously when the person moved or resized the window before a store was set.
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function saveAsync(keeper: WindowBoundsKeeper): Promise<void> {
   *   return keeper.saveAsync();
   * }
   * ```
   */
  public saveAsync(): Promise<void>;

  /**
   * Saves the bounds at once when a save is pending or bounds are unsaved, then holds every later save, which only marks
   * the bounds unsaved, until {@link WindowBoundsKeeper.saveUnsavedAsync} or {@link WindowBoundsKeeper.restoreAsync}.
   * The main process holds its windows' bounds as it saves for an update, because the runtime refuses its writes afterwards.
   * It holds them even when the save fails.
   *
   * @returns A promise that settles once the bounds are kept and held.
   * @throws The store's failure as a rejection.
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function holdForUpdateAsync(keeper: WindowBoundsKeeper): Promise<void> {
   *   return keeper.holdAsync();
   * }
   * ```
   */
  public holdAsync(): Promise<void>;

  /**
   * Ends a hold and saves the window's newest bounds when an earlier save could not keep them, for example while the
   * runtime was unreachable or the bounds were held; does nothing otherwise.
   *
   * @returns A promise that settles once the bounds are kept, or at once when nothing is unsaved.
   * @throws The store's failure as a rejection.
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function catchUpAsync(keeper: WindowBoundsKeeper): Promise<void> {
   *   return keeper.saveUnsavedAsync();
   * }
   * ```
   */
  public saveUnsavedAsync(): Promise<void>;

  /**
   * Cancels a pending save.
   *
   * @example
   * ```ts
   * import type { WindowBoundsKeeper } from "@noldova/desktop.electron";
   *
   * export function forget(keeper: WindowBoundsKeeper): void {
   *   keeper.cancelSave();
   * }
   * ```
   */
  public cancelSave(): void;
}

/**
 * How a build presents itself to the Windows taskbar: the app ID its windows group under, the icon, and the command
 * the taskbar and its jump list use to start this same build again. A development build has its own app ID, so it
 * never mixes with an installed Noldova Desktop Sample.
 */
export declare class TaskbarIdentity {
  /**
   * The app user model ID.
   */
  public readonly appId: string;

  /**
   * The file whose icon the taskbar shows: a packaged build's program, or a development build's icon file.
   */
  public readonly iconPath: string;

  /**
   * The command line that starts this build again, each part quoted.
   */
  public readonly relaunchCommand: string;

  /**
   * Creates the identity.
   *
   * @param appId The app user model ID.
   * @param iconPath The file whose icon the taskbar shows.
   * @param relaunchCommand The command line that starts this build again.
   * @throws {ArgumentException} When a part is blank.
   * @example
   * ```ts
   * import { TaskbarIdentity } from "@noldova/desktop.electron";
   *
   * export const identity: TaskbarIdentity = new TaskbarIdentity("com.noldova.desktop", "/opt/noldova-desktop/noldova-desktop", "\"/opt/noldova-desktop/noldova-desktop\"");
   * ```
   */
  public constructor(appId: string, iconPath: string, relaunchCommand: string);

  /**
   * Describes the running build. A packaged build starts again by its program; a development build by Electron with
   * its checkout's `_build/development-package` folder, whose `package.json` names the main script and the product's
   * version. Both keep the given `--data-dir=`, `--user-data-dir=` and `--device-dir=` arguments, resolved to
   * absolute paths, so the relaunch reaches the running instance's single-instance lock from any working directory.
   * A packaged build takes the application ID. A development build takes the development application ID followed by
   * the first eight hexadecimal digits of the SHA-256 of its checkout's path, the folder three levels above the main
   * script's, so each checkout has its own taskbar entry and relaunches itself. A packaged build's taskbar shows its
   * program's icon, because the Windows shell cannot read a file inside the app's archive; a development build's shows
   * the icon file. The checkout's path is read without blocking, following its links when it exists.
   *
   * @param isPackaged Whether the build is packaged.
   * @param executablePath The running program.
   * @param iconFile The icon file a development build's taskbar shows.
   * @param mainScript The main process's main script, which locates a development build's checkout.
   * @param argv The process's command-line arguments.
   * @param workingDirectory The directory relative paths in the arguments resolve against.
   * @returns The identity.
   * @example
   * ```ts
   * import { TaskbarIdentity } from "@noldova/desktop.electron";
   *
   * export const identity: TaskbarIdentity = await TaskbarIdentity.createAsync(false, "/checkout/electron", "/checkout/assets/icons/icon-dark.ico", "/checkout/main.js", ["--data-dir=data"], "/checkout");
   * ```
   */
  public static createAsync(isPackaged: boolean, executablePath: string, iconFile: string, mainScript: string, argv: readonly string[], workingDirectory: string): Promise<TaskbarIdentity>;

  /**
   * The details for `BrowserWindow.setAppDetails`.
   *
   * @returns The app ID, icon, relaunch command and the product's name as the relaunch entry's name.
   * @example
   * ```ts
   * import type { AppDetailsOptions } from "electron";
   * import type { TaskbarIdentity } from "@noldova/desktop.electron";
   *
   * export function detailsOf(identity: TaskbarIdentity): AppDetailsOptions {
   *   return identity.toAppDetails();
   * }
   * ```
   */
  public toAppDetails(): AppDetailsOptions;

  /**
   * The jump list task that opens a new window: the relaunch command's program, with its arguments and `--new-window`.
   *
   * @returns The task, titled New window, with the taskbar's icon.
   * @example
   * ```ts
   * import type { Task } from "electron";
   * import type { TaskbarIdentity } from "@noldova/desktop.electron";
   *
   * export function newWindowTaskOf(identity: TaskbarIdentity): Task {
   *   return identity.toNewWindowTask();
   * }
   * ```
   */
  public toNewWindowTask(): Task;

  /**
   * The jump list task that runs a module's entry: the relaunch command's program, with its arguments and `--launcher-entry=` with the entry's name.
   *
   * @param entry The entry.
   * @returns The task, with the entry's title on one line and its icon file, or the taskbar's icon without one.
   * @example
   * ```ts
   * import type { Task } from "electron";
   * import type { LauncherEntry } from "@noldova/desktop.protocol";
   * import type { TaskbarIdentity } from "@noldova/desktop.electron";
   *
   * export function tasksOf(identity: TaskbarIdentity, entries: readonly LauncherEntry[]): readonly Task[] {
   *   return entries.map(t => identity.toEntryTask(t));
   * }
   * ```
   */
  public toEntryTask(entry: LauncherEntry): Task;
}

/**
 * What a utility process is asked to start: a program, its arguments, the file for its standard error and its environment.
 */
export declare class DetachedStartRequest {
  /**
   * The program to start.
   */
  public readonly executable: string;

  /**
   * The program's arguments.
   */
  public readonly launchArguments: readonly string[];

  /**
   * The file the program's standard error is appended to.
   */
  public readonly errorFile: string;

  /**
   * The program's environment. The utility process itself runs with the main process's environment, since a variable such as `ELECTRON_RUN_AS_NODE` must reach the program but not the utility process.
   */
  public readonly environment: Readonly<Record<string, string>>;

  /**
   * Whether Windows should hide the new process's first window. Defaults to true.
   */
  public readonly isHidden: boolean;

  /**
   * Creates the request.
   *
   * @param executable The program; not whitespace only.
   * @param launchArguments The program's arguments, copied.
   * @param errorFile The file for standard error; not whitespace only.
   * @param environment The program's environment; variables without a value are left out.
   * @param isHidden Whether Windows should hide the first window. Defaults to true.
   * @throws ArgumentException synchronously when the program or the file is empty or whitespace only.
   * @example
   * ```ts
   * import { DetachedStartRequest } from "@noldova/desktop.electron";
   *
   * export const request: DetachedStartRequest = new DetachedStartRequest(process.execPath, ["--version"], "start.log", process.env);
   * ```
   */
  public constructor(executable: string, launchArguments: readonly string[], errorFile: string, environment: NodeJS.ProcessEnv, isHidden?: boolean);

  /**
   * Reads a request from a message.
   *
   * @param value The message: `executable`, `arguments`, `errorFile` and `environment`.
   * @returns The request.
   * @throws JsonException synchronously when a field is missing or invalid, or an environment variable's value is not text.
   * @example
   * ```ts
   * import { DetachedStartRequest } from "@noldova/desktop.electron";
   *
   * export const request: DetachedStartRequest = DetachedStartRequest.fromJson({ executable: "node", arguments: [], errorFile: "start.log", environment: { PATH: "/usr/bin" } });
   * ```
   */
  public static fromJson(value: unknown): DetachedStartRequest;

  /**
   * Writes the request as a message.
   *
   * @returns The message.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { DetachedStartRequest } from "@noldova/desktop.electron";
   *
   * export const message: JsonObject = new DetachedStartRequest("node", [], "start.log", {}).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * A utility process's answer to a start request: the started process's id, or why it could not start.
 */
export declare class DetachedStartReply {
  /**
   * The started process's id, or `null` when the start failed.
   */
  public readonly processId: number | null;

  /**
   * Why the start failed, or `null` when it succeeded.
   */
  public readonly failure: string | null;

  private constructor();

  /**
   * Creates the reply of a successful start.
   *
   * @param processId The started process's id.
   * @returns The reply.
   * @example
   * ```ts
   * import { DetachedStartReply } from "@noldova/desktop.electron";
   *
   * export const reply: DetachedStartReply = DetachedStartReply.started(4120);
   * ```
   */
  public static started(processId: number): DetachedStartReply;

  /**
   * Creates the reply of a failed start.
   *
   * @param failure Why the start failed.
   * @returns The reply.
   * @example
   * ```ts
   * import { DetachedStartReply } from "@noldova/desktop.electron";
   *
   * export const reply: DetachedStartReply = DetachedStartReply.failed("The program is missing.");
   * ```
   */
  public static failed(failure: string): DetachedStartReply;

  /**
   * Reads a reply from a message.
   *
   * @param value The message: `processId` and `failure`, exactly one of them not `null`.
   * @returns The reply.
   * @throws JsonException synchronously when a field is invalid or the message carries both outcomes or neither.
   * @example
   * ```ts
   * import { DetachedStartReply } from "@noldova/desktop.electron";
   *
   * export const reply: DetachedStartReply = DetachedStartReply.fromJson({ processId: 4120, failure: null });
   * ```
   */
  public static fromJson(value: unknown): DetachedStartReply;

  /**
   * Returns the started process's id.
   *
   * @returns The process id.
   * @throws RuntimeStarterFailedException, a `LaunchException`, synchronously when the start failed; its message carries the failure.
   * @example
   * ```ts
   * import { DetachedStartReply } from "@noldova/desktop.electron";
   *
   * export const processId: number = DetachedStartReply.started(4120).requireProcessId();
   * ```
   */
  public requireProcessId(): number;

  /**
   * Writes the reply as a message.
   *
   * @returns The message.
   * @example
   * ```ts
   * import type { JsonObject } from "@noldova/context.json";
   * import { DetachedStartReply } from "@noldova/desktop.electron";
   *
   * export const message: JsonObject = DetachedStartReply.started(4120).toJson();
   * ```
   */
  public toJson(): JsonObject;
}

/**
 * Starts the runtime through a short-lived Electron utility process, so that the runtime inherits none of the main process's handles. Electron's main process keeps its standard handles inheritable, and Node.js starts every child with handle inheritance on; a utility process, which Chromium starts with only its listed handles, then starts the runtime and ends.
 */
export declare class UtilityProcessStarter implements IProcessStarter {
  /**
   * Creates the starter.
   *
   * @param host Electron's `utilityProcess`.
   * @param environment The main process's own environment, which the utility process gets with `ELECTRON_NO_ATTACH_CONSOLE`
   * set, so that it never attaches to a console the main process is attached to and the program it starts gets none of that
   * console's handles.
   * @param workingDirectory The folder the utility process, and so the program it starts, starts in, or `null` for
   * Electron's default. Defaults to `null`.
   * @param entryPath The script the utility process runs. Defaults to {@link UtilityProcessStarter.entryPath}.
   * @param isHidden Whether Windows should hide the first window. Defaults to true.
   * @example
   * ```ts
   * import { type IUtilityProcessHost, UtilityProcessStarter } from "@noldova/desktop.electron";
   *
   * export function createStarter(host: IUtilityProcessHost): UtilityProcessStarter {
   *   return new UtilityProcessStarter(host, process.env);
   * }
   * ```
   */
  public constructor(host: IUtilityProcessHost, environment: NodeJS.ProcessEnv, workingDirectory?: string | null, entryPath?: string, isHidden?: boolean);

  /**
   * The path of the package's utility script, which answers one start request and ends.
   *
   * @example
   * ```ts
   * import { UtilityProcessStarter } from "@noldova/desktop.electron";
   *
   * export const script: string = UtilityProcessStarter.entryPath;
   * ```
   */
  public static get entryPath(): string;

  /**
   * Asks a new utility process to start a program detached and returns the program's process id. The main process acknowledges the answer, and the utility process ends only then, so its exit never arrives before its answer.
   *
   * @param executable The program to run.
   * @param launchArguments The program's arguments.
   * @param environment The program's environment, which the request carries.
   * @param errorFile The file the program's standard error is appended to.
   * @param workingFolder The folder the utility process, and so the program, starts in; by default the starter's.
   * @returns A promise of the started program's process id.
   * @throws RuntimeStarterFailedException, a `LaunchException`, as a rejection when the utility process cannot start the program, and
   * RuntimeStarterEndedException, also a `LaunchException`, when it ends without answering.
   * @throws JsonException as a rejection when the answer is not a start reply.
   * @example
   * ```ts
   * import { type IUtilityProcessHost, UtilityProcessStarter } from "@noldova/desktop.electron";
   *
   * export function startAsync(host: IUtilityProcessHost, errorFile: string): Promise<number> {
   *   return new UtilityProcessStarter(host, process.env).startAsync(process.execPath, ["--version"], process.env, errorFile);
   * }
   * ```
   */
  public startAsync(executable: string, launchArguments: readonly string[], environment: NodeJS.ProcessEnv, errorFile: string, workingFolder?: string): Promise<number>;
}

/**
 * The utility process's side of a detached start: it reads the request, starts the program and answers.
 */
export declare class DetachedStart {
  /**
   * Answers one start request and waits for the parent process to acknowledge the answer, so that the utility process ends only after its answer arrived; a failure is answered, never thrown.
   *
   * @param message The start request.
   * @param port The utility process's parent port.
   * @param starter Starts the program. Defaults to the runtime package's `ChildProcessStarter`.
   * @returns A promise that settles once the parent process acknowledges the answer.
   * @example
   * ```ts
   * import { DetachedStart, type IParentPort } from "@noldova/desktop.electron";
   *
   * export function answerAsync(message: unknown, port: IParentPort): Promise<void> {
   *   return DetachedStart.runAsync(message, port);
   * }
   * ```
   */
  public static runAsync(message: unknown, port: IParentPort, starter?: IProcessStarter): Promise<void>;
}
