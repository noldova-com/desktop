/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type IQuitPrompt, type IQuitWatchHost, QuitChoice, QuitNotice, type SaveFailure } from "@noldova/desktop.electron";

export class FakeQuitWatchHost implements IQuitWatchHost {
  public readonly boxes: string[] = [];
  public readonly signals: AbortSignal[] = [];
  public readonly answers: ((choice: QuitChoice) => void)[] = [];
  public isLeft: boolean = false;
  public losesText: boolean = false;
  public losses: readonly string[] = [];
  public numbers: number = 0;
  public prompt: IQuitPrompt | null = null;

  public isLeftToPerson(): boolean {
    return this.isLeft;
  }

  public describeWait(): QuitNotice {
    return new QuitNotice("Busy", ["Wait"], "Quit now", this.losesText || this.losses.length > 0, this.losses);
  }

  public describeFailures(failures: readonly SaveFailure[]): QuitNotice {
    return new QuitNotice(failures.map(t => t.title).join("+"), failures.map(t => t.text), "Quit now", true, this.losses);
  }

  public numberQuestion(): number {
    return ++this.numbers;
  }

  public findPrompt(): IQuitPrompt | null {
    return this.prompt;
  }

  public askWithoutWindowAsync(notice: QuitNotice, signal: AbortSignal): Promise<QuitChoice> {
    this.boxes.push(notice.title);
    this.signals.push(signal);
    return new Promise(resolve => this.answers.push(resolve));
  }
}
