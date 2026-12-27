/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ICloseGuard, IQuitPrompt, SaveFailure } from "@noldova/desktop.electron";

export class FakeCloseGuard implements ICloseGuard {
  public readonly prompts: IQuitPrompt[] = [];
  public readonly failures: string[] = [];
  public readonly refreshed: IQuitPrompt[] = [];
  public canClose: boolean = true;
  public isCovering: boolean = false;

  public canCloseAsync(prompt: IQuitPrompt): Promise<boolean> {
    this.prompts.push(prompt);
    return Promise.resolve(this.canClose);
  }

  public async saveToCloseAsync(_prompt: IQuitPrompt, saveAsync: () => Promise<boolean>, listFailures: () => readonly SaveFailure[]): Promise<boolean> {
    const isSaved = await saveAsync();
    this.failures.push(...listFailures().map(t => t.title));
    return isSaved;
  }

  public refresh(prompt: IQuitPrompt): void {
    this.refreshed.push(prompt);
  }

  public coverAsync(): Promise<boolean> {
    return Promise.resolve(this.isCovering);
  }
}
