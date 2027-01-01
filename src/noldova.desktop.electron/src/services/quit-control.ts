/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { FailureCode, QuitAnswer, QuitAnswered, ShellMethods, StopPolicy, StopRequest, WorkReport } from "@noldova/desktop.protocol";

import { StopResult } from "../enums/stop-result.js";
import type { IQuitControlParts } from "../interfaces/i-quit-control-parts.js";
import type { IQuitPrompt } from "../interfaces/i-quit-prompt.js";
import type { KeptModuleText } from "../models/kept-module-text.js";
import { QuitNotice } from "../models/quit-notice.js";
import { QuitRefusal } from "../models/quit-refusal.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";
import { QuitCoordinator } from "./quit-coordinator.js";
import { QuitFlow } from "./quit-flow.js";
import { QuitNoticeBox } from "./quit-notice-box.js";
import { QuitWatch } from "./quit-watch.js";

export class QuitControl {
  public readonly coordinator: QuitCoordinator;
  public readonly flow: QuitFlow;
  private readonly parts: IQuitControlParts;
  private readonly log: (text: string) => void;
  private questions: number = 0;
  private runtimeQuit: Promise<void> | undefined;

  public constructor(parts: IQuitControlParts, log: (text: string) => void) {
    this.parts = parts;
    this.log = log;
    this.runtimeQuit = undefined;
    this.coordinator = new QuitCoordinator(() => this.readWorkAsync());
    this.flow = new QuitFlow({
      isExiting: () => parts.phase.isExiting,
      keepsRunningWithoutWindows: () => parts.keepsRunningWithoutWindows(),
      isLast: t => parts.windows.isLast(t),
      askAllAsync: () => this.askAllAsync(),
      saveAllAsync: () => this.saveAllAsync(),
      askLastTextsAsync: t => this.askLastTextsAsync(t),
      stopAsync: (t, withdrawn, ended) => this.stopAsync(t, withdrawn, ended),
      stay: () => this.stay(),
      findPromptAsync: () => parts.findPromptAsync(),
      quit: () => parts.quit(),
      exit: () => parts.exit(),
      exitNowAsync: () => this.exitNowAsync(),
      watch: t => this.watch(t)
    }, this.coordinator);
  }

  public get isQuitting(): boolean {
    return this.parts.phase.isExiting || this.flow.isQuitting;
  }

  public quitForRuntime(): void {
    this.runtimeQuit ??= this.quitForRuntimeAsync().finally(() => {
      this.runtimeQuit = undefined;
    });
  }

  public async stopIdleRuntimeAsync(): Promise<void> {
    await this.stopAsync(StopPolicy.IfIdle);
  }

  private async quitForRuntimeAsync(): Promise<void> {
    await this.parts.whenRestartedAsync();
    if (this.parts.phase.isExiting)
      return;
    const answer = await this.flow.quitAsync();
    if (!Object.isNull(answer))
      await this.parts.runtime.callAsync(ShellMethods.quitAnswered, new QuitAnswered(answer).toJson());
  }

  private async readWorkAsync(): Promise<WorkReport | null> {
    const connection = this.parts.startup.connection;
    if (Object.isNull(connection))
      return null;
    try {
      const response = await connection.callAsync(ShellMethods.work, null, Resources.workQueryTimeout);
      return response.hasFailed ? null : WorkReport.fromJson(response.payload);
    }
    catch (error) {
      this.log(Resources.formatWorkNotRead(String(error)));
      return null;
    }
  }

  private async askAllAsync(): Promise<QuitRefusal | null> {
    for (const window of this.parts.windows.all) {
      if (!await window.askAsync())
        return new QuitRefusal(window.coordinator.isKeptByTimeout ? QuitAnswer.KeptUnsavedText : QuitAnswer.KeptOpen, [window]);
    }
    return null;
  }

  private async saveAllAsync(): Promise<QuitRefusal | null> {
    const windows = [...this.parts.windows.all];
    const saved = await Promise.all(windows.map(t => t.saveAsync()));
    const refusing = windows.filter((_t, u) => saved[u] === false);
    if (refusing.length === 0)
      return null;
    return new QuitRefusal(refusing.every(t => t.coordinator.isKeptByTimeout) ? QuitAnswer.KeptUnsavedText : QuitAnswer.SaveFailed, refusing,
      refusing.flatMap(t => t.coordinator.failures));
  }

