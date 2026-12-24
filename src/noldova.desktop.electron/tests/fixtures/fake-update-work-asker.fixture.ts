/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type IUpdateWorkAsker, QuitChoice } from "@noldova/desktop.electron";

export class FakeUpdateWorkAsker implements IUpdateWorkAsker {
  public readonly asked: (readonly string[])[] = [];
  public choice: QuitChoice | null = null;
  public answer: QuitChoice = QuitChoice.Stop;
  public rereads: boolean = false;
  public withdrawals: number = 0;
  public onAsk: () => void = () => undefined;
  public onQuestion: (readWorkAsync: () => Promise<readonly string[]>, waitForChangeAsync: (signal: AbortSignal) => Promise<void>) => Promise<void> = () => Promise.resolve();

  public async askAsync(work: readonly string[], readWorkAsync: () => Promise<readonly string[]>, waitForChangeAsync: (signal: AbortSignal) => Promise<void>): Promise<QuitChoice> {
    this.asked.push(work);
    await this.onQuestion(readWorkAsync, waitForChangeAsync);
    this.onAsk();
    if (this.rereads)
      this.asked.push(await readWorkAsync());
    this.choice = this.answer;
    return this.answer;
  }

  public withdraw(): void {
    this.withdrawals += 1;
  }
}
