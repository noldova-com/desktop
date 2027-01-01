/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { QuitChoice } from "../enums/quit-choice.js";
import type { IQuitPrompt } from "../interfaces/i-quit-prompt.js";
import type { IQuitWatchHost } from "../interfaces/i-quit-watch-host.js";
import type { QuitNotice } from "../models/quit-notice.js";
import { QuitQuestion } from "../models/quit-question.js";
import type { SaveFailure } from "../models/save-failure.js";
import { Resources } from "../resources.js";

export class QuitWatch {
  private readonly host: IQuitWatchHost;
  private readonly limit: number;
  private readonly chosen: PromiseWithResolvers<QuitChoice> = Promise.withResolvers<QuitChoice>();
  private readonly ended: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly stop: AbortController = new AbortController();
  private isForcedValue: boolean = false;
  private isHurried: boolean = false;
  private notice: QuitNotice | null = null;
  private number: number = 0;
  private failures: readonly SaveFailure[] | null = null;
  private losses: readonly string[] = [];
  private agreed: readonly string[] = [];
  private cleared: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private sending: AbortController | undefined;
  private timer: NodeJS.Timeout | undefined;
  private prompt: IQuitPrompt | null = null;
  private box: AbortController | undefined;
  private settle: ((choice: QuitChoice) => void) | null = null;

  public constructor(host: IQuitWatchHost, limit: number) {
    this.host = host;
    this.limit = limit;
    this.timer = undefined;
    this.box = undefined;
    this.sending = undefined;
  }

  public get isChosen(): boolean {
    return this.stop.signal.aborted;
  }

  public get isForced(): boolean {
    return this.isForcedValue;
  }

  public get losesText(): boolean {
    return Object.isNull(this.failures) && this.notice?.losesText === true;
  }

  public get losesOnlyWhatWasAgreed(): boolean {
    return this.host.describeWait().losses.every(t => this.agreed.includes(t));
  }

  public get signal(): AbortSignal {
    return this.stop.signal;
  }

  public start(): void {
    if (this.isChosen || !Object.isNull(this.settle))
      return;
    this.stopTimer();
    this.timer = setTimeout(() => this.tell(), this.limit);
  }

  public hurry(): void {
    this.isHurried = true;
    this.quitSoon();
  }

  public refresh(): void {
    if (Object.isNull(this.notice))
      return;
    const notice = Object.isNull(this.failures) ? this.host.describeWait() : this.host.describeFailures(this.failures);
    if (QuitWatch.contentOf(notice) === QuitWatch.contentOf(this.notice))
      return;
    this.place(notice);
    if (!Object.isNull(this.failures))
      return;
    if (notice.losesText) {
      this.stopTimer();
      this.sending?.abort();
    }
    else {
      this.clear();
      this.quitSoon();
    }
  }

  public async whenNothingIsLostAsync(): Promise<void> {
    while (this.losesText)
      await this.cleared.promise;
  }

  public send(): AbortSignal {
    if (Object.isUndefined(this.timer))
      this.start();
    this.sending = new AbortController();
    return this.sending.signal;
  }

  public tellNow(): void {
    if (this.isChosen)
      return;
    if (Object.isNull(this.settle)) {
      this.stopTimer();
      this.tellWait();
    }
    else
      this.refresh();
  }

  public hold(): boolean {
    if (this.isChosen)
      return false;
    this.stopTimer();
    this.withdraw();
    return true;
  }

  public end(): void {
    this.stopTimer();
    this.withdraw();
    this.ended.resolve();
  }

  public whenChosenAsync(): Promise<QuitChoice> {
    return this.chosen.promise;
  }

  public async askAsync(failures: readonly SaveFailure[]): Promise<QuitChoice> {
    this.stopTimer();
    this.withdraw();
    this.failures = failures;
    const choice = await new Promise<QuitChoice>(resolve => this.show(this.host.describeFailures(failures), resolve));
    this.isForcedValue = choice === QuitChoice.QuitNow;
    this.start();
    return choice;
  }

  public answer(prompt: IQuitPrompt, choice: unknown, number?: unknown): boolean {
    if (this.prompt !== prompt || choice !== QuitChoice.QuitNow && choice !== QuitChoice.Cancel)
      return false;
    if (choice === QuitChoice.QuitNow && this.notice?.losesText === true && !Object.isUndefined(number) && number !== this.number)
      return false;
    this.finish(choice);
    return true;
  }

  public dismiss(prompt: IQuitPrompt): boolean {
    return this.answer(prompt, QuitChoice.Cancel);
  }

  public leave(): void {
    if (Object.isNull(this.settle))
      this.choose(QuitChoice.Cancel);
    else
      this.finish(QuitChoice.Cancel);
  }

  public async coverAsync(signal: AbortSignal): Promise<boolean> {
    if (Object.isNull(this.settle))
      return false;
    const aborted = Promise.withResolvers<void>();
    signal.addEventListener("abort", () => aborted.resolve(), { once: true });
    await Promise.race([this.ended.promise, aborted.promise]);
    return true;
  }

  private tell(): void {
    this.timer = undefined;
    if (this.isForcedValue)
      this.choose(QuitChoice.QuitNow);
    else if (this.host.isLeftToPerson())
      this.start();
    else
      this.tellWait();
  }

  private tellWait(): void {
    const notice = this.host.describeWait();
    if (notice.losesText)
      this.sending?.abort();
    this.show(notice, t => this.choose(t));
    this.quitSoon();
  }

  private quitSoon(): void {
    if (this.isHurried && Object.isNull(this.failures) && this.notice?.losesText === false && Object.isUndefined(this.timer))
      this.timer = setTimeout(() => this.quitUnlessLosing(), Resources.shutdownNoticeLimit);
  }

  private quitUnlessLosing(): void {
    this.timer = undefined;
    this.refresh();
    if (!this.losesText)
      this.finish(QuitChoice.QuitNow);
  }

  private show(notice: QuitNotice, settle: (choice: QuitChoice) => void): void {
    this.settle = settle;
    this.place(notice);
  }

  private place(notice: QuitNotice): void {
    if (Object.isNull(this.notice) || JSON.stringify(notice.losses) !== JSON.stringify(this.losses))
      this.number = this.host.numberQuestion();
    this.losses = notice.losses;
    this.notice = notice;
    this.box?.abort();
    this.box = undefined;
    const prompt = this.prompt ?? this.host.findPrompt();
    if (!Object.isNull(prompt) && prompt.show(new QuitQuestion([], false, false, notice, this.number))) {
      this.prompt = prompt;
      return;
    }
    this.prompt = null;
    const box = new AbortController();
    this.box = box;
    void this.host.askWithoutWindowAsync(notice, box.signal).then(t => {
      if (!box.signal.aborted)
        this.finish(t);
    });
  }

  private finish(choice: QuitChoice): void {
    const settle = this.settle;
    if (choice === QuitChoice.QuitNow)
      this.agreed = this.losses;
    this.withdraw();
    settle?.(choice);
  }

  private choose(choice: QuitChoice): void {
    this.stopTimer();
    this.sending?.abort();
    this.stop.abort();
    this.chosen.resolve(choice);
  }

  private withdraw(): void {
    const prompt = this.prompt;
    this.settle = null;
    this.prompt = null;
    this.notice = null;
    this.failures = null;
    this.box?.abort();
    this.box = undefined;
    this.clear();
    prompt?.show(null);
  }

  private clear(): void {
    this.cleared.resolve();
    this.cleared = Promise.withResolvers<void>();
  }

  private stopTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private static contentOf(notice: QuitNotice): string {
    return JSON.stringify([notice.toJson(), notice.losses]);
  }
}
