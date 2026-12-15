/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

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

  public constructor() {
    inject(DestroyRef).onDestroy(this.bridge.onCommandWaiting(() => {
      if (this.isStarted)
        this.runWaiting();
    }));
  }

  public start(): void {
    this.isStarted = true;
    this.runWaiting();
  }

  private runWaiting(): void {
    this.runAllAsync().catch((error: unknown) => this.errors.handleError(error));
  }

  private async runAllAsync(): Promise<void> {
    let command = await this.bridge.takeCommandAsync();
    while (!Object.isNull(command)) {
      await this.runAsync(command).catch((error: unknown) => this.errors.handleError(error));
      command = await this.bridge.takeCommandAsync();
    }
  }

  private async runAsync(command: CommandRun): Promise<void> {
    if (this.commands.isAvailable(command.name.text, command.commandArguments))
      await this.commands.runAsync(command.name.text, command.commandArguments);
  }
}