  private async askLastTextsAsync(isNow: boolean): Promise<void> {
    this.parts.windows.sendToAll(Resources.holdInputChannel, true);
    let due = this.parts.windows.all;
    for (let round = 0; round < Resources.lastTextRounds && due.length > 0; round++) {
      await Promise.all(due.map(t => t.coordinator.askLastTextAsync(isNow ? Resources.quitNowLimit : undefined)));
      due = this.parts.windows.all.filter(t => t.coordinator.isLastTextDue);
    }
  }

  private stay(): void {
    for (const window of this.parts.windows.all)
      window.coordinator.forgetLastText();
    this.parts.windows.sendToAll(Resources.holdInputChannel, false);
    this.parts.startup.resume();
  }

  private watch(prompt: IQuitPrompt | null): QuitWatch {
    const isQuit = Object.isNull(prompt);
    const listWindows = (): readonly OpenWindow[] => this.parts.windows.all.filter(t => isQuit || t === prompt);
    const listKept = (): readonly KeptModuleText[] => listWindows().flatMap(t => t.coordinator.kept);
    const listLosing = (): readonly OpenWindow[] => listWindows().filter(t => t.coordinator.losesText);
    const listLosses = (): readonly string[] => listWindows().flatMap(t => Object.isNull(t.coordinator.unacceptedLoss) ? [] : [`${t.key} ${t.coordinator.unacceptedLoss}`]);
    const box = new QuitNoticeBox(this.parts.dialog);
    const describeWait = (): QuitNotice => {
      const losing = listLosing();
      if (losing.length === 0 || !losing.every(t => t.coordinator.isLastTextSettled))
        return QuitNotice.ofWait(isQuit, losing.length > 0, listKept(), listLosses());
      return QuitNotice.ofLoss(listWindows().length === 1 ? [] : losing.map(t => Resources.formatWindowName(t.window.getTitle())), listKept(), listLosses());
    };
    return new QuitWatch({
      isLeftToPerson: () => this.parts.phase.isExiting || listWindows().some(t => t.coordinator.isLeftToPerson),
      describeWait,
      describeFailures: t => QuitNotice.ofFailures(isQuit, listLosing().length > 0, t, listKept(), listLosses()),
      numberQuestion: () => ++this.questions,
      findPrompt: () => isQuit ? this.parts.findPrompt() : prompt,
      askWithoutWindowAsync: (t, signal) => box.askAsync(null, t, signal)
    }, Resources.quitNoticeDelay);
  }

  private async exitNowAsync(): Promise<void> {
    this.parts.phase.isExiting = true;
    this.log(Resources.quitNowRecord);
    const ending = this.parts.startup.endNowAsync().catch((error: unknown) => this.log(Resources.formatRuntimeNotEnded(String(error))));
    const limit = Promise.withResolvers<void>();
    const timer = setTimeout(() => limit.resolve(), Resources.quitNowLimit);
    await Promise.race([ending, limit.promise]);
    clearTimeout(timer);
    this.parts.exitNow();
  }

  private async stopAsync(policy: StopPolicy, withdrawn?: AbortSignal, ended?: AbortSignal): Promise<StopResult> {
    const response = await this.parts.runtime.callAsync(ShellMethods.stop, new StopRequest(policy, true, true).toJson(), undefined, withdrawn);
    const failure = response.failure;
    if (ended?.aborted === true || withdrawn?.aborted === true && failure?.code === FailureCode.Cancelled)
      return StopResult.Withdrawn;
    if (failure?.code === FailureCode.Conflict && policy === StopPolicy.IfIdle)
      return StopResult.Working;
    if (failure?.code === FailureCode.Disconnected)
      return StopResult.Stopped;
    if (Object.isUndefined(failure) && !Object.isNullOrUndefined(response.payload)) {
      await this.parts.runtime.settingsAnsweredAsync(Resources.settingAnswerTimeout);
      return StopResult.Stopped;
    }
    if (!Object.isUndefined(failure))
      this.log(Resources.formatRuntimeNotStopped(failure.message));
    await this.parts.startup.endUnstoppedAsync(ended).catch((error: unknown) => this.log(Resources.formatRuntimeNotEnded(String(error))));
    return StopResult.Stopped;
  }
}
