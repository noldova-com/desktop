/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { QuitAnswer, StopPolicy } from "@noldova/desktop.protocol";

import { QuitChoice } from "../enums/quit-choice.js";
import { QuitOutcome } from "../enums/quit-outcome.js";
import { StopResult } from "../enums/stop-result.js";
import type { ICloseGuard } from "../interfaces/i-close-guard.js";
import type { IQuitHost } from "../interfaces/i-quit-host.js";
import type { IQuitPrompt } from "../interfaces/i-quit-prompt.js";
import type { QuitRefusal } from "../models/quit-refusal.js";
import type { SaveFailure } from "../models/save-failure.js";
import { Resources } from "../resources.js";
import type { QuitCoordinator } from "./quit-coordinator.js";
import type { QuitWatch } from "./quit-watch.js";

export class QuitFlow implements ICloseGuard {
  private readonly host: IQuitHost;
  private readonly asker: QuitCoordinator;
  private quitting: Promise<QuitAnswer | null> | undefined;
  private refusal: QuitRefusal | null = null;
  private watch: QuitWatch | undefined;
  private shutdown: NodeJS.Timeout | undefined;
  private asking: number = 0;
  private changed: PromiseWithResolvers<void> | undefined;
  private readonly closes: Map<IQuitPrompt, QuitWatch> = new Map();

  public constructor(host: IQuitHost, asker: QuitCoordinator) {
    this.host = host;
    this.asker = asker;
    this.quitting = undefined;
    this.watch = undefined;
    this.shutdown = undefined;
    this.changed = undefined;
  }

  public get isQuitting(): boolean {
    return !Object.isUndefined(this.quitting);
  }

  public async canCloseAsync(prompt: IQuitPrompt): Promise<boolean> {
    let hasCancelled = false;
    if (!Object.isUndefined(this.quitting)) {
      hasCancelled = this.asker.dismiss(prompt) || this.watch?.dismiss(prompt) === true;
      await this.quitting;
      if (this.refusal?.windows.includes(prompt) === true)
        return false;
    }
    if (this.host.isExiting())
      return false;
    if (!this.host.isLast(prompt))
      return true;
    if (this.host.keepsRunningWithoutWindows())
      return true;
    if (!hasCancelled)
      this.host.quit();
    return false;
  }

  public quitAsync(): Promise<QuitAnswer | null> {
    this.quitting ??= this.runAsync().finally(() => {
      this.quitting = undefined;
      this.forgetShutdown();
    });
    return this.quitting;
  }

  public hurry(): void {
    this.forgetShutdown();
    this.shutdown = setTimeout(() => this.forgetShutdown(), Resources.shutdownQuitLimit).unref();
    this.watch?.hurry();
  }

  public async saveToCloseAsync(prompt: IQuitPrompt, saveAsync: () => Promise<boolean>, listFailures: () => readonly SaveFailure[]): Promise<boolean> {
    if (!Object.isUndefined(this.quitting) && !await this.outlastsQuitAsync(this.quitting, prompt))
      return false;
    const watch = this.host.watch(prompt);
    this.closes.set(prompt, watch);
    watch.start();
    try {
      const isSaved = await Promise.race([saveAsync(), watch.whenChosenAsync().then(t => t === QuitChoice.QuitNow)]);
      if (isSaved)
        await watch.whenNothingIsLostAsync();
      if (watch.isChosen)
        return await watch.whenChosenAsync() === QuitChoice.QuitNow && await this.agreeToCloseAsync(prompt, watch);
      const failures = isSaved ? [] : listFailures();
      return isSaved || failures.length > 0 && await watch.askAsync(failures) === QuitChoice.QuitNow && await this.agreeToCloseAsync(prompt, watch);
    }
    finally {
      this.closes.get(prompt)?.end();
      this.closes.delete(prompt);
    }
  }

  public refresh(prompt: IQuitPrompt): void {
    if (!Object.isUndefined(this.changed))
      this.changed.resolve();
    else if (this.asking === 0)
      this.watch?.refresh();
    this.closes.get(prompt)?.refresh();
  }

  public async coverAsync(prompt: IQuitPrompt, signal: AbortSignal): Promise<boolean> {
    return await (this.watch ?? this.closes.get(prompt))?.coverAsync(signal) ?? false;
  }

  public answer(prompt: IQuitPrompt, choice: unknown, number?: unknown): boolean {
    return (this.watch ?? this.closes.get(prompt))?.answer(prompt, choice, number) ?? false;
  }

