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
  private losesNothing: boolean = false;
  private isWaitTold: boolean = false;
  private timer: NodeJS.Timeout | undefined;
  private prompt: IQuitPrompt | null = null;
  private box: AbortController | undefined;
  private settle: ((choice: QuitChoice) => void) | null = null;

  public constructor(host: IQuitWatchHost, limit: number) {
    this.host = host;
    this.limit = limit;
    this.timer = undefined;
    this.box = undefined;
  }

  public get isChosen(): boolean {
    return this.stop.signal.aborted;
  }

  public get isForced(): boolean {
    return this.isForcedValue;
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
    if (!this.isWaitTold)
      return;
    const notice = this.host.describeWait();
    this.losesNothing = !notice.losesText;
    this.prompt?.show(new QuitQuestion([], false, false, notice));
    if (notice.losesText)
      this.stopTimer();
    this.quitSoon();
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
    const choice = await new Promise<QuitChoice>(resolve => this.show(this.host.describeFailures(failures), resolve));
    this.isForcedValue = choice === QuitChoice.QuitNow;
    this.start();
    return choice;
  }

  public answer(prompt: IQuitPrompt, choice: unknown): boolean {
    if (this.prompt !== prompt || choice !== QuitChoice.QuitNow && choice !== QuitChoice.Cancel)
      return false;
    this.finish(choice);
    return true;
  }

  public dismiss(prompt: IQuitPrompt): void {
    this.answer(prompt, QuitChoice.Cancel);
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
    else {
      const notice = this.host.describeWait();
      this.show(notice, t => this.choose(t));
      this.losesNothing = !notice.losesText;
      this.isWaitTold = true;
      this.quitSoon();
    }
  }

  private quitSoon(): void {
    if (this.isHurried && this.losesNothing && Object.isUndefined(this.timer))
      this.timer = setTimeout(() => this.finish(QuitChoice.QuitNow), Resources.shutdownNoticeLimit);
  }

  private show(notice: QuitNotice, settle: (choice: QuitChoice) => void): void {
    this.settle = settle;
    const prompt = this.host.findPrompt();
    if (!Object.isNull(prompt) && prompt.show(new QuitQuestion([], false, false, notice))) {
      this.prompt = prompt;
      return;
    }
    const box = new AbortController();
    this.box = box;
    void this.host.askWithoutWindowAsync(notice, box.signal).then(t => {
      if (!box.signal.aborted)
        this.finish(t);
    });
  }

  private finish(choice: QuitChoice): void {
    const settle = this.settle;
    this.withdraw();
    settle?.(choice);
  }

  private choose(choice: QuitChoice): void {
    this.stopTimer();
    this.stop.abort();
    this.chosen.resolve(choice);
  }

  private withdraw(): void {
    const prompt = this.prompt;
    this.settle = null;
    this.prompt = null;
    this.losesNothing = false;
    this.isWaitTold = false;
    this.box?.abort();
    this.box = undefined;
    prompt?.show(null);
  }

  private stopTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
