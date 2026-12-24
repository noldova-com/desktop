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
import type { IUpdateWorkAsker } from "../interfaces/i-update-work-asker.js";
import { QuitQuestion } from "../models/quit-question.js";

export class UpdateWorkQuestion implements IUpdateWorkAsker {
  private readonly findPromptAsync: () => Promise<IQuitPrompt | null>;
  private readonly finished: AbortController = new AbortController();
  private readonly agreed: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private prompt: IQuitPrompt | null = null;
  private outcome: PromiseWithResolvers<QuitChoice> = Promise.withResolvers<QuitChoice>();
  private ended: QuitChoice | null = null;
  private work: readonly string[] = [];
  private isWaiting: boolean = false;
  private isShown: boolean = false;

  public constructor(findPromptAsync: () => Promise<IQuitPrompt | null>) {
    this.findPromptAsync = findPromptAsync;
  }

  public get choice(): QuitChoice | null {
    return this.ended ?? (this.isWaiting ? QuitChoice.Wait : null);
  }

  public async askAsync(work: readonly string[], readWorkAsync: () => Promise<readonly string[]>, waitForChangeAsync: (signal: AbortSignal) => Promise<void>): Promise<QuitChoice> {
    this.prompt ??= await this.findPromptAsync();
    if (!Object.isNull(this.ended))
      return this.ended;
    const outcome = Promise.withResolvers<QuitChoice>();
    this.outcome = outcome;
    this.work = work;
    this.present();
    void this.waitAsync(readWorkAsync, waitForChangeAsync);
    return outcome.promise;
  }

  public answer(prompt: IQuitPrompt, choice: unknown): boolean {
    if (!this.isShown || prompt !== this.prompt)
      return false;
    if (choice === QuitChoice.Wait && !this.isWaiting) {
      this.isWaiting = true;
      this.present();
      this.agreed.resolve();
    }
    else if (choice === QuitChoice.Stop || choice === QuitChoice.Cancel)
      this.finish(choice);
    else
      return false;
    return true;
  }

  public dismiss(prompt: IQuitPrompt): void {
    if (prompt === this.prompt)
      this.finish(QuitChoice.Cancel);
  }

  public withdraw(): void {
    if (!this.isShown)
      return;
    this.isShown = false;
    this.prompt?.show(null);
  }

  private async waitAsync(readWorkAsync: () => Promise<readonly string[]>, waitForChangeAsync: (signal: AbortSignal) => Promise<void>): Promise<void> {
    await this.agreed.promise;
    while (Object.isNull(this.ended)) {
      try {
        await waitForChangeAsync(this.finished.signal);
        const work = await readWorkAsync();
        if (work.length === 0) {
          this.outcome.resolve(QuitChoice.Wait);
          return;
        }
        this.work = work;
      }
      catch (error) {
        this.outcome.reject(error);
        this.finish(QuitChoice.Cancel);
        return;
      }
      this.present();
    }
  }

  private present(): void {
    if (!Object.isNull(this.ended))
      return;
    this.isShown = this.prompt?.show(new QuitQuestion(this.work, this.isWaiting, true)) === true;
    if (!this.isShown)
      this.finish(QuitChoice.Cancel);
  }

  private finish(choice: QuitChoice): void {
    if (!Object.isNull(this.ended))
      return;
    this.ended = choice;
    this.finished.abort();
    this.withdraw();
    this.outcome.resolve(choice);
  }
}