  private async runAsync(): Promise<QuitAnswer | null> {
    for (const close of this.closes.values())
      close.leave();
    this.refusal = await this.host.askAllAsync();
    if (!Object.isNull(this.refusal))
      return this.refusal.answer;
    const watch = this.host.watch(null);
    this.watch = watch;
    if (!Object.isUndefined(this.shutdown))
      watch.hurry();
    watch.start();
    try {
      const chosen = watch.whenChosenAsync().then(t => this.obeyAsync(t, watch));
      return await Promise.race([this.finishAsync(watch, chosen), chosen]);
    }
    finally {
      this.watch.end();
      this.watch = undefined;
    }
  }

  private async agreeToCloseAsync(prompt: IQuitPrompt, answered: QuitWatch): Promise<boolean> {
    let watch = answered;
    while (!watch.losesOnlyWhatWasAgreed) {
      watch.end();
      watch = this.host.watch(prompt);
      this.closes.set(prompt, watch);
      watch.tellNow();
      await Promise.race([watch.whenChosenAsync(), watch.whenNothingIsLostAsync()]);
      if (watch.isChosen && await watch.whenChosenAsync() !== QuitChoice.QuitNow)
        return false;
    }
    return true;
  }

  private async outlastsQuitAsync(quitting: Promise<QuitAnswer | null>, prompt: IQuitPrompt): Promise<boolean> {
    await quitting;
    return !Object.isNull(this.refusal) && this.refusal.failures.length === 0 && !this.refusal.windows.includes(prompt);
  }

  private forgetShutdown(): void {
    clearTimeout(this.shutdown);
    this.shutdown = undefined;
  }

  private async obeyAsync(choice: QuitChoice, answered: QuitWatch): Promise<QuitAnswer | null> {
    let watch = answered;
    let chosen = choice;
    while (chosen === QuitChoice.QuitNow) {
      await this.askLastTextsAsync(true);
      if (!watch.losesOnlyWhatWasAgreed) {
        watch = this.host.watch(null);
        this.watch = watch;
        if (!await this.agreeAsync(watch, true)) {
          chosen = await watch.whenChosenAsync();
          continue;
        }
      }
      await this.host.exitNowAsync();
      return null;
    }
    this.host.stay();
    return QuitAnswer.Stayed;
  }

  private async askLastTextsAsync(isNow: boolean): Promise<void> {
    this.asking++;
    await this.host.askLastTextsAsync(isNow);
    this.asking--;
  }

  private async agreeAsync(watch: QuitWatch, isNow: boolean): Promise<boolean> {
    while (!watch.isChosen && !watch.losesOnlyWhatWasAgreed) {
      watch.tellNow();
      this.changed = Promise.withResolvers<void>();
      await Promise.race([watch.whenChosenAsync(), this.changed.promise]);
      this.changed = undefined;
      if (!watch.isChosen)
        await this.askLastTextsAsync(isNow);
    }
    return watch.hold();
  }

  private async finishAsync(watch: QuitWatch, chosen: Promise<QuitAnswer | null>): Promise<QuitAnswer | null> {
    this.refusal = await this.saveAsync(watch);
    if (watch.isChosen)
      return await chosen;
    if (!Object.isNull(this.refusal))
      return this.refusal.answer;
    if (await this.stopAsync(StopPolicy.IfIdle, watch)) {
      const prompt = await this.host.findPromptAsync();
      const outcome = Object.isNull(prompt) ? QuitOutcome.Quit : await this.asker.askAsync(prompt, () => watch.whenNothingIsLostAsync().then(() => watch.hold()));
      if (watch.isChosen)
        return await chosen;
      if (outcome === QuitOutcome.Stay)
        return QuitAnswer.Stayed;
      watch.start();
      this.refusal = await this.saveAsync(watch);
      if (watch.isChosen)
        return await chosen;
      if (!Object.isNull(this.refusal))
        return this.refusal.answer;
      await this.stopAsync(outcome === QuitOutcome.StopWork ? StopPolicy.StopWork : StopPolicy.IfIdle, watch);
    }
    if (!watch.isChosen)
      await this.askLastTextsAsync(false);
    if (!await this.agreeAsync(watch, false))
      return await chosen;
    this.host.exit();
    return null;
  }

  private async stopAsync(policy: StopPolicy, watch: QuitWatch): Promise<boolean> {
    let result = StopResult.Withdrawn;
    while (!watch.isChosen && (result === StopResult.Withdrawn || watch.losesText)) {
      await watch.whenNothingIsLostAsync();
      if (!watch.isChosen)
        result = await this.host.stopAsync(policy, watch.send(), watch.signal);
    }
    return result === StopResult.Working;
  }

  private async saveAsync(watch: QuitWatch): Promise<QuitRefusal | null> {
    const refusal = watch.isForced ? null : await this.host.saveAllAsync();
    if (Object.isNull(refusal) || refusal.failures.length === 0 || watch.isChosen)
      return refusal;
    return await watch.askAsync(refusal.failures) === QuitChoice.QuitNow ? null : refusal;
  }
}
