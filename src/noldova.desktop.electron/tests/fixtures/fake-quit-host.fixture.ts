/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { StopPolicy } from "@noldova/desktop.protocol";
import { type IQuitHost, type IQuitPrompt, type QuitRefusal, QuitWatch } from "@noldova/desktop.electron";

import { FakeQuitWatchHost } from "./fake-quit-watch-host.fixture.js";

export class FakeQuitHost implements IQuitHost {
  private static readonly LIMIT: number = 2_000;

  public readonly watched: FakeQuitWatchHost = new FakeQuitWatchHost();
  public readonly signals: AbortSignal[] = [];
  public readonly calls: string[] = [];
  public readonly asks: (QuitRefusal | null)[] = [];
  public readonly saves: (QuitRefusal | null)[] = [];
  public readonly busy: boolean[] = [];
  public prompt: IQuitPrompt | null = null;
  public isLastWindow: boolean = true;
  public keepsRunning: boolean = false;
  public hasExited: boolean = false;
  public saving: Promise<void> = Promise.resolve();
  public stopping: Promise<void> = Promise.resolve();

  public isExiting(): boolean {
    return this.hasExited;
  }

  public keepsRunningWithoutWindows(): boolean {
    return this.keepsRunning;
  }

  public isLast(): boolean {
    return this.isLastWindow;
  }

  public askAllAsync(): Promise<QuitRefusal | null> {
    this.calls.push("ask");
    return Promise.resolve(this.asks.shift() ?? null);
  }

  public async saveAllAsync(): Promise<QuitRefusal | null> {
    this.calls.push("save");
    await this.saving;
    return this.saves.shift() ?? null;
  }

  public async stopAsync(policy: StopPolicy, signal: AbortSignal): Promise<boolean> {
    this.calls.push(`stop ${policy}`);
    this.signals.push(signal);
    await this.stopping;
    return this.busy.shift() ?? false;
  }

  public findPromptAsync(): Promise<IQuitPrompt | null> {
    this.calls.push("prompt");
    return Promise.resolve(this.prompt);
  }

  public quit(): void {
    this.calls.push("quit");
  }

  public exitNowAsync(): Promise<void> {
    this.calls.push("exit now");
    this.hasExited = true;
    return Promise.resolve();
  }

  public watch(): QuitWatch {
    return new QuitWatch(this.watched, FakeQuitHost.LIMIT);
  }

  public exit(): void {
    this.calls.push("exit");
    this.hasExited = true;
  }
}
