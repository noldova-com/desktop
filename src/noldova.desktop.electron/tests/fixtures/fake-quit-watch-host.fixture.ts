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
  public failuresLoseText: boolean = true;
  public losesNew: boolean = false;
  public losses: readonly string[] | undefined;
  public accepted: number = 0;
  public prompt: IQuitPrompt | null = null;

  public constructor() {
    this.losses = undefined;
  }

  public isLeftToPerson(): boolean {
    return this.isLeft;
  }

  public describeWait(): QuitNotice {
    return new QuitNotice("Busy", ["Wait"], "Quit now", this.losesText, this.losses);
  }

  public describeFailures(failures: readonly SaveFailure[]): QuitNotice {
    return new QuitNotice(failures.map(t => t.title).join("+"), failures.map(t => t.text), "Quit now", this.failuresLoseText, this.losses);
  }

  public losesNewText(): boolean {
    return this.losesNew;
  }

  public acceptLoss(): void {
    this.accepted++;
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
