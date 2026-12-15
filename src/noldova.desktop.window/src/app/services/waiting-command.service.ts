/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, ErrorHandler, Injectable, inject } from "@angular/core";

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
        this.take();
    }));
  }

  public start(): void {
    this.isStarted = true;
    this.take();
  }

  private take(): void {
    this.runAsync().catch((error: unknown) => this.errors.handleError(error));
  }

  private async runAsync(): Promise<void> {
    const command = await this.bridge.takeCommandAsync();
    if (!Object.isNull(command) && this.commands.isAvailable(command.name.text, command.commandArguments))
      await this.commands.runAsync(command.name.text, command.commandArguments);
  }
}
