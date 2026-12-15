/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Dialog } from "@angular/cdk/dialog";
import { DestroyRef, ErrorHandler, Injectable, inject } from "@angular/core";

import type { CommandRun } from "@noldova/desktop.protocol";

import { CommandService } from "./command.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class WaitingCommandService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly commands: CommandService = inject(CommandService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private isStarted: boolean = false;
  private isRunning: boolean = false;
  private mayWait: boolean = false;
  private endWait: (() => void) | null = null;

  public constructor() {
    const destroyed = inject(DestroyRef);
    destroyed.onDestroy(this.bridge.onCommandWaiting(() => {
      if (this.isStarted)
        this.runWaiting();
    }));
    const opened = inject(Dialog).afterOpened.subscribe(() => this.takeNext());
    destroyed.onDestroy(() => opened.unsubscribe());
    destroyed.onDestroy(this.bridge.onFileDialogOpened(() => this.takeNext()));
  }

  public start(): void {
    this.isStarted = true;
    this.runWaiting();
  }

  private runWaiting(): void {
    this.mayWait = true;
    if (!this.isRunning)
      void this.runUntilNoneWaitsAsync();
  }

  private async runUntilNoneWaitsAsync(): Promise<void> {
    this.isRunning = true;
    while (this.mayWait) {
      this.mayWait = false;
      await this.runAllAsync().catch((error: unknown) => this.errors.handleError(error));
    }
    this.isRunning = false;
  }

  private async runAllAsync(): Promise<void> {
    let command = await this.bridge.takeCommandAsync();
    while (!Object.isNull(command)) {
      await this.runUntilEndedOrAskingAsync(command);
      command = await this.bridge.takeCommandAsync();
    }
  }

  private async runUntilEndedOrAskingAsync(command: CommandRun): Promise<void> {
    const asking = new Promise<void>(resolve => {
      this.endWait = resolve;
    });
    await Promise.race([this.runAsync(command).catch((error: unknown) => this.errors.handleError(error)), asking]);
    this.endWait = null;
  }

  private takeNext(): void {
    if (!Object.isNull(this.endWait))
      this.endWait();
  }

  private async runAsync(command: CommandRun): Promise<void> {
    if (this.commands.isAvailable(command.name.text, command.commandArguments))
      await this.commands.runAsync(command.name.text, command.commandArguments);
  }
}
